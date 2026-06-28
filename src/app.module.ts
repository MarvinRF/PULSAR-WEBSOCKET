import { Module } from '@nestjs/common';
import { PatientsModule } from './patients/patients.module';
import { AgentsModule } from './agents/agents.module';
import { WebsocketModule } from './websocket/websocket.module';
import { RedisModule } from './redis/redis.module';

@Module({
  imports: [
    PatientsModule,
    AgentsModule,
    WebsocketModule,
    RedisModule,
  ],
})
export class AppModule {}
