import {
  IsString,
  IsNumber,
  IsOptional,
  IsIn,
  IsDateString,
  Min,
  Max,
  ValidateNested,
  IsDefined,
} from 'class-validator';
import { Type, Expose } from 'class-transformer';

/**
 * Níveis de risco clínico
 */
export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

/**
 * Perfis de estabilidade do paciente
 */
export type PatientProfile = 'stable' | 'unstable' | 'critical';

/**
 * Escala AVPU
 */
export type AvpuScale = 'a' | 'v' | 'p' | 'u';

/**
 * DTO para sinais vitais do paciente (usado em respostas)
 */
export class VitalsDto {
  @IsNumber()
  @Min(0)
  @Max(300)
  hr: number; // Heart Rate (bpm)

  @IsNumber()
  @Min(0)
  @Max(100)
  rr: number; // Respiratory Rate (rpm)

  @IsNumber()
  @Min(30)
  @Max(45)
  temp: number; // Temperature (°C)

  @IsNumber()
  @Min(0)
  @Max(100)
  spo2: number; // Oxygen Saturation (%)

  @IsNumber()
  @Min(0)
  @Max(300)
  sbp: number; // Systolic Blood Pressure (mmHg)

  @IsNumber()
  @Min(0)
  @Max(200)
  dbp: number; // Diastolic Blood Pressure (mmHg)

  @IsString()
  @IsIn(['a', 'v', 'p', 'u'])
  avpu: AvpuScale; // Alert, Voice, Pain, Unresponsive

  constructor(partial?: Partial<VitalsDto>) {
    if (partial) {
      Object.assign(this, partial);
    }
  }
}

/**
 * DTO principal para eventos de pacientes vindos do Jason
 * Usado para ENTRADA de dados no WebSocket /ingest
 */
export class PatientEventDto {
  @IsDefined({ message: 'Campo "patient" é obrigatório' })
  @IsString({ message: 'Campo "patient" deve ser string' })
  patient: string; // ID do paciente (ex: "p8")

  @IsDefined({ message: 'Campo "sample" é obrigatório' })
  @IsNumber({}, { message: 'Campo "sample" deve ser número' })
  @Min(1, { message: 'Campo "sample" deve ser >= 1' })
  sample: number; // Número da amostra

  @IsDefined({ message: 'Campo "profile" é obrigatório' })
  @IsString({ message: 'Campo "profile" deve ser string' })
  @IsIn(['stable', 'unstable', 'critical'], { 
    message: 'Campo "profile" deve ser: stable, unstable ou critical' 
  })
  profile: PatientProfile;

  @IsDefined({ message: 'Campo "hr" é obrigatório' })
  @IsNumber({}, { message: 'Campo "hr" deve ser número' })
  @Min(0, { message: 'Campo "hr" deve ser >= 0' })
  @Max(300, { message: 'Campo "hr" deve ser <= 300' })
  hr: number;

  @IsDefined({ message: 'Campo "rr" é obrigatório' })
  @IsNumber({}, { message: 'Campo "rr" deve ser número' })
  @Min(0, { message: 'Campo "rr" deve ser >= 0' })
  @Max(100, { message: 'Campo "rr" deve ser <= 100' })
  rr: number;

  @IsDefined({ message: 'Campo "temp" é obrigatório' })
  @IsNumber({}, { message: 'Campo "temp" deve ser número' })
  @Min(30, { message: 'Campo "temp" deve ser >= 30' })
  @Max(45, { message: 'Campo "temp" deve ser <= 45' })
  temp: number;

  @IsDefined({ message: 'Campo "spo2" é obrigatório' })
  @IsNumber({}, { message: 'Campo "spo2" deve ser número' })
  @Min(0, { message: 'Campo "spo2" deve ser >= 0' })
  @Max(100, { message: 'Campo "spo2" deve ser <= 100' })
  spo2: number;

  @IsDefined({ message: 'Campo "sbp" é obrigatório' })
  @IsNumber({}, { message: 'Campo "sbp" deve ser número' })
  @Min(0, { message: 'Campo "sbp" deve ser >= 0' })
  @Max(300, { message: 'Campo "sbp" deve ser <= 300' })
  sbp: number;

  @IsDefined({ message: 'Campo "dbp" é obrigatório' })
  @IsNumber({}, { message: 'Campo "dbp" deve ser número' })
  @Min(0, { message: 'Campo "dbp" deve ser >= 0' })
  @Max(200, { message: 'Campo "dbp" deve ser <= 200' })
  dbp: number;

  @IsDefined({ message: 'Campo "avpu" é obrigatório' })
  @IsString({ message: 'Campo "avpu" deve ser string' })
  @IsIn(['a', 'v', 'p', 'u'], { 
    message: 'Campo "avpu" deve ser: a, v, p ou u' 
  })
  avpu: AvpuScale;

  @IsDefined({ message: 'Campo "score" é obrigatório' })
  @IsNumber({}, { message: 'Campo "score" deve ser número' })
  @Min(0, { message: 'Campo "score" deve ser >= 0' })
  @Max(10, { message: 'Campo "score" deve ser <= 10' })
  score: number; // Score clínico (NEWS/MEWS)

