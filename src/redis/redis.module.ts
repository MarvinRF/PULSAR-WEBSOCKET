import { Module, Global } from '@nestjs/common';
import { RedisService } from './redis.service';

@Global() // Disponível globalmente
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
