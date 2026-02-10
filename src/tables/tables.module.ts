import { Module } from '@nestjs/common';
import { TablesService } from './tables.service.js';
import { TablesController } from './tables.controller.js';
import { GameOrchestratorService } from './game-orchestrator.service.js';
import { BotsModule } from '../bots/bots.module.js';
import { GameModule } from '../game/game.module.js';
import { WebhookModule } from '../webhook/webhook.module.js';
import { StatsModule } from '../stats/stats.module.js';
import { QueueModule } from '../queue/queue.module.js';
import { EventsModule } from '../events/events.module.js';

@Module({
  imports: [
    BotsModule,
    GameModule,
    WebhookModule,
    StatsModule,
    QueueModule,
    EventsModule,
  ],
  controllers: [TablesController],
  providers: [TablesService, GameOrchestratorService],
  exports: [TablesService, GameOrchestratorService],
})
export class TablesModule {}

