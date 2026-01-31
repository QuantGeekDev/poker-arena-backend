import { Module, Global } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { GameEventService } from './game-event.service.js';
import { DatabaseModule } from '../database/database.module.js';

@Global()
@Module({
  imports: [
    EventEmitterModule.forRoot({
      wildcard: true,
      delimiter: '.',
      newListener: false,
      removeListener: false,
      maxListeners: 20,
      verboseMemoryLeak: true,
      ignoreErrors: false,
    }),
    DatabaseModule,
  ],
  providers: [GameEventService],
  exports: [GameEventService],
})
export class EventsModule {}
