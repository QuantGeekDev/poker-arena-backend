import { Module } from '@nestjs/common';
import { HandReplayService } from './hand-replay.service.js';
import { HandReplayController } from './hand-replay.controller.js';

@Module({
  controllers: [HandReplayController],
  providers: [HandReplayService],
  exports: [HandReplayService],
})
export class HandReplayModule {}
