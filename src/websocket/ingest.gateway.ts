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
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { PatientsService } from '../patients/patients.service';
import {
  PatientEventDto,
  PatientResponseDto,
  AckResponseDto,
  ErrorResponseDto,
} from '../patients/dto/patient-event.dto';
import { AgentMessageEventDto } from '../agents/dto/agent-message.dto';
import { AgentsService } from '../agents/agents.service';
import { BroadcastGateway } from './broadcast.gateway';
import { RedisService } from '../redis/redis.service';
import { TextEventParser } from '../utils/text-event-parser';

/**
 * Metadata para rastrear clientes conectados
 */
interface ClientMetadata {
  id: string;
  connectedAt: Date;
  lastActivity: Date;
  messageCount: number;
  rateLimitTokens: number;
  lastRateLimitReset: number;
}

/**
 * Configuração de rate limiting
 */
const RATE_LIMIT_CONFIG = {
  maxTokens: 50, // Máximo de tokens (mensagens permitidas)
  refillRate: 50, // Tokens recarregados por segundo
  refillInterval: 1000, // Intervalo de recarga em ms
};

/**
 * Gateway WebSocket para ingestão de dados do Jason
 * Endpoint: ws://localhost:3000/ingest
 * 
 * Features:
 * - Validação rigorosa com class-validator
 * - Rate limiting (50 msgs/segundo)
 * - Suporte a JSON e texto
 * - Heartbeat automático
 */
