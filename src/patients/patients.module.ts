import { Module, Global } from '@nestjs/common';
import { PatientsService } from './patients.service';
import { PatientsController, PatientsLegacyController } from './patients.controller';

@Global() // Torna o serviço disponível globalmente
@Module({
  controllers: [PatientsController, PatientsLegacyController],
  providers: [PatientsService],
  exports: [PatientsService],
})
export class PatientsModule {}