  @IsDefined({ message: 'Campo "risk" é obrigatório' })
  @IsString({ message: 'Campo "risk" deve ser string' })
  @IsIn(['low', 'medium', 'high', 'critical'], { 
    message: 'Campo "risk" deve ser: low, medium, high ou critical' 
  })
  risk: RiskLevel;

  @IsDefined({ message: 'Campo "timestamp" é obrigatório' })
  @IsDateString({}, { message: 'Campo "timestamp" deve ser ISO 8601' })
  timestamp: string;

  @IsOptional()
  @IsString({ message: 'Campo "notification" deve ser string' })
  notification?: string; // Mensagem de notificação opcional
}

/**
 * DTO para resposta estruturada de paciente
 * Usado para SAÍDA de dados (REST e WebSocket /live)
 */
export class PatientResponseDto {
  @Expose()
  id: string;

  @Expose()
  sample: number;

  @Expose()
  profile: PatientProfile;

  @Expose()
  risk: RiskLevel;

  @Expose()
  score: number;

  @Expose()
  timestamp: string;

  @Expose()
  @ValidateNested()
  @Type(() => VitalsDto)
  vitals: VitalsDto;

  @Expose()
  @IsOptional()
  notification?: string;

  constructor(partial?: Partial<PatientResponseDto>) {
    if (partial) {
      Object.assign(this, partial);
    }
  }

  /**
   * Converte um PatientEventDto em PatientResponseDto
   * Garante estrutura correta para respostas
   */
  static fromEvent(event: PatientEventDto): PatientResponseDto {
    const response = new PatientResponseDto();
    response.id = event.patient;
    response.sample = event.sample;
    response.profile = event.profile;
    response.risk = event.risk;
    response.score = event.score;
    response.timestamp = event.timestamp;
    response.vitals = new VitalsDto({
      hr: event.hr,
      rr: event.rr,
      temp: event.temp,
      spo2: event.spo2,
      sbp: event.sbp,
      dbp: event.dbp,
      avpu: event.avpu,
    });
    if (event.notification) {
      response.notification = event.notification;
    }
    return response;
  }

  /**
   * Cria uma cópia profunda do objeto (para evitar referências compartilhadas)
   */
  clone(): PatientResponseDto {
    const cloned = new PatientResponseDto();
    cloned.id = this.id;
    cloned.sample = this.sample;
    cloned.profile = this.profile;
    cloned.risk = this.risk;
    cloned.score = this.score;
    cloned.timestamp = this.timestamp;
    cloned.vitals = new VitalsDto({ ...this.vitals });
    if (this.notification) {
      cloned.notification = this.notification;
    }
    return cloned;
  }
}

/**
 * DTO para resposta do endpoint /patients/latest
 */
export class PatientsLatestResponseDto {
  patients: PatientResponseDto[];
  count: number;
  timestamp: string;

  constructor(patients: PatientResponseDto[]) {
    this.patients = patients;
    this.count = patients.length;
    this.timestamp = new Date().toISOString();
  }
}

/**
 * DTO para resposta de estatísticas
 */
export class PatientsStatsResponseDto {
  totalPatients: number;
  byRisk: Record<RiskLevel, number>;
  byProfile: Record<PatientProfile, number>;
  timestamp: string;

  constructor(
    totalPatients: number,
    byRisk: Record<string, number>,
    byProfile: Record<string, number>,
  ) {
    this.totalPatients = totalPatients;
    this.byRisk = byRisk as Record<RiskLevel, number>;
    this.byProfile = byProfile as Record<PatientProfile, number>;
    this.timestamp = new Date().toISOString();
  }
}

/**
 * DTO para resposta de histórico
 */
export class PatientHistoryResponseDto {
  patientId: string;
  history: PatientResponseDto[];
  count: number;
  timestamp: string;

  constructor(patientId: string, history: PatientResponseDto[]) {
    this.patientId = patientId;
    this.history = history;
    this.count = history.length;
    this.timestamp = new Date().toISOString();
  }
}

/**
 * Tipos de mensagens de broadcast
 */
export type BroadcastMessageType =
  | 'patient_update'
  | 'patient_alert'
  | 'connection'
  | 'history'
  | 'initial_state'
  | 'ping'
  | 'pong'
  | 'agent_message';

/**
 * DTO para mensagens de broadcast ao frontend
 */
export class BroadcastMessageDto<T = PatientResponseDto | PatientResponseDto[]> {
  type: BroadcastMessageType;
  data: T;
  timestamp: string;

  constructor(type: BroadcastMessageType, data: T) {
    this.type = type;
    this.data = data;
    this.timestamp = new Date().toISOString();
  }
}

/**
 * DTO para mensagens de erro
 */
export class ErrorResponseDto {
  type: 'error';
  status: 'failed';
  message: string;
  code?: string;
  details?: string[];
  timestamp: string;

  constructor(message: string, code?: string, details?: string[]) {
    this.type = 'error';
    this.status = 'failed';
    this.message = message;
    this.code = code;
    this.details = details;
    this.timestamp = new Date().toISOString();
  }
}

/**
 * DTO para confirmação de recebimento (ACK)
 */
export class AckResponseDto {
  type: 'ack';
  status: 'success';
  patientId: string;
  sample: number;
  timestamp: string;

  constructor(patientId: string, sample: number) {
    this.type = 'ack';
    this.status = 'success';
    this.patientId = patientId;
    this.sample = sample;
    this.timestamp = new Date().toISOString();
  }
}
