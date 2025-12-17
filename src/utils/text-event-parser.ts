import { Logger } from "@nestjs/common";
import {
  PatientEventDto,
  PatientProfile,
  RiskLevel,
  AvpuScale,
} from "../patients/dto/patient-event.dto";

/**
 * Parser para converter mensagens textuais do Jason em PatientEventDto
 *
 * Formatos suportados:
 * 1. [env] vitais de p8 amostra 1 perfil=unstable HR=121 RR=34 Temp=38.8 SpO2=88 SBP=86 DBP=45 AVPU=u
 * 2. [analyzer] paciente p8 amostra 1 Score=3 risco=high
 * 3. [notifier] [LEITO p8] - Avaliação médica imediata em até 5 minutos.
 */
export class TextEventParser {
  private readonly logger = new Logger(TextEventParser.name);

  // Estado parcial para combinar múltiplas linhas
  private partialEvents = new Map<string, Partial<PatientEventDto>>();

  /**
   * Tenta fazer parse de uma mensagem textual
   * Retorna PatientEventDto se conseguir, null se não reconhecer o formato
   */
  parse(text: string): PatientEventDto | null {
    if (!text || typeof text !== "string") {
      return null;
    }

    const trimmed = text.trim();

    // Tenta identificar o tipo de linha
    if (trimmed.startsWith("[env]")) {
      return this.parseEnvLine(trimmed);
    }

    if (trimmed.startsWith("[analyzer]")) {
      return this.parseAnalyzerLine(trimmed);
    }

    if (trimmed.startsWith("[notifier]")) {
      return this.parseNotifierLine(trimmed);
    }

    // Tenta parse de linha combinada (formato flexível)
    return this.parseFlexibleFormat(trimmed);
  }

  /**
   * Parse de linha [env] com sinais vitais
   * Formato: [env] vitais de p8 amostra 1 perfil=unstable HR=121 RR=34 Temp=38.8 SpO2=88 SBP=86 DBP=45 AVPU=u
   */
  private parseEnvLine(line: string): PatientEventDto | null {
    try {
      // Extrair paciente
      const patientMatch =
        line.match(/vitais de (\w+)/i) || line.match(/paciente (\w+)/i);
      if (!patientMatch) return null;
      const patient = patientMatch[1];

      // Extrair amostra
      const sampleMatch = line.match(/amostra (\d+)/i);
      const sample = sampleMatch ? parseInt(sampleMatch[1], 10) : 1;

      // Extrair perfil
      const profileMatch = line.match(/perfil=(\w+)/i);
      const profile = this.normalizeProfile(profileMatch?.[1] ?? null);

      // Extrair sinais vitais usando regex
      const hr = this.extractNumber(line, /HR=(\d+)/i);
      const rr = this.extractNumber(line, /RR=(\d+)/i);
      const temp = this.extractFloat(line, /Temp=([\d.]+)/i);
      const spo2 = this.extractNumber(line, /SpO2=(\d+)/i);
      const sbp = this.extractNumber(line, /SBP=(\d+)/i);
      const dbp = this.extractNumber(line, /DBP=(\d+)/i);
      const avpu = this.normalizeAvpu(this.extractString(line, /AVPU=(\w)/i));

      // Verificar campos obrigatórios
      if (
        hr === null ||
        rr === null ||
        temp === null ||
        spo2 === null ||
        sbp === null ||
        dbp === null
      ) {
        this.logger.warn(`[ENV] Campos vitais incompletos: ${line}`);

        // Armazenar estado parcial para combinar depois
        this.partialEvents.set(patient, {
          patient,
          sample,
          profile,
          hr: hr ?? undefined,
          rr: rr ?? undefined,
          temp: temp ?? undefined,
          spo2: spo2 ?? undefined,
          sbp: sbp ?? undefined,
          dbp: dbp ?? undefined,
          avpu,
          timestamp: new Date().toISOString(),
        });
        return null;
      }

      // Armazenar e verificar se podemos completar
      const partial: Partial<PatientEventDto> = {
        patient,
        sample,
        profile,
        hr,
        rr,
        temp,
        spo2,
        sbp,
        dbp,
        avpu,
        timestamp: new Date().toISOString(),
      };

      this.partialEvents.set(patient, {
        ...this.partialEvents.get(patient),
        ...partial,
      });

      return this.tryComplete(patient);
    } catch (error) {
      this.logger.error(`Erro ao parsear linha [env]: ${error}`);
      return null;
    }
  }

