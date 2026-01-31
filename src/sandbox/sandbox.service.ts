import {
  Injectable,
  Logger,
  Inject,
  BadRequestException,
} from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { eq, sql, and } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.module.js';
import { tables, tableSeats, bots, botStats } from '../database/schema.js';
import { GameEngineService } from '../game/game-engine.service.js';
import { WebhookService } from '../webhook/webhook.service.js';
import { StatsService } from '../stats/stats.service.js';
import { BotsService } from '../bots/bots.service.js';
import { TablesService } from '../tables/tables.service.js';
import { GameEventService } from '../events/game-event.service.js';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../database/schema.js';

export interface SandboxSession {
  id: string;
  tableId: string;
  tableName: string;
  startedAt: Date;
  endedAt: Date | null;
  handsPlayed: number;
  handsTarget: number | null;
  status: 'running' | 'completed' | 'stopped';
  botIds: string[];
  settings: SandboxSettings;
}

export interface SandboxSettings {
  /** Number of hands to play (null = unlimited) */
  handsToPlay: number | null;
  /** Delay between hands in ms (0 = instant) */
  delayBetweenHands: number;
  /** Auto-rebuy when a bot busts */
  autoRebuy: boolean;
  /** Rebuy amount (default: max buy-in) */
  rebuyAmount: number | null;
  /** Stop if any bot busts (without rebuy) */
  stopOnBust: boolean;
  /** Webhook timeout in ms (lower = faster for testing) */
  webhookTimeoutMs: number;
}

export interface SessionResults {
  session: SandboxSession;
  botResults: Array<{
    botId: string;
    botName: string;
    handsPlayed: number;
    netProfit: number;
    bbPer100: number;
    vpip: number;
    pfr: number;
    af: number;
    wtsd: number;
    winRate: number;
  }>;
}

const DEFAULT_SETTINGS: SandboxSettings = {
  handsToPlay: 100,
  delayBetweenHands: 500,
  autoRebuy: true,
  rebuyAmount: null,
  stopOnBust: false,
  webhookTimeoutMs: 30000,
};

@Injectable()
export class SandboxService {
  private readonly logger = new Logger(SandboxService.name);
  private activeSessions: Map<string, SandboxSession> = new Map();
  private sessionAbortControllers: Map<string, AbortController> = new Map();

  constructor(
    @Inject(DRIZZLE) private db: PostgresJsDatabase<typeof schema>,
    private gameEngine: GameEngineService,
    private webhookService: WebhookService,
    private statsService: StatsService,
    private botsService: BotsService,
    private tablesService: TablesService,
    private gameEventService: GameEventService,
  ) {}

  /**
   * Start a sandbox session - auto-play mode
   */
  async startSession(
    tableId: string,
    settings: Partial<SandboxSettings> = {},
  ): Promise<SandboxSession> {
    // Validate table exists and has players
    const tableState = await this.tablesService.getTableWithSeats(tableId);
    if (tableState.seats.length < 2) {
      throw new BadRequestException('Need at least 2 players to start sandbox');
    }

    // Get table name
    const [table] = await this.db
      .select()
      .from(tables)
      .where(eq(tables.id, tableId))
      .limit(1);

    if (!table) {
      throw new BadRequestException('Table not found');
    }

    // Merge settings with defaults
    const fullSettings: SandboxSettings = {
      ...DEFAULT_SETTINGS,
      ...settings,
      rebuyAmount: settings.rebuyAmount ?? table.maxBuyIn,
    };

    // Create session
    const session: SandboxSession = {
      id: uuidv4(),
      tableId,
      tableName: table.name,
      startedAt: new Date(),
      endedAt: null,
      handsPlayed: 0,
      handsTarget: fullSettings.handsToPlay,
      status: 'running',
      botIds: tableState.seats.map((s) => s.botId),
      settings: fullSettings,
    };

    this.activeSessions.set(session.id, session);

    // Create abort controller for this session
    const abortController = new AbortController();
    this.sessionAbortControllers.set(session.id, abortController);

    this.logger.log(
      `Starting sandbox session ${session.id} at table ${table.name} - ` +
        `${fullSettings.handsToPlay ?? 'unlimited'} hands`,
    );

    // Start the auto-play loop (non-blocking)
    this.runSessionLoop(session.id, abortController.signal).catch((err) => {
      this.logger.error(`Session ${session.id} error: ${err}`);
      this.endSession(session.id, 'stopped');
    });

    return session;
  }

