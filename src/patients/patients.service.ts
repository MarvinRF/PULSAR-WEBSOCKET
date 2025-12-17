import { Injectable, Logger } from '@nestjs/common';
import {
  PatientEventDto,
  PatientResponseDto,
  PatientsLatestResponseDto,
  PatientsStatsResponseDto,
  PatientHistoryResponseDto,
  RiskLevel,
} from './dto/patient-event.dto';

/**
 * Serviço responsável pelo armazenamento e gestão de dados dos pacientes em memória
 * 
 * Características:
 * - Thread-safe dentro do event loop do Node.js
 * - Histórico limitado a MAX_HISTORY_PER_PATIENT por paciente
 * - Ordenação por timestamp no histórico
 * - Cópia profunda para evitar mutações acidentais
 */
@Injectable()
export class PatientsService {
  private readonly logger = new Logger(PatientsService.name);
  
  // Armazenamento em memória: Map<patientId, PatientResponseDto>
  private readonly patientsStore = new Map<string, PatientResponseDto>();
  
  // Histórico de eventos por paciente: Map<patientId, PatientResponseDto[]>
  private readonly patientsHistory = new Map<string, PatientResponseDto[]>();
  
  // Configuração de retenção de histórico
  private readonly MAX_HISTORY_PER_PATIENT = 100;

  // Ordem de risco para sorting
  private readonly RISK_ORDER: Record<RiskLevel, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
  };

  /**
   * Processa e armazena um novo evento de paciente
   * 
   * Esta operação é atômica dentro do event loop:
   * 1. Converte DTO de entrada para DTO de resposta
   * 2. Atualiza estado atual (substituição completa)
   * 3. Adiciona ao histórico com limite
   * 
   * @param eventDto - Dados validados do evento
   * @returns PatientResponseDto com dados estruturados
   */
  processEvent(eventDto: PatientEventDto): PatientResponseDto {
    // Criar objeto de resposta a partir do evento
    const patientData = PatientResponseDto.fromEvent(eventDto);
    
    // Operação atômica: criar novo objeto e substituir no Map
    // Isso evita race conditions pois o event loop é single-threaded
    const patientClone = patientData.clone();
    this.patientsStore.set(patientClone.id, patientClone);
    
    // Adicionar ao histórico (também atômico)
    this.addToHistory(patientData);
    
    this.logger.log(
      `📊 Paciente ${patientData.id} atualizado: ` +
      `Score=${patientData.score}, Risco=${patientData.risk}, ` +
      `HR=${patientData.vitals.hr}, SpO2=${patientData.vitals.spo2}%`
    );

    // Log de alerta para riscos altos
    if (patientData.risk === 'high' || patientData.risk === 'critical') {
      this.logger.warn(
        `⚠️ ALERTA: Paciente ${patientData.id} com risco ${patientData.risk.toUpperCase()}!`
      );
    }

    return patientData;
  }

  /**
   * Adiciona dados ao histórico do paciente
   * Mantém no máximo MAX_HISTORY_PER_PATIENT eventos
   * Ordenado por timestamp crescente (mais antigo primeiro)
   */
  private addToHistory(patientData: PatientResponseDto): void {
    const patientId = patientData.id;
    
    // Obter histórico existente ou criar novo array
    let history = this.patientsHistory.get(patientId);
    
    if (!history) {
      history = [];
      this.patientsHistory.set(patientId, history);
    }
    
    // Criar cópia profunda para armazenar
    const historyCopy = patientData.clone();
    
    // Adicionar ao final (assumindo que eventos chegam em ordem cronológica)
    history.push(historyCopy);
    
    // Remover eventos antigos se exceder limite
    while (history.length > this.MAX_HISTORY_PER_PATIENT) {
      history.shift(); // Remove o mais antigo (início do array)
    }
    
    // Garantir ordenação por timestamp (caso eventos cheguem fora de ordem)
    history.sort((a, b) => 
      new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
    
    this.logger.debug(
      `📜 Histórico ${patientId}: ${history.length}/${this.MAX_HISTORY_PER_PATIENT} eventos`
    );
  }

  /**
   * Retorna o estado mais recente de todos os pacientes
   * Ordenado por risco (critical > high > medium > low)
   */
  getLatestPatients(): PatientsLatestResponseDto {
    const patients = Array.from(this.patientsStore.values())
      .map(p => p.clone()) // Cópia para evitar mutação externa
      .sort((a, b) => this.RISK_ORDER[a.risk] - this.RISK_ORDER[b.risk]);

    this.logger.debug(`📋 Retornando ${patients.length} pacientes`);

    return new PatientsLatestResponseDto(patients);
  }

  /**
   * Retorna o estado atual de um paciente específico
   * @returns null se paciente não encontrado
   */
  getPatient(patientId: string): PatientResponseDto | null {
    const patient = this.patientsStore.get(patientId);
    return patient ? patient.clone() : null;
  }

  /**
   * Retorna o histórico de um paciente específico
   * @param limit - Número máximo de registros (últimos N)
   */
  getPatientHistory(patientId: string, limit?: number): PatientHistoryResponseDto {
    const history = this.patientsHistory.get(patientId) || [];
    
    // Clonar para evitar mutação externa
    let result = history.map(p => p.clone());
    
    // Aplicar limite se especificado
    if (limit && limit > 0 && result.length > limit) {
      result = result.slice(-limit); // Pega os últimos N
    }
    
    return new PatientHistoryResponseDto(patientId, result);
  }

  /**
   * Retorna todos os pacientes com risco alto ou crítico
   */
  getHighRiskPatients(): PatientResponseDto[] {
    return Array.from(this.patientsStore.values())
      .filter(p => p.risk === 'high' || p.risk === 'critical')
      .map(p => p.clone())
      .sort((a, b) => this.RISK_ORDER[a.risk] - this.RISK_ORDER[b.risk]);
  }

  /**
   * Retorna estatísticas gerais
   */
  getStats(): PatientsStatsResponseDto {
    const patients = Array.from(this.patientsStore.values());
    
    const byRisk = patients.reduce((acc, p) => {
      acc[p.risk] = (acc[p.risk] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const byProfile = patients.reduce((acc, p) => {
      acc[p.profile] = (acc[p.profile] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    return new PatientsStatsResponseDto(patients.length, byRisk, byProfile);
  }

  /**
   * Remove um paciente do armazenamento (ex: alta hospitalar)
   */
  removePatient(patientId: string): boolean {
    const existed = this.patientsStore.has(patientId);
    this.patientsStore.delete(patientId);
    this.patientsHistory.delete(patientId);
    
    if (existed) {
      this.logger.log(`🏥 Paciente ${patientId} removido do monitoramento`);
    }
    
    return existed;
  }

  /**
   * Limpa todos os dados (útil para testes)
   */
  clearAll(): void {
    this.patientsStore.clear();
    this.patientsHistory.clear();
    this.logger.warn('🗑️ Todos os dados de pacientes foram limpos');
  }

  /**
   * Retorna contagem de pacientes
   */
  getPatientCount(): number {
    return this.patientsStore.size;
  }

  /**
   * Verifica se um paciente existe
   */
  hasPatient(patientId: string): boolean {
    return this.patientsStore.has(patientId);
  }
}
