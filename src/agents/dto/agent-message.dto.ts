import {
  IsString,
  IsOptional,
  IsIn,
  IsDateString,
  IsDefined,
} from 'class-validator';

/**
 * Tipos de mensagem de agente reconhecidos
 */
export type AgentMessageType =
  | 'print'
  | 'send'
  | 'alert'
  | 'recommendation'
  | 'belief'
  | 'action'
  | 'log';

/**
 * DTO para QUALQUER mensagem emitida por um agente Jason (BDI)
 * Cobre o que não se encaixa no schema estrito de sinais vitais (PatientEventDto):
 * recomendações do recommender, alertas do coordinator, saída do databroker/rag_agent etc.
 */
export class AgentMessageEventDto {
  @IsDefined({ message: 'Campo "agent" é obrigatório' })
  @IsString({ message: 'Campo "agent" deve ser string' })
  agent: string; // nome do agente emissor (ex: "coordinator", "notifier")

  @IsDefined({ message: 'Campo "type" é obrigatório' })
  @IsString({ message: 'Campo "type" deve ser string' })
  @IsIn(['print', 'send', 'alert', 'recommendation', 'belief', 'action', 'log'], {
    message: 'Campo "type" deve ser: print, send, alert, recommendation, belief, action ou log',
  })
  type: AgentMessageType;

  @IsDefined({ message: 'Campo "content" é obrigatório' })
  @IsString({ message: 'Campo "content" deve ser string' })
  content: string; // texto livre da mensagem (mensagens estruturadas vêm serializadas)

  @IsOptional()
  @IsString({ message: 'Campo "target" deve ser string' })
  target?: string; // destinatário, quando type=send

  @IsOptional()
  @IsString({ message: 'Campo "raw" deve ser string' })
  raw?: string; // linha original de log, quando capturada via stdout

  @IsDefined({ message: 'Campo "timestamp" é obrigatório' })
  @IsDateString({}, { message: 'Campo "timestamp" deve ser ISO 8601' })
  timestamp: string;
}

/**
 * DTO de resposta/broadcast de mensagem de agente
 */
export class AgentMessageResponseDto {
  agent: string;
  type: AgentMessageType;
  content: string;
  target?: string;
  raw?: string;
  timestamp: string;

  constructor(partial?: Partial<AgentMessageResponseDto>) {
    if (partial) {
      Object.assign(this, partial);
    }
  }

  static fromEvent(event: AgentMessageEventDto): AgentMessageResponseDto {
    return new AgentMessageResponseDto({
      agent: event.agent,
      type: event.type,
      content: event.content,
      target: event.target,
      raw: event.raw,
      timestamp: event.timestamp,
    });
  }
}