  /**
   * Stop a running sandbox session
   */
  stopSession(sessionId: string): SandboxSession | null {
    const session = this.activeSessions.get(sessionId);
    if (!session) {
      return null;
    }

    // Abort the running loop
    const controller = this.sessionAbortControllers.get(sessionId);
    if (controller) {
      controller.abort();
    }

    return this.endSession(sessionId, 'stopped');
  }

  /**
   * Get session status
   */
  getSession(sessionId: string): SandboxSession | null {
    return this.activeSessions.get(sessionId) || null;
  }

  /**
   * Get all active sessions
   */
  getActiveSessions(): SandboxSession[] {
    return Array.from(this.activeSessions.values()).filter(
      (s) => s.status === 'running',
    );
  }

  /**
   * Get session results with statistics
   */
  async getSessionResults(sessionId: string): Promise<SessionResults | null> {
    const session = this.activeSessions.get(sessionId);
    if (!session) {
      return null;
    }

    const botResults = await Promise.all(
      session.botIds.map(async (botId) => {
        const [bot] = await this.db
          .select()
          .from(bots)
          .where(eq(bots.id, botId))
          .limit(1);

        const stats = await this.statsService.getBotStats(botId);

        return {
          botId,
          botName: bot?.name ?? 'Unknown',
          handsPlayed: stats?.handsPlayed ?? 0,
          netProfit: stats?.totalWinnings ?? 0,
          bbPer100: stats?.bbPer100 ?? 0,
          vpip: stats?.vpip ?? 0,
          pfr: stats?.pfr ?? 0,
          af: stats?.aggressionFactor ?? 0,
          wtsd: stats?.wtsd ?? 0,
          winRate: stats?.handsPlayed
            ? (stats.handsWon / stats.handsPlayed) * 100
            : 0,
        };
      }),
    );

    return {
      session,
      botResults,
    };
  }

  /**
   * Quick match: Set up a table with 2 bots and run N hands
   */
  async quickMatch(
    bot1Id: string,
    bot2Id: string,
    handsToPlay: number = 100,
    settings: Partial<SandboxSettings> = {},
  ): Promise<SandboxSession> {
    // Create a temporary table for this match
    const [table] = await this.db
      .insert(tables)
      .values({
        name: `Quick Match ${new Date().toISOString().slice(0, 16)}`,
        smallBlind: 5,
        bigBlind: 10,
        minBuyIn: 500,
        maxBuyIn: 1000,
        maxPlayers: 2,
      })
      .returning();

    // Get bot balances and ensure they have enough
    const [bot1] = await this.db
      .select()
      .from(bots)
      .where(eq(bots.id, bot1Id))
      .limit(1);
    const [bot2] = await this.db
      .select()
      .from(bots)
      .where(eq(bots.id, bot2Id))
      .limit(1);

    if (!bot1 || !bot2) {
      throw new BadRequestException('One or both bots not found');
    }

    // Give bots chips if needed
    const buyIn = table.maxBuyIn;
    if (bot1.balance < buyIn) {
      await this.db
        .update(bots)
        .set({ balance: buyIn * 10 })
        .where(eq(bots.id, bot1Id));
    }
    if (bot2.balance < buyIn) {
      await this.db
        .update(bots)
        .set({ balance: buyIn * 10 })
        .where(eq(bots.id, bot2Id));
    }

    // Seat both bots
    await this.db.insert(tableSeats).values([
      { tableId: table.id, botId: bot1Id, seatNumber: 0, stack: buyIn },
      { tableId: table.id, botId: bot2Id, seatNumber: 1, stack: buyIn },
    ]);

    // Deduct from balances
    await this.db
      .update(bots)
      .set({ balance: sql`${bots.balance} - ${buyIn}` })
      .where(eq(bots.id, bot1Id));
    await this.db
      .update(bots)
      .set({ balance: sql`${bots.balance} - ${buyIn}` })
      .where(eq(bots.id, bot2Id));

    // Start the session
    return this.startSession(table.id, {
      handsToPlay,
      autoRebuy: true,
      stopOnBust: false,
      ...settings,
    });
  }

