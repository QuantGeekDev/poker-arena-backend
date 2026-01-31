import { Module } from '@nestjs/common';
import { SandboxController } from './sandbox.controller.js';
import { SandboxService } from './sandbox.service.js';
import { LeaderboardService } from './leaderboard.service.js';
import { GameModule } from '../game/game.module.js';
import { WebhookModule } from '../webhook/webhook.module.js';
import { StatsModule } from '../stats/stats.module.js';
import { BotsModule } from '../bots/bots.module.js';
import { TablesModule } from '../tables/tables.module.js';
import { EventsModule } from '../events/events.module.js';
import { DatabaseModule } from '../database/database.module.js';

@Module({
  imports: [
    DatabaseModule,
    GameModule,
    WebhookModule,
    StatsModule,
    BotsModule,
    TablesModule,
    EventsModule,
  ],
  controllers: [SandboxController],
  providers: [SandboxService, LeaderboardService],
  exports: [SandboxService, LeaderboardService],
})
export class SandboxModule {}