@WebSocketGateway({
  path: '/ingest',
})
export class IngestGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(IngestGateway.name);
  
  // Map de clientes com metadata
  private clients = new Map<WebSocket, ClientMetadata>();
  
  // Parser de texto
  private textParser = new TextEventParser();
  
  // Contador de IDs
  private clientIdCounter = 0;
  
  // Intervalo de heartbeat
  private heartbeatInterval: NodeJS.Timeout | null = null;
  
  // Intervalo de rate limit refill
  private rateLimitInterval: NodeJS.Timeout | null = null;

  constructor(
    private readonly patientsService: PatientsService,
    private readonly agentsService: AgentsService,
    private readonly broadcastGateway: BroadcastGateway,
    private readonly redisService: RedisService,
  ) {}

  afterInit(server: Server) {
    this.logger.log('🚀 Ingest Gateway inicializado em /ingest');
    
    // Configurar heartbeat a cada 30 segundos
    this.heartbeatInterval = setInterval(() => {
      this.sendHeartbeat();
    }, 30000);
    
    // Configurar refill de rate limit a cada segundo
    this.rateLimitInterval = setInterval(() => {
      this.refillRateLimitTokens();
    }, RATE_LIMIT_CONFIG.refillInterval);

    // Limpeza de parser a cada 60 segundos
    setInterval(() => {
      this.textParser.cleanupStalePartials();
    }, 60000);

    // Configurar handler de mensagens raw
    server.on('connection', (socket: WebSocket) => {
      socket.on('message', (data: RawData) => {
        this.handleRawMessage(socket, data);
      });
    });
  }

  handleConnection(client: WebSocket) {
    const clientId = `ingest-${++this.clientIdCounter}`;
    const metadata: ClientMetadata = {
      id: clientId,
      connectedAt: new Date(),
      lastActivity: new Date(),
      messageCount: 0,
      rateLimitTokens: RATE_LIMIT_CONFIG.maxTokens,
      lastRateLimitReset: Date.now(),
    };
    
    this.clients.set(client, metadata);
    
    this.logger.log(
      `🔗 [INGEST] Nova conexão: ${clientId}. Total: ${this.clients.size}`,
    );

    // Enviar confirmação de conexão
    this.sendToClient(client, {
      type: 'connection',
      status: 'connected',
      clientId,
      message: 'Conectado ao gateway de ingestão',
      rateLimit: {
        maxPerSecond: RATE_LIMIT_CONFIG.maxTokens,
      },
      timestamp: new Date().toISOString(),
    });
  }

  handleDisconnect(client: WebSocket) {
    const metadata = this.clients.get(client);
    this.clients.delete(client);
    
    this.logger.log(
      `🔌 [INGEST] Desconexão: ${metadata?.id || 'unknown'}. ` +
      `Msgs processadas: ${metadata?.messageCount || 0}. ` +
      `Total clientes: ${this.clients.size}`,
    );
  }

  /**
   * Handler para mensagens raw (sem @SubscribeMessage)
   * Suporta JSON e texto
   */
  private async handleRawMessage(client: WebSocket, rawData: RawData): Promise<void> {
    const metadata = this.clients.get(client);
    if (!metadata) {
      this.logger.warn('⚠️ [INGEST] Mensagem de cliente não registrado');
      return;
    }

    // Atualizar última atividade
    metadata.lastActivity = new Date();

    // Verificar rate limit
    if (!this.checkRateLimit(client, metadata)) {
      return;
    }

    // Converter para string
    const messageStr = rawData.toString();
    
    this.logger.debug(`📨 [INGEST] [${metadata.id}] Raw: ${messageStr.substring(0, 200)}...`);

    try {
      // Tentar parsear como JSON primeiro
      try {
        const parsed = JSON.parse(messageStr);

        // Se tem event/data, extrair data (formato NestJS WebSocket)
        const data = parsed.data || parsed;

        // Roteamento por shape: "patient" => vitais; "agent" => mensagem genérica de agente
        if (data && typeof data === 'object' && 'agent' in data && !('patient' in data)) {
          const agentEventDto = await this.validateAndTransformAgentMessage(data);
          await this.processAgentMessage(client, metadata, agentEventDto);
          return;
        }

        const eventDto = await this.validateAndTransform(data);
        await this.processValidEvent(client, metadata, eventDto);
        return;
      } catch (jsonError) {
        // Se não é JSON, tentar parser de texto (formato estrito de vitais)
        this.logger.debug(`📝 [INGEST] Tentando parser de texto...`);
        let eventDto = this.textParser.parse(messageStr);

        if (eventDto) {
          eventDto = await this.validateAndTransform(eventDto);
          await this.processValidEvent(client, metadata, eventDto);
          return;
        }
      }

      // Nenhum parser estrito reconheceu a linha: ainda assim ingerimos
      // como mensagem genérica de agente, para não perder nenhuma saída.
      const fallbackDto = this.buildFallbackAgentMessage(messageStr);
      await this.processAgentMessage(client, metadata, fallbackDto);
    } catch (error) {
      this.handleError(client, error, messageStr);
    }
  }

  /**
   * Processa um evento de vitais validado
   */
  private async processValidEvent(
    client: WebSocket,
    metadata: ClientMetadata,
    eventDto: PatientEventDto,
  ): Promise<void> {
    // Incrementar contador
    metadata.messageCount++;

    // Processar e armazenar
    const patientData = this.patientsService.processEvent(eventDto);

    // Publicar no Redis (se ativo)
    await this.redisService.publish('patient_update', patientData);

    // Broadcast para frontend (apenas o paciente atualizado)
    this.broadcastGateway.broadcastPatientUpdate(patientData);

    // Confirmar recebimento ao Jason
    const ack = new AckResponseDto(patientData.id, patientData.sample);
    this.sendToClient(client, ack);

    this.logger.log(
      `✅ [INGEST] [${metadata.id}] Processado: ${patientData.id} ` +
      `(sample ${patientData.sample}, total: ${metadata.messageCount})`,
    );
  }

  /**
   * Processa uma mensagem genérica de agente (qualquer print/send/alert/etc.)
   */
  private async processAgentMessage(
    client: WebSocket,
    metadata: ClientMetadata,
    eventDto: AgentMessageEventDto,
  ): Promise<void> {
    metadata.messageCount++;

    const agentMessage = this.agentsService.processEvent(eventDto);

    await this.redisService.publish('agent_message', agentMessage);

    this.broadcastGateway.broadcastAgentMessage(agentMessage);

    const ack = new AckResponseDto(agentMessage.agent, metadata.messageCount);
    this.sendToClient(client, ack);

    this.logger.log(
      `✅ [INGEST] [${metadata.id}] Agent message: [${agentMessage.agent}] (${agentMessage.type}) ` +
      `total: ${metadata.messageCount}`,
    );
  }

  /**
   * Constrói uma mensagem genérica de agente a partir de uma linha de texto
   * não reconhecida pelos parsers estritos. Extrai um prefixo "[tag]" como
   * nome do agente quando presente.
   */
  private buildFallbackAgentMessage(line: string): AgentMessageEventDto {
    const tagMatch = line.match(/^\s*\[([^\]]+)\]/);
    const agent = tagMatch ? tagMatch[1] : 'unknown';

    const dto = new AgentMessageEventDto();
    dto.agent = agent;
    dto.type = 'log';
    dto.content = line.trim();
    dto.raw = line;
    dto.timestamp = new Date().toISOString();
    return dto;
  }

  /**
   * Valida e transforma uma mensagem genérica de agente
   */
  private async validateAndTransformAgentMessage(
    data: unknown,
  ): Promise<AgentMessageEventDto> {
    const eventDto = plainToInstance(AgentMessageEventDto, data, {
      enableImplicitConversion: true,
    });

    const errors = await validate(eventDto, {
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      validationError: {
        target: false,
        value: false,
      },
    });

    if (errors.length > 0) {
      const errorDetails = errors.map((e) => {
        const constraints = Object.values(e.constraints || {});
        return `${e.property}: ${constraints.join(', ')}`;
      });

      const error = new Error(`Validação falhou: ${errorDetails.join('; ')}`);
      (error as any).details = errorDetails;
      (error as any).code = 'VALIDATION_ERROR';
      throw error;
    }

    return eventDto;
  }

  /**
   * Valida e transforma dados de entrada usando class-validator
   * CRÍTICO: Garante que eventos inválidos NUNCA chegam ao PatientsService
   */
  private async validateAndTransform(data: unknown): Promise<PatientEventDto> {
    if (!data || typeof data !== 'object') {
      throw new Error('Dados inválidos: esperado objeto JSON');
    }

    // Transformar para instância da classe
    const eventDto = plainToInstance(PatientEventDto, data, {
      enableImplicitConversion: true,
    });

    // Validar com todas as opções
    const errors = await validate(eventDto, {
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      validationError: {
        target: false,
        value: false,
      },
    });

    if (errors.length > 0) {
      const errorDetails = errors.map((e) => {
        const constraints = Object.values(e.constraints || {});
        return `${e.property}: ${constraints.join(', ')}`;
      });
      
      const errorMessage = `Validação falhou: ${errorDetails.join('; ')}`;
      
      // Criar erro com detalhes
      const error = new Error(errorMessage);
      (error as any).details = errorDetails;
      (error as any).code = 'VALIDATION_ERROR';
      throw error;
    }

    return eventDto;
  }

  /**
   * Verifica rate limit usando Token Bucket
   */
  private checkRateLimit(client: WebSocket, metadata: ClientMetadata): boolean {
    if (metadata.rateLimitTokens <= 0) {
      this.logger.warn(
        `🚫 [INGEST] [${metadata.id}] Rate limit excedido! ` +
        `Aguarde recarga de tokens.`,
      );

      const error = new ErrorResponseDto(
        'Rate limit excedido. Máximo: 50 mensagens/segundo.',
        'RATE_LIMIT_EXCEEDED',
      );
      this.sendToClient(client, error);
      
      return false;
    }

    // Consumir token
    metadata.rateLimitTokens--;
    return true;
  }

  /**
   * Recarrega tokens de rate limit para todos os clientes
   */
  private refillRateLimitTokens(): void {
    this.clients.forEach((metadata) => {
      metadata.rateLimitTokens = Math.min(
        metadata.rateLimitTokens + RATE_LIMIT_CONFIG.refillRate,
        RATE_LIMIT_CONFIG.maxTokens,
      );
    });
  }

  /**
   * Envia heartbeat (ping) para todos os clientes
   */
  private sendHeartbeat(): void {
    const now = new Date();
    const staleThreshold = 60000; // 60 segundos sem atividade

    this.clients.forEach((metadata, client) => {
      // Verificar se cliente está inativo
      const inactiveTime = now.getTime() - metadata.lastActivity.getTime();
      
      if (inactiveTime > staleThreshold) {
        this.logger.warn(
          `⏰ [INGEST] [${metadata.id}] Inativo por ${Math.round(inactiveTime / 1000)}s`,
        );
      }

      // Enviar ping
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.ping();
          this.sendToClient(client, {
            type: 'ping',
            timestamp: now.toISOString(),
          });
        } catch (error) {
          this.logger.error(`❌ [INGEST] Erro ao enviar ping: ${error}`);
        }
      }
    });

    this.logger.debug(`💓 [INGEST] Heartbeat enviado para ${this.clients.size} clientes`);
  }

  /**
   * Trata erros e envia resposta formatada ao cliente
   */
  private handleError(client: WebSocket, error: unknown, originalData: string): void {
    const errorMessage = error instanceof Error ? error.message : 'Erro desconhecido';
    const errorDetails = (error as any)?.details;
    const errorCode = (error as any)?.code || 'PROCESSING_ERROR';

    this.logger.error(`❌ [INGEST] Erro: ${errorMessage}`);
    this.logger.debug(`❌ [INGEST] Dados: ${originalData.substring(0, 500)}`);

    const errorResponse = new ErrorResponseDto(errorMessage, errorCode, errorDetails);
    this.sendToClient(client, errorResponse);
  }

  /**
   * Envia mensagem para um cliente específico
   */
  private sendToClient(client: WebSocket, data: object): void {
    if (client.readyState === WebSocket.OPEN) {
      try {
        client.send(JSON.stringify(data));
      } catch (error) {
        this.logger.error(`❌ [INGEST] Erro ao enviar mensagem: ${error}`);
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
    if (this.rateLimitInterval) {
      clearInterval(this.rateLimitInterval);
    }
  }
}
