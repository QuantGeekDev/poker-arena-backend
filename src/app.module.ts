import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DatabaseModule } from './database/database.module.js';
import { UsersModule } from './users/users.module.js';
import { AuthModule } from './auth/auth.module.js';
import { MailModule } from './mail/mail.module.js';
import { HealthModule } from './health/health.module.js';
import { BotsModule } from './bots/bots.module.js';
import { TablesModule } from './tables/tables.module.js';
import { GameModule } from './game/game.module.js';
import { WebhookModule } from './webhook/webhook.module.js';
import { StatsModule } from './stats/stats.module.js';
import { AdminModule } from './admin/admin.module.js';
import { EventsModule } from './events/events.module.js';
import { QueueModule } from './queue/queue.module.js';
import { SandboxModule } from './sandbox/sandbox.module.js';
import { HandReplayModule } from './hand-replay/hand-replay.module.js';
import { configuration, validate } from './config/index.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate,
      envFilePath: ['.env.local', '.env'],
    }),
    DatabaseModule,
    EventsModule,
    QueueModule,
    HealthModule,
    UsersModule,
    AuthModule,
    MailModule,
    BotsModule,
    TablesModule,
    GameModule,
    WebhookModule,
    StatsModule,
    AdminModule,
    SandboxModule,
    HandReplayModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
