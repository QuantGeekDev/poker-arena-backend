import { Injectable, Inject, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { eq, lt } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.module.js';
import { activeGameStates, tables } from '../database/schema.js';
import { GameQueueService } from '../queue/game-queue.service.js';
import { GameEventService } from '../events/game-event.service.js';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../database/schema.js';

const STALLED_THRESHOLD_MS = 2 * 60 * 1000;

@Injectable()
export class GameRecoveryService {
  private readonly logger = new Logger(GameRecoveryService.name);
  private isRecovering = false;

  constructor(
    @Inject(DRIZZLE) private db: PostgresJsDatabase<typeof schema>,
    private gameQueueService: GameQueueService,
    private gameEventService: GameEventService,
  ) {}

  @Cron(CronExpression.EVERY_30_SECONDS)
  async recoverStalledGames(): Promise<void> {
    if (this.isRecovering) {
      this.logger.debug('Recovery already in progress, skipping');
      return;
    }

    this.isRecovering = true;

    try {
      const stalledThreshold = new Date(Date.now() - STALLED_THRESHOLD_MS);

      const stalledGames = await this.db
        .select({
          id: activeGameStates.id,
          tableId: activeGameStates.tableId,
          handId: activeGameStates.handId,
          updatedAt: activeGameStates.updatedAt,
        })
        .from(activeGameStates)
        .where(lt(activeGameStates.updatedAt, stalledThreshold));

      if (stalledGames.length === 0) {
        return;
      }

      this.logger.log(`Found ${stalledGames.length} stalled games`);

      for (const game of stalledGames) {
        const existingJobs = await this.gameQueueService.getJobsByTable(
          game.tableId,
        );

        if (existingJobs.length > 0) {
          this.logger.debug(
            `Table ${game.tableId} already has ${existingJobs.length} pending jobs, skipping recovery`,
          );
          continue;
        }

        this.logger.log(
          `Recovering stalled game at table ${game.tableId}, last updated: ${game.updatedAt.toISOString()}`,
        );

        await this.gameQueueService.addRecoverGameJob({
          tableId: game.tableId,
          reason: `Stalled for ${Math.round((Date.now() - game.updatedAt.getTime()) / 1000)}s`,
        });

        await this.gameEventService.emit({
          tableId: game.tableId,
          handId: game.handId,
          eventType: 'game_resumed',
          data: {
            timestamp: new Date().toISOString(),
            resumedBy: 'recovery_service',
          },
        });
      }
    } catch (error) {
      this.logger.error(`Error during recovery scan: ${error}`);
    } finally {
      this.isRecovering = false;
    }
  }

  async forceRecoverTable(
    tableId: string,
  ): Promise<{ success: boolean; message: string }> {
    try {
      const [gameState] = await this.db
        .select()
        .from(activeGameStates)
        .where(eq(activeGameStates.tableId, tableId))
        .limit(1);

      if (!gameState) {
        return {
          success: false,
          message: 'No active game found at this table',
        };
      }

      await this.db
        .update(activeGameStates)
        .set({ updatedAt: new Date() })
        .where(eq(activeGameStates.tableId, tableId));

      await this.gameQueueService.addRecoverGameJob({
        tableId,
        reason: 'Manual recovery triggered',
      });

      return { success: true, message: 'Recovery job queued' };
    } catch (error) {
      this.logger.error(`Error during force recovery: ${error}`);
      return { success: false, message: `Recovery failed: ${error}` };
    }
  }

  async abortStalledGame(
    tableId: string,
  ): Promise<{ success: boolean; message: string }> {
    try {
      const [gameState] = await this.db
        .select()
        .from(activeGameStates)
        .where(eq(activeGameStates.tableId, tableId))
        .limit(1);

      if (!gameState) {
        return {
          success: false,
          message: 'No active game found at this table',
        };
      }

      await this.gameQueueService.removeJobsByTable(tableId);

      await this.db
        .delete(activeGameStates)
        .where(eq(activeGameStates.tableId, tableId));

      await this.db
        .update(tables)
        .set({ status: 'waiting' })
        .where(eq(tables.id, tableId));

      await this.gameEventService.emit({
        tableId,
        handId: gameState.handId,
        eventType: 'game_paused',
        data: {
          timestamp: new Date().toISOString(),
          reason: 'Game aborted due to stall',
        },
      });

      this.logger.log(`Aborted stalled game at table ${tableId}`);

      return { success: true, message: 'Game aborted successfully' };
    } catch (error) {
      this.logger.error(`Error aborting game: ${error}`);
      return { success: false, message: `Abort failed: ${error}` };
    }
  }

  async getRecoveryStatus(): Promise<{
    isRecovering: boolean;
    stalledGames: number;
    pendingRecoveryJobs: number;
  }> {
    const stalledThreshold = new Date(Date.now() - STALLED_THRESHOLD_MS);

    const stalledGames = await this.db
      .select({ id: activeGameStates.id })
      .from(activeGameStates)
      .where(lt(activeGameStates.updatedAt, stalledThreshold));

    const queueStats = await this.gameQueueService.getQueueStats();

    return {
      isRecovering: this.isRecovering,
      stalledGames: stalledGames.length,
      pendingRecoveryJobs: queueStats.waiting + queueStats.delayed,
    };
  }
}
