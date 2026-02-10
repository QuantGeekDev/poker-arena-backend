import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { GameEngineService } from './game-engine.service.js';
import { GameRecoveryService } from './game-recovery.service.js';
import { QueueModule } from '../queue/queue.module.js';
import { EventsModule } from '../events/events.module.js';
import { StatsModule } from '../stats/stats.module.js';

@Module({
  imports: [ScheduleModule.forRoot(), QueueModule, EventsModule, StatsModule],
  providers: [GameEngineService, GameRecoveryService],
  exports: [GameEngineService, GameRecoveryService],
})
export class GameModule {}