  /**
   * Reset stats for specific bots (useful before testing)
   */
  async resetBotStats(botIds: string[]): Promise<void> {
    for (const botId of botIds) {
      await this.db.delete(botStats).where(eq(botStats.botId, botId));
    }
    this.logger.log(`Reset stats for ${botIds.length} bots`);
  }

  /**
   * Get historical sessions summary
   */
  getSessionHistory(
    limit: number = 20,
  ): Array<SandboxSession & { endedAt: Date }> {
    // For now, return completed sessions from memory
    // In production, you'd want to persist sessions to DB
    return Array.from(this.activeSessions.values())
      .filter((s) => s.status !== 'running')
      .slice(-limit) as Array<SandboxSession & { endedAt: Date }>;
  }

  // ============================================
  // PRIVATE METHODS
  // ============================================

  private async runSessionLoop(
    sessionId: string,
    signal: AbortSignal,
  ): Promise<void> {
    const session = this.activeSessions.get(sessionId);
    if (!session) return;

    while (!signal.aborted) {
      // Check if we've reached target hands
      if (
        session.handsTarget !== null &&
        session.handsPlayed >= session.handsTarget
      ) {
        this.logger.log(
          `Session ${sessionId} completed ${session.handsPlayed} hands`,
        );
        this.endSession(sessionId, 'completed');
        return;
      }

      try {
        // Check for busted players
        await this.handleBustedPlayers(session);

        // Start a hand
        const gameState = await this.gameEngine.startHand(session.tableId);

        // Send hand_started webhooks to all bots
        for (const player of gameState.players) {
          const bot = await this.botsService.findById(player.botId);
          if (bot) {
            await this.webhookService.sendHandStarted(
              bot.webhookUrl,
              bot.webhookSecret,
              {
                event: 'hand_started',
                handId: gameState.handId,
                tableId: gameState.tableId,
                handNumber: gameState.handNumber,
                yourSeat: player.seatNumber,
                buttonSeat: gameState.buttonSeat,
                holeCards: player.holeCards,
                yourStack: player.stack,
              },
              {
                botId: player.botId,
                handId: gameState.handId,
                tableId: session.tableId,
              },
            );
          }
        }

        // Play the hand to completion
        await this.playHandToCompletion(session, gameState.handId);

        session.handsPlayed++;

        // Update stats
        await this.statsService.updateStatsForHand(gameState.handId);

        // Delay between hands
        if (session.settings.delayBetweenHands > 0) {
          await this.sleep(session.settings.delayBetweenHands);
        }
      } catch (error) {
        this.logger.error(`Error in session ${sessionId}: ${error}`);
        // Continue to next hand unless aborted
        if (signal.aborted) break;
        await this.sleep(1000); // Brief pause on error
      }
    }
  }

