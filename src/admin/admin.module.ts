import { Module } from '@nestjs/common';
import { AdminService } from './admin.service.js';
import { AdminController } from './admin.controller.js';
import { DebugWebhookService } from './debug-webhook.service.js';
import { DebugWebhookController } from './debug-webhook.controller.js';
import { WebhookModule } from '../webhook/webhook.module.js';
import { GameModule } from '../game/game.module.js';
import { TablesModule } from '../tables/tables.module.js';
import { StatsModule } from '../stats/stats.module.js';

@Module({
  imports: [WebhookModule, GameModule, TablesModule, StatsModule],
  controllers: [AdminController, DebugWebhookController],
  providers: [AdminService, DebugWebhookService],
  exports: [AdminService, DebugWebhookService],
})
export class AdminModule {}