  /**
   * Parse de linha [analyzer] com score e risco
   * Formato: [analyzer] paciente p8 amostra 1 Score=3 risco=high
   */
  private parseAnalyzerLine(line: string): PatientEventDto | null {
    try {
      // Extrair paciente
      const patientMatch = line.match(/paciente (\w+)/i);
      if (!patientMatch) return null;
      const patient = patientMatch[1];

      // Extrair amostra
      const sampleMatch = line.match(/amostra (\d+)/i);
      const sample = sampleMatch ? parseInt(sampleMatch[1], 10) : 1;

      // Extrair score e risco
      const score = this.extractNumber(line, /Score=(\d+)/i);
      const risk = this.normalizeRisk(this.extractString(line, /risco=(\w+)/i));

      if (score === null || !risk) {
        this.logger.warn(`[ANALYZER] Score ou risco não encontrados: ${line}`);
        return null;
      }

      // Atualizar estado parcial
      const existing = this.partialEvents.get(patient) || { patient };
      this.partialEvents.set(patient, {
        ...existing,
        patient,
        sample: existing.sample || sample,
        score,
        risk,
      });

      return this.tryComplete(patient);
    } catch (error) {
      this.logger.error(`Erro ao parsear linha [analyzer]: ${error}`);
      return null;
    }
  }