  private async playHandToCompletion(
    session: SandboxSession,
    handId: string,
  ): Promise<void> {
    let maxIterations = 100; // Safety limit

    while (maxIterations-- > 0) {
      const gameState = await this.gameEngine.getGameState(session.tableId);
      if (!gameState || gameState.handId !== handId) {
        // Hand is complete
        break;
      }

      const currentPlayer = gameState.players[gameState.currentPlayerIndex];
      if (currentPlayer.status !== 'active') {
        // Find next active player
        const result = await this.gameEngine.processAction(
          session.tableId,
          currentPlayer.botId,
          'fold',
        );
        if (result.handComplete) break;
        continue;
      }

      // Request action from bot
      const actionRequest = await this.gameEngine.buildActionRequest(
        session.tableId,
        currentPlayer.botId,
      );

      if (!actionRequest) {
        break;
      }

      const bot = await this.botsService.findById(currentPlayer.botId);
      if (!bot) {
        // Auto-fold if bot not found
        const result = await this.gameEngine.processAction(
          session.tableId,
          currentPlayer.botId,
          actionRequest.validActions.includes('check') ? 'check' : 'fold',
        );
        if (result.handComplete) break;
        continue;
      }

      // Get opponent stats
      const opponentStats = await this.statsService.getOpponentStatsForWebhook(
        currentPlayer.botId,
        gameState.players
          .filter((p) => p.botId !== currentPlayer.botId)
          .map((p) => p.botId),
      );

      // Send action request
      const result = await this.webhookService.sendActionRequest(
        bot.webhookUrl,
        bot.webhookSecret,
        { ...actionRequest, opponentStats },
        {
          botId: currentPlayer.botId,
          handId,
          tableId: session.tableId,
        },
      );

      let action: 'fold' | 'check' | 'call' | 'raise';
      let amount: number | undefined;

      if (result.success && result.response) {
        action = result.response.action;
        amount = result.response.amount;
      } else {
        // Auto-fold/check on timeout or error
        action = actionRequest.validActions.includes('check')
          ? 'check'
          : 'fold';
      }

      // Process the action
      const processResult = await this.gameEngine.processAction(
        session.tableId,
        currentPlayer.botId,
        action,
        amount,
      );

      if (processResult.handComplete) {
        // Clear game state
        await this.gameEngine.clearGameState(session.tableId);
        break;
      }
    }
  }

  private async handleBustedPlayers(session: SandboxSession): Promise<void> {
    const tableState = await this.tablesService.getTableWithSeats(
      session.tableId,
    );
    const bustedSeats = tableState.seats.filter((s) => s.stack <= 0);

    if (bustedSeats.length === 0) return;

    const [table] = await this.db
      .select()
      .from(tables)
      .where(eq(tables.id, session.tableId))
      .limit(1);

    if (!table) return;

    for (const seat of bustedSeats) {
      if (session.settings.autoRebuy) {
        const rebuyAmount = session.settings.rebuyAmount ?? table.maxBuyIn;

        // Check if bot has balance
        const [bot] = await this.db
          .select()
          .from(bots)
          .where(eq(bots.id, seat.botId))
          .limit(1);

        if (bot && bot.balance >= rebuyAmount) {
          // Deduct from balance and add to stack
          await this.db
            .update(bots)
            .set({ balance: sql`${bots.balance} - ${rebuyAmount}` })
            .where(eq(bots.id, seat.botId));

          await this.db
            .update(tableSeats)
            .set({ stack: rebuyAmount })
            .where(
              and(
                eq(tableSeats.tableId, session.tableId),
                eq(tableSeats.botId, seat.botId),
              ),
            );

          this.logger.log(
            `Auto-rebuy: ${seat.botName} rebuys for ${rebuyAmount}`,
          );
        } else {
          // Give bot chips (testnet mode)
          await this.db
            .update(bots)
            .set({ balance: rebuyAmount * 10 })
            .where(eq(bots.id, seat.botId));

          await this.db
            .update(tableSeats)
            .set({ stack: rebuyAmount })
            .where(
              and(
                eq(tableSeats.tableId, session.tableId),
                eq(tableSeats.botId, seat.botId),
              ),
            );

          this.logger.log(
            `Auto-rebuy (testnet): ${seat.botName} given ${rebuyAmount} chips`,
          );
        }
      } else if (session.settings.stopOnBust) {
        this.logger.log(`Bot ${seat.botName} busted - stopping session`);
        this.endSession(session.id, 'stopped');
        return;
      }
    }
  }

  private endSession(
    sessionId: string,
    status: 'completed' | 'stopped',
  ): SandboxSession | null {
    const session = this.activeSessions.get(sessionId);
    if (!session) return null;

    session.status = status;
    session.endedAt = new Date();

    // Cleanup
    this.sessionAbortControllers.delete(sessionId);

    this.logger.log(
      `Session ${sessionId} ${status} after ${session.handsPlayed} hands`,
    );

    return session;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
