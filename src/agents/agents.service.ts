import { Injectable, Logger } from '@nestjs/common';
import { AgentMessageEventDto, AgentMessageResponseDto } from './dto/agent-message.dto';

/**
 * Serviço de armazenamento em memória das mensagens genéricas dos agentes BDI.
 * Mantém um log global (todas as mensagens) e um log por agente.
 */
@Injectable()
export class AgentsService {
  private readonly logger = new Logger(AgentsService.name);

  private readonly MAX_GLOBAL_LOG = 1000;
  private readonly MAX_PER_AGENT_LOG = 200;

  private readonly globalLog: AgentMessageResponseDto[] = [];
  private readonly perAgentLog = new Map<string, AgentMessageResponseDto[]>();

  processEvent(eventDto: AgentMessageEventDto): AgentMessageResponseDto {
    const message = AgentMessageResponseDto.fromEvent(eventDto);

    this.globalLog.push(message);
    while (this.globalLog.length > this.MAX_GLOBAL_LOG) {
      this.globalLog.shift();
    }

    const agentHistory = this.perAgentLog.get(message.agent) ?? [];
    agentHistory.push(message);
    while (agentHistory.length > this.MAX_PER_AGENT_LOG) {
      agentHistory.shift();
    }
    this.perAgentLog.set(message.agent, agentHistory);

    this.logger.debug(`📨 [AGENT] [${message.agent}] (${message.type}) ${message.content}`);

    return message;
  }

  getRecent(limit = 100): AgentMessageResponseDto[] {
    return this.globalLog.slice(-limit);
  }

  getByAgent(agent: string, limit = 100): AgentMessageResponseDto[] {
    const history = this.perAgentLog.get(agent) ?? [];
    return history.slice(-limit);
  }

  getKnownAgents(): string[] {
    return Array.from(this.perAgentLog.keys());
  }

  clearAll(): void {
    this.globalLog.length = 0;
    this.perAgentLog.clear();
  }
}
