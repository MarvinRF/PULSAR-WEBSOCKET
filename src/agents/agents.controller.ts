import { Controller, Get, Param, Query } from '@nestjs/common';
import { AgentsService } from './agents.service';

@Controller('agents')
export class AgentsController {
  constructor(private readonly agentsService: AgentsService) {}

  @Get('log')
  getRecentLog(@Query('limit') limit?: string) {
    return this.agentsService.getRecent(limit ? parseInt(limit, 10) : undefined);
  }

  @Get('known')
  getKnownAgents() {
    return { agents: this.agentsService.getKnownAgents() };
  }

  @Get(':agent/log')
  getAgentLog(@Param('agent') agent: string, @Query('limit') limit?: string) {
    return this.agentsService.getByAgent(agent, limit ? parseInt(limit, 10) : undefined);
  }
}
