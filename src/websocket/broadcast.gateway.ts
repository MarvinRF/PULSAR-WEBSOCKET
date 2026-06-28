import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, WebSocket, RawData } from 'ws';
import { PatientsService } from '../patients/patients.service';
import {
  PatientResponseDto,
  BroadcastMessageDto,
} from '../patients/dto/patient-event.dto';
import { AgentMessageResponseDto } from '../agents/dto/agent-message.dto';

/**
 * Metadata para clientes do broadcast
 */
interface ClientMetadata {
  id: string;
  connectedAt: Date;
  lastActivity: Date;
  subscribedPatients: Set<string>; // IDs de pacientes que o cliente quer receber
}

/**
 * Gateway WebSocket para broadcast ao frontend
 * Endpoint: ws://localhost:3000/live
 * 
 * Features:
 * - Broadcast apenas do paciente atualizado (não lista completa)
 * - Heartbeat automático (30s)
 * - Suporte a subscrição de pacientes específicos
 * - Histórico sob demanda
 */
@WebSocketGateway({
  path: '/live',
})
export class BroadcastGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(BroadcastGateway.name);
  
  // Map de clientes com metadata
  private clients = new Map<WebSocket, ClientMetadata>();
  
  // Contador de IDs
  private clientIdCounter = 0;
  
  // Intervalo de heartbeat
  private heartbeatInterval: NodeJS.Timeout | null = null;

  constructor(private readonly patientsService: PatientsService) {}

  afterInit(server: Server) {
    this.logger.log('🚀 Broadcast Gateway inicializado em /live');
    
    // Configurar heartbeat a cada 30 segundos
    this.heartbeatInterval = setInterval(() => {
      this.sendHeartbeat();
    }, 30000);

    // Configurar handler de mensagens raw para pong
    server.on('connection', (socket: WebSocket) => {
      socket.on('pong', () => {
        const metadata = this.clients.get(socket);
        if (metadata) {
          metadata.lastActivity = new Date();
        }
      });

      socket.on('message', (data: RawData) => {
        this.handleRawMessage(socket, data);
      });
    });
  }

  handleConnection(client: WebSocket) {
    const clientId = `live-${++this.clientIdCounter}`;
    const metadata: ClientMetadata = {
      id: clientId,
      connectedAt: new Date(),
      lastActivity: new Date(),
      subscribedPatients: new Set(),
    };
    
    this.clients.set(client, metadata);
    
    this.logger.log(
      `🔗 [LIVE] Nova conexão: ${clientId}. Total: ${this.clients.size}`,
    );

    // Enviar confirmação de conexão
    const connectionMessage = new BroadcastMessageDto('connection', []);
    this.sendToClient(client, {
      ...connectionMessage,
      clientId,
      message: 'Conectado ao gateway de broadcast',
    });

    // Enviar estado inicial de todos os pacientes
    this.sendInitialState(client);
  }

  handleDisconnect(client: WebSocket) {
    const metadata = this.clients.get(client);
    this.clients.delete(client);
    
    this.logger.log(
      `🔌 [LIVE] Desconexão: ${metadata?.id || 'unknown'}. ` +
      `Total clientes: ${this.clients.size}`,
    );
  }

  /**
   * Handler para mensagens raw
   */
  private handleRawMessage(client: WebSocket, rawData: RawData): void {
    const metadata = this.clients.get(client);
    if (!metadata) return;

    metadata.lastActivity = new Date();

    try {
      const message = JSON.parse(rawData.toString());
      const event = message.event || message.type;
      const data = message.data || message;

      switch (event) {
        case 'get_history':
          this.handleGetHistory(data, client);
          break;
        case 'get_current_state':
          this.handleGetCurrentState(client);
          break;
        case 'subscribe_patient':
          this.handleSubscribePatient(data, client);
          break;
        case 'unsubscribe_patient':
          this.handleUnsubscribePatient(data, client);
          break;
        case 'pong':
          // Cliente respondeu ao ping
          this.logger.debug(`🏓 [LIVE] [${metadata.id}] Pong recebido`);
          break;
        default:
          this.logger.debug(`📨 [LIVE] [${metadata.id}] Evento não tratado: ${event}`);
      }
    } catch (error) {
      this.logger.error(`❌ [LIVE] Erro ao processar mensagem: ${error}`);
    }
  }

  /**
   * Handler para solicitação de histórico
   */
  private handleGetHistory(
    data: { patientId: string; limit?: number },
    client: WebSocket,
  ): void {
    const metadata = this.clients.get(client);
    this.logger.debug(
      `📥 [LIVE] [${metadata?.id}] Solicitação de histórico: ${data.patientId}`,
    );

    const historyResponse = this.patientsService.getPatientHistory(
      data.patientId,
      data.limit,
    );

    const response = new BroadcastMessageDto('history', historyResponse.history);
    this.sendToClient(client, {
      ...response,
      patientId: data.patientId,
      count: historyResponse.count,
    });
    
    this.logger.log(
      `📤 [LIVE] Histórico enviado: ${historyResponse.count} registros para ${data.patientId}`,
    );
  }

  /**
   * Handler para solicitação do estado atual
   */
  private handleGetCurrentState(client: WebSocket): void {
    const metadata = this.clients.get(client);
    this.logger.debug(`📥 [LIVE] [${metadata?.id}] Solicitação de estado atual`);
    this.sendInitialState(client);
  }

  /**
   * Handler para subscrição a paciente específico
   */
  private handleSubscribePatient(
    data: { patientId: string },
    client: WebSocket,
  ): void {
    const metadata = this.clients.get(client);
    if (!metadata) return;

    metadata.subscribedPatients.add(data.patientId);
    this.logger.debug(
      `📥 [LIVE] [${metadata.id}] Subscrito em: ${data.patientId}`,
    );

    // Enviar estado atual do paciente
    const patient = this.patientsService.getPatient(data.patientId);
    if (patient) {
      const response = new BroadcastMessageDto('patient_update', patient);
      this.sendToClient(client, response);
    }
  }

  /**
   * Handler para cancelar subscrição de paciente
   */
  private handleUnsubscribePatient(
    data: { patientId: string },
    client: WebSocket,
  ): void {
    const metadata = this.clients.get(client);
    if (!metadata) return;

    metadata.subscribedPatients.delete(data.patientId);
    this.logger.debug(
      `📥 [LIVE] [${metadata.id}] Dessubscrito de: ${data.patientId}`,
    );
  }

  /**
   * Envia atualização de paciente para todos os clientes conectados
   * OTIMIZADO: Envia apenas o paciente atualizado, não a lista completa
   */
  broadcastPatientUpdate(patientData: PatientResponseDto): void {
    // Criar mensagem com apenas o paciente atualizado
    const message = new BroadcastMessageDto('patient_update', patientData);
    const messageStr = JSON.stringify(message);

    let sentCount = 0;

    this.clients.forEach((metadata, client) => {
      if (client.readyState !== WebSocket.OPEN) return;

      // Se cliente tem subscrições específicas, verificar se este paciente está incluído
      if (metadata.subscribedPatients.size > 0) {
        if (!metadata.subscribedPatients.has(patientData.id)) {
          return; // Cliente não quer esse paciente
        }
      }

      try {
        client.send(messageStr);
        sentCount++;
      } catch (error) {
        this.logger.error(`❌ [LIVE] Erro ao enviar para ${metadata.id}: ${error}`);
      }
    });

    this.logger.log(
      `📤 [LIVE] Broadcast: ${patientData.id} → ${sentCount}/${this.clients.size} clientes`,
    );

    // Broadcast de alerta para riscos altos
    if (patientData.risk === 'high' || patientData.risk === 'critical') {
      const alertMessage = new BroadcastMessageDto('patient_alert', patientData);
      this.broadcastToAll(alertMessage);
      this.logger.warn(
        `🚨 [LIVE] ALERTA broadcast: ${patientData.id} (${patientData.risk})`,
      );
    }
  }

  /**
   * Envia uma mensagem genérica de agente (log/alerta/recomendação/etc.)
   * para todos os clientes conectados no canal de broadcast.
   */
  broadcastAgentMessage(message: AgentMessageResponseDto): void {
    const wrapped = new BroadcastMessageDto('agent_message', message);
    this.broadcastToAll(wrapped);

    this.logger.debug(
      `📤 [LIVE] Agent message broadcast: [${message.agent}] (${message.type}) → ${this.clients.size} clientes`,
    );
  }

  /**
   * Envia estado inicial para um cliente recém-conectado
   */
  private sendInitialState(client: WebSocket): void {
    const latestData = this.patientsService.getLatestPatients();

    // Usar tipo diferente para estado inicial (lista completa)
    const response = new BroadcastMessageDto('initial_state', latestData.patients);
    
    this.sendToClient(client, {
      ...response,
      count: latestData.count,
    });
    
    this.logger.debug(
      `📤 [LIVE] Estado inicial enviado: ${latestData.count} pacientes`,
    );
  }

  /**
   * Envia heartbeat (ping) para todos os clientes
   */
  private sendHeartbeat(): void {
    const now = new Date();
    const staleThreshold = 90000; // 90 segundos sem atividade

    const disconnectList: WebSocket[] = [];

    this.clients.forEach((metadata, client) => {
      const inactiveTime = now.getTime() - metadata.lastActivity.getTime();
      
      if (inactiveTime > staleThreshold) {
        this.logger.warn(
          `⏰ [LIVE] [${metadata.id}] Inativo por ${Math.round(inactiveTime / 1000)}s - desconectando`,
        );
        disconnectList.push(client);
        return;
      }

      if (client.readyState === WebSocket.OPEN) {
        try {
          // Enviar ping WebSocket nativo
          client.ping();
          
          // Também enviar ping como mensagem (para clientes que não suportam ping nativo)
          const pingMessage = new BroadcastMessageDto('ping', []);
          client.send(JSON.stringify(pingMessage));
        } catch (error) {
          this.logger.error(`❌ [LIVE] Erro ao enviar ping: ${error}`);
        }
      }
    });

    // Desconectar clientes inativos
    disconnectList.forEach((client) => {
      try {
        client.close(1000, 'Inatividade');
      } catch (error) {
        // Ignorar erros ao fechar
      }
    });

    if (this.clients.size > 0) {
      this.logger.debug(
        `💓 [LIVE] Heartbeat: ${this.clients.size} clientes ativos`,
      );
    }
  }

  /**
   * Envia mensagem para todos os clientes conectados
   */
  private broadcastToAll(message: BroadcastMessageDto<any>): void {
    const messageStr = JSON.stringify(message);

    this.clients.forEach((metadata, client) => {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.send(messageStr);
        } catch (error) {
          this.logger.error(`❌ [LIVE] Erro ao broadcast para ${metadata.id}: ${error}`);
        }
      }
    });
  }

  /**
   * Envia mensagem para um cliente específico
   */
  private sendToClient(client: WebSocket, data: object): void {
    if (client.readyState === WebSocket.OPEN) {
      try {
        client.send(JSON.stringify(data));
      } catch (error) {
        this.logger.error(`❌ [LIVE] Erro ao enviar mensagem: ${error}`);
      }
    }
  }

  /**
   * Retorna número de clientes conectados
   */
  getConnectedClientsCount(): number {
    return this.clients.size;
  }

  /**
   * Cleanup ao destruir o módulo
   */
  onModuleDestroy(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }
  }
}
