import { Module, forwardRef } from '@nestjs/common';
import { IngestGateway } from './ingest.gateway';
import { BroadcastGateway } from './broadcast.gateway';
import { RedisModule } from '../redis/redis.module';
import { AgentsModule } from '../agents/agents.module';

@Module({
  imports: [forwardRef(() => RedisModule), AgentsModule],
  providers: [
    // BroadcastGateway deve ser instanciado primeiro (IngestGateway depende dele)
    BroadcastGateway,
    IngestGateway,
  ],
  exports: [BroadcastGateway, IngestGateway],
})
export class WebsocketModule {}