  /**
   * Parse de linha [notifier] com notificação
   * Formato: [notifier] [LEITO p8] - Avaliação médica imediata em até 5 minutos.
   */
  private parseNotifierLine(line: string): PatientEventDto | null {
    try {
      // Extrair paciente
      const patientMatch = line.match(/\[LEITO (\w+)\]/i);
      if (!patientMatch) return null;
      const patient = patientMatch[1];

      // Extrair mensagem de notificação
      const notificationMatch = line.match(/\] - (.+)$/);
      const notification = notificationMatch
        ? notificationMatch[1].trim()
        : undefined;

      // Atualizar estado parcial
      const existing = this.partialEvents.get(patient);
      if (existing) {
        existing.notification = notification;
        return this.tryComplete(patient);
      }

      return null;
    } catch (error) {
      this.logger.error(`Erro ao parsear linha [notifier]: ${error}`);
      return null;
    }
  }

  /**
   * Parse de formato flexível (todas as informações em uma linha)
   */
  private parseFlexibleFormat(line: string): PatientEventDto | null {
    try {
      const patient = this.extractString(
        line,
        /(?:paciente|patient|p)[\s=:]*(\w+)/i
      );
      if (!patient) return null;

      const sample =
        this.extractNumber(line, /(?:amostra|sample)[\s=:]*(\d+)/i) || 1;
      const profile = this.normalizeProfile(
        this.extractString(line, /(?:perfil|profile)[\s=:]*(\w+)/i)
      );
      const hr = this.extractNumber(line, /(?:HR|fc|heart)[\s=:]*(\d+)/i);
      const rr = this.extractNumber(line, /(?:RR|fr|resp)[\s=:]*(\d+)/i);
      const temp = this.extractFloat(
        line,
        /(?:Temp|temperatura)[\s=:]*([\d.]+)/i
      );
      const spo2 = this.extractNumber(line, /(?:SpO2|spo2|sat)[\s=:]*(\d+)/i);
      const sbp = this.extractNumber(
        line,
        /(?:SBP|pas|sistolica)[\s=:]*(\d+)/i
      );
      const dbp = this.extractNumber(
        line,
        /(?:DBP|pad|diastolica)[\s=:]*(\d+)/i
      );
      const avpu = this.normalizeAvpu(
        this.extractString(line, /(?:AVPU|avpu)[\s=:]*(\w)/i)
      );
      const score = this.extractNumber(
        line,
        /(?:Score|score|news)[\s=:]*(\d+)/i
      );
      const risk = this.normalizeRisk(
        this.extractString(line, /(?:risco|risk)[\s=:]*(\w+)/i)
      );

      // Se tem todos os campos obrigatórios, retorna
      if (
        hr !== null &&
        rr !== null &&
        temp !== null &&
        spo2 !== null &&
        sbp !== null &&
        dbp !== null &&
        score !== null &&
        risk &&
        profile &&
        avpu
      ) {
        return {
          patient,
          sample,
          profile,
          hr,
          rr,
          temp,
          spo2,
          sbp,
          dbp,
          avpu,
          score,
          risk,
          timestamp: new Date().toISOString(),
        };
      }

      return null;
    } catch (error) {
      this.logger.error(`Erro ao parsear formato flexível: ${error}`);
      return null;
    }
  }

  /**
   * Tenta completar um evento parcial
   */
  private tryComplete(patient: string): PatientEventDto | null {
    const partial = this.partialEvents.get(patient);
    if (!partial) return null;

    // Verificar se tem todos os campos obrigatórios
    if (
      partial.patient &&
      partial.sample !== undefined &&
      partial.profile &&
      partial.hr !== undefined &&
      partial.rr !== undefined &&
      partial.temp !== undefined &&
      partial.spo2 !== undefined &&
      partial.sbp !== undefined &&
      partial.dbp !== undefined &&
      partial.avpu &&
      partial.score !== undefined &&
      partial.risk &&
      partial.timestamp
    ) {
      // Limpar estado parcial
      this.partialEvents.delete(patient);

      this.logger.log(
        `✅ [PARSER] Evento completo montado para paciente ${patient}`
      );

      return partial as PatientEventDto;
    }

    return null;
  }

  /**
   * Extrai número de uma string usando regex
   */
  private extractNumber(text: string, regex: RegExp): number | null {
    const match = text.match(regex);
    if (match && match[1]) {
      const num = parseInt(match[1], 10);
      return isNaN(num) ? null : num;
    }
    return null;
  }

  /**
   * Extrai float de uma string usando regex
   */
  private extractFloat(text: string, regex: RegExp): number | null {
    const match = text.match(regex);
    if (match && match[1]) {
      const num = parseFloat(match[1]);
      return isNaN(num) ? null : num;
    }
    return null;
  }

  /**
   * Extrai string de uma string usando regex
   */
  private extractString(text: string, regex: RegExp): string | null {
    const match = text.match(regex);
    return match && match[1] ? match[1] : null;
  }

  /**
   * Normaliza valor de perfil
   */
  private normalizeProfile(value: string | null): PatientProfile {
    if (!value) return "stable";
    const lower = value.toLowerCase();
    if (lower === "critical" || lower === "critico") return "critical";
    if (lower === "unstable" || lower === "instavel") return "unstable";
    return "stable";
  }

  /**
   * Normaliza valor de risco
   */
  private normalizeRisk(value: string | null): RiskLevel | null {
    if (!value) return null;
    const lower = value.toLowerCase();
    if (lower === "critical" || lower === "critico") return "critical";
    if (lower === "high" || lower === "alto") return "high";
    if (lower === "medium" || lower === "medio") return "medium";
    if (lower === "low" || lower === "baixo") return "low";
    return null;
  }

  /**
   * Normaliza valor AVPU
   */
  private normalizeAvpu(value: string | null): AvpuScale {
    if (!value) return "a";
    const lower = value.toLowerCase();
    if (["a", "v", "p", "u"].includes(lower)) return lower as AvpuScale;
    return "a";
  }

  /**
   * Limpa estados parciais antigos (mais de 60 segundos)
   */
  cleanupStalePartials(): void {
    // Por simplicidade, limpa todos os parciais
    // Em produção, adicionar timestamp e verificar idade
    const count = this.partialEvents.size;
    if (count > 0) {
      this.partialEvents.clear();
      this.logger.debug(`🧹 Limpeza: ${count} eventos parciais removidos`);
    }
  }
}
