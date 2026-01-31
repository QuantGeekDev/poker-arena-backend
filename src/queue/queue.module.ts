import { Module, Global } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { GameActionProcessor } from './game-action.processor.js';
import { GameQueueService } from './game-queue.service.js';
import { GAME_ACTIONS_QUEUE } from './constants.js';

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        connection: {
          host: configService.get<string>('REDIS_HOST', 'localhost'),
          port: configService.get<number>('REDIS_PORT', 6379),
          password: configService.get<string>(
            'REDIS_PASSWORD',
            'poker_arena_redis_secret',
          ),
          maxRetriesPerRequest: null,
        },
        defaultJobOptions: {
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 1000,
          },
          removeOnComplete: {
            age: 3600,
            count: 1000,
          },
          removeOnFail: {
            age: 86400,
            count: 5000,
          },
        },
      }),
      inject: [ConfigService],
    }),
    BullModule.registerQueue({
      name: GAME_ACTIONS_QUEUE,
    }),
  ],
  providers: [GameActionProcessor, GameQueueService],
  exports: [BullModule, GameQueueService, GameActionProcessor],
})
export class QueueModule {}
