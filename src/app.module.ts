import { Module } from '@nestjs/common';
import { PatientsModule } from './patients/patients.module';
import { WebsocketModule } from './websocket/websocket.module';
import { RedisModule } from './redis/redis.module';

@Module({
  imports: [
    PatientsModule,
    WebsocketModule,
    RedisModule,
  ],
})
export class AppModule {}
