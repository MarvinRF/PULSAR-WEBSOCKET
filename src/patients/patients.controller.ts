import { Controller, Get, Param, Query, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { PatientsService } from './patients.service';
import { 
  PatientResponseDto, 
  PatientsLatestResponseDto,
  PatientsStatsResponseDto,
  PatientHistoryResponseDto,
} from './dto/patient-event.dto';

/**
 * Controlador REST para consulta de dados de pacientes
 * Versionado em /v1/patients/*
 */
@Controller('v1/patients')
export class PatientsController {
  private readonly logger = new Logger(PatientsController.name);

  constructor(private readonly patientsService: PatientsService) {}

  /**
   * GET /v1/patients/latest
   * Retorna o estado mais recente de todos os pacientes
   */
  @Get('latest')
  getLatestPatients(): PatientsLatestResponseDto {
    this.logger.log('📥 GET /v1/patients/latest');
    return this.patientsService.getLatestPatients();
  }

  /**
   * GET /v1/patients/high-risk
   * Retorna apenas pacientes com risco alto ou crítico
   */
  @Get('high-risk')
  getHighRiskPatients(): { patients: PatientResponseDto[]; count: number; timestamp: string } {
    this.logger.log('📥 GET /v1/patients/high-risk');
    const patients = this.patientsService.getHighRiskPatients();
    return {
      patients,
      count: patients.length,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * GET /v1/patients/stats
   * Retorna estatísticas gerais
   */
  @Get('stats')
  getStats(): PatientsStatsResponseDto {
    this.logger.log('📥 GET /v1/patients/stats');
    return this.patientsService.getStats();
  }

  /**
   * GET /v1/patients/:id
   * Retorna o estado atual de um paciente específico
   */
  @Get(':id')
  getPatient(@Param('id') id: string): PatientResponseDto {
    this.logger.log(`📥 GET /v1/patients/${id}`);
    
    const patient = this.patientsService.getPatient(id);
    
    if (!patient) {
      throw new HttpException(
        { 
          message: `Paciente ${id} não encontrado`, 
          code: 'PATIENT_NOT_FOUND',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.NOT_FOUND,
      );
    }
    
    return patient;
  }

  /**
   * GET /v1/patients/:id/history
   * Retorna o histórico de um paciente específico
   */
  @Get(':id/history')
  getPatientHistory(
    @Param('id') id: string,
    @Query('limit') limit?: string,
  ): PatientHistoryResponseDto {
    const limitNum = limit ? parseInt(limit, 10) : undefined;
    this.logger.log(`📥 GET /v1/patients/${id}/history (limit: ${limitNum || 'all'})`);
    
    return this.patientsService.getPatientHistory(id, limitNum);
  }
}

/**
 * Controlador de fallback para rota antiga (compatibilidade)
 * Redireciona para /v1/*
 */
@Controller('patients')
export class PatientsLegacyController {
  private readonly logger = new Logger(PatientsLegacyController.name);

  constructor(private readonly patientsService: PatientsService) {}

  @Get('latest')
  getLatestPatients(): PatientsLatestResponseDto {
    this.logger.warn('⚠️ Usando rota legada /patients/latest - migre para /v1/patients/latest');
    return this.patientsService.getLatestPatients();
  }

  @Get('high-risk')
  getHighRiskPatients(): { patients: PatientResponseDto[]; count: number; timestamp: string } {
    this.logger.warn('⚠️ Usando rota legada /patients/high-risk');
    const patients = this.patientsService.getHighRiskPatients();
    return {
      patients,
      count: patients.length,
      timestamp: new Date().toISOString(),
    };
  }

  @Get('stats')
  getStats(): PatientsStatsResponseDto {
    this.logger.warn('⚠️ Usando rota legada /patients/stats');
    return this.patientsService.getStats();
  }

  @Get(':id')
  getPatient(@Param('id') id: string): PatientResponseDto {
    this.logger.warn(`⚠️ Usando rota legada /patients/${id}`);
    const patient = this.patientsService.getPatient(id);
    if (!patient) {
      throw new HttpException(
        { message: `Paciente ${id} não encontrado`, code: 'PATIENT_NOT_FOUND' },
        HttpStatus.NOT_FOUND,
      );
    }
    return patient;
  }

  @Get(':id/history')
  getPatientHistory(
    @Param('id') id: string,
    @Query('limit') limit?: string,
  ): PatientHistoryResponseDto {
    this.logger.warn(`⚠️ Usando rota legada /patients/${id}/history`);
    const limitNum = limit ? parseInt(limit, 10) : undefined;
    return this.patientsService.getPatientHistory(id, limitNum);
  }
}
