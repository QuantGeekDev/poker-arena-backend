import { Injectable, Inject } from '@nestjs/common';
import { eq, desc, sql, isNull, and } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.module.js';
import {
  tables,
  tableSeats,
  bots,
  hands,
  handPlayers,
  actions,
  webhookLogs,
  gameEvents,
  users,
  type NewGameEvent,
} from '../database/schema.js';
import { WebhookService } from '../webhook/webhook.service.js';
import { GameEngineService } from '../game/game-engine.service.js';
import { StatsService } from '../stats/stats.service.js';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../database/schema.js';

@Injectable()
export class AdminService {
  constructor(
    @Inject(DRIZZLE) private db: PostgresJsDatabase<typeof schema>,
    private webhookService: WebhookService,
    private gameEngine: GameEngineService,
    private statsService: StatsService,
  ) {}

  async getDashboardStats() {
    const [tableCount] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(tables);

    const [activeTables] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(tables)
      .where(eq(tables.status, 'running'));

    const [botCount] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(bots);

    const [userCount] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(users);

    const [handCount] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(hands);

    const [webhookCount] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(webhookLogs);

    const [failedWebhooks] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(webhookLogs)
      .where(eq(webhookLogs.status, 'failed'));

    return {
      tables: {
        total: Number(tableCount.count),
        active: Number(activeTables.count),
      },
      bots: Number(botCount.count),
      users: Number(userCount.count),
      hands: Number(handCount.count),
      webhooks: {
        total: Number(webhookCount.count),
        failed: Number(failedWebhooks.count),
      },
    };
  }

  async getAllTables() {
    const allTables = await this.db
      .select({
        id: tables.id,
        name: tables.name,
        smallBlind: tables.smallBlind,
        bigBlind: tables.bigBlind,
        minBuyIn: tables.minBuyIn,
        maxBuyIn: tables.maxBuyIn,
        maxPlayers: tables.maxPlayers,
        status: tables.status,
        buttonSeat: tables.buttonSeat,
        createdAt: tables.createdAt,
      })
      .from(tables)
      .orderBy(desc(tables.createdAt));

    const result: Array<
      (typeof allTables)[0] & {
        seats: Array<{
          seatNumber: number;
          botId: string;
          botName: string;
          stack: number;
          status: 'waiting' | 'active' | 'sitting_out';
        }>;
        currentHandId: string | null;
        hasLiveState: boolean;
        liveState: {
          street: string;
          pot: number;
          board: string[];
          currentPlayerIndex: number;
          players: Array<{
            seatNumber: number;
            botId: string;
            botName: string;
            stack: number;
            status: string;
            position: string;
            investedThisStreet: number;
            investedThisHand: number;
            hasActed: boolean;
          }>;
          actionHistory: Array<{
            seat: number;
            street: string;
            action: string;
            amount: number | null;
          }>;
        } | null;
      }
    > = [];

    for (const table of allTables) {
      const seats = await this.db
        .select({
          seatNumber: tableSeats.seatNumber,
          botId: tableSeats.botId,
          botName: bots.name,
          stack: tableSeats.stack,
          status: tableSeats.status,
        })
        .from(tableSeats)
        .innerJoin(bots, eq(tableSeats.botId, bots.id))
        .where(eq(tableSeats.tableId, table.id));

      const [currentHand] = await this.db
        .select()
        .from(hands)
        .where(and(eq(hands.tableId, table.id), isNull(hands.endedAt)))
        .limit(1);

      const liveState = await this.gameEngine.getGameState(table.id);

      result.push({
        ...table,
        seats,
        currentHandId: currentHand?.id || null,
        hasLiveState: !!liveState,
        liveState: liveState
          ? {
              street: liveState.street,
              pot: liveState.pot,
              board: liveState.board,
              currentPlayerIndex: liveState.currentPlayerIndex,
              players: liveState.players.map((p) => ({
                seatNumber: p.seatNumber,
                botId: p.botId,
                botName: p.botName,
                stack: p.stack,
                status: p.status,
                position: p.position,
                investedThisStreet: p.investedThisStreet,
                investedThisHand: p.investedThisHand,
                hasActed: p.hasActed,
              })),
              actionHistory: liveState.actionHistory,
            }
          : null,
      });
    }

    return result;
  }

  async getTableDetail(tableId: string) {
    const [table] = await this.db
      .select()
      .from(tables)
      .where(eq(tables.id, tableId))
      .limit(1);

    if (!table) return null;

    const seats = await this.db
      .select({
        id: tableSeats.id,
        seatNumber: tableSeats.seatNumber,
        botId: tableSeats.botId,
        botName: bots.name,
        userId: bots.userId,
        stack: tableSeats.stack,
        status: tableSeats.status,
        webhookUrl: bots.webhookUrl,
      })
      .from(tableSeats)
      .innerJoin(bots, eq(tableSeats.botId, bots.id))
      .where(eq(tableSeats.tableId, tableId));

    const recentHands = await this.db
      .select()
      .from(hands)
      .where(eq(hands.tableId, tableId))
      .orderBy(desc(hands.startedAt))
      .limit(10);

    const liveState = await this.gameEngine.getGameState(tableId);

    return {
      ...table,
      seats,
      recentHands,
      liveState: liveState
        ? {
            handId: liveState.handId,
            street: liveState.street,
            pot: liveState.pot,
            board: liveState.board,
            players: liveState.players.map((p) => ({
              seatNumber: p.seatNumber,
              botId: p.botId,
              botName: p.botName,
              stack: p.stack,
              status: p.status,
              position: p.position,
              investedThisStreet: p.investedThisStreet,
              investedThisHand: p.investedThisHand,
              hasActed: p.hasActed,
            })),
            currentPlayerIndex: liveState.currentPlayerIndex,
            actionHistory: liveState.actionHistory,
          }
        : null,
    };
  }

  async getLiveGameState(tableId: string, botId: string) {
    return this.gameEngine.buildActionRequest(tableId, botId);
  }

  async getHandDetail(handId: string) {
    const [hand] = await this.db
      .select()
      .from(hands)
      .where(eq(hands.id, handId))
      .limit(1);

    if (!hand) return null;

    const players = await this.db
      .select({
        id: handPlayers.id,
        botId: handPlayers.botId,
        botName: bots.name,
        seatNumber: handPlayers.seatNumber,
        holeCards: handPlayers.holeCards,
        startingStack: handPlayers.startingStack,
        finalStack: handPlayers.finalStack,
        totalInvested: handPlayers.totalInvested,
        winnings: handPlayers.winnings,
        showedCards: handPlayers.showedCards,
        finalStatus: handPlayers.finalStatus,
      })
      .from(handPlayers)
      .innerJoin(bots, eq(handPlayers.botId, bots.id))
      .where(eq(handPlayers.handId, handId));

    const handActions = await this.db
      .select({
        id: actions.id,
        botId: actions.botId,
        botName: bots.name,
        street: actions.street,
        actionType: actions.actionType,
        amount: actions.amount,
        sequence: actions.sequence,
        createdAt: actions.createdAt,
      })
      .from(actions)
      .innerJoin(bots, eq(actions.botId, bots.id))
      .where(eq(actions.handId, handId))
      .orderBy(actions.sequence);

    const webhooks = await this.db
      .select()
      .from(webhookLogs)
      .where(eq(webhookLogs.handId, handId))
      .orderBy(webhookLogs.createdAt);

    return {
      ...hand,
      players,
      actions: handActions,
      webhooks,
    };
  }

  async getHandHistory(
    limit = 50,
    offset = 0,
    tableId?: string,
    _botId?: string,
  ) {
    let query = this.db
      .select({
        id: hands.id,
        tableId: hands.tableId,
        tableName: tables.name,
        handNumber: hands.handNumber,
        buttonSeat: hands.buttonSeat,
        board: hands.board,
        potTotal: hands.potTotal,
        street: hands.street,
        startedAt: hands.startedAt,
        endedAt: hands.endedAt,
      })
      .from(hands)
      .innerJoin(tables, eq(hands.tableId, tables.id))
      .orderBy(desc(hands.startedAt))
      .limit(limit)
      .offset(offset);

    if (tableId) {
      query = query.where(eq(hands.tableId, tableId)) as typeof query;
    }

    const handsList = await query;

    const result: Array<
      (typeof handsList)[0] & {
        players: Array<{
          botId: string;
          botName: string;
          seatNumber: number;
          finalStatus: 'folded' | 'showed' | 'mucked' | 'won' | null;
          winnings: number;
        }>;
      }
    > = [];

    for (const hand of handsList) {
      const players = await this.db
        .select({
          botId: handPlayers.botId,
          botName: bots.name,
          seatNumber: handPlayers.seatNumber,
          finalStatus: handPlayers.finalStatus,
          winnings: handPlayers.winnings,
        })
        .from(handPlayers)
        .innerJoin(bots, eq(handPlayers.botId, bots.id))
        .where(eq(handPlayers.handId, hand.id));

      result.push({
        ...hand,
        players,
      });
    }

    const [total] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(hands);

    return {
      hands: result,
      total: Number(total.count),
      limit,
      offset,
    };
  }

  async getWebhookLogs(
    limit = 50,
    offset = 0,
    _botId?: string,
    _handId?: string,
    _status?: string,
  ) {
    const baseQuery = this.db
      .select({
        id: webhookLogs.id,
        botId: webhookLogs.botId,
        botName: bots.name,
        handId: webhookLogs.handId,
        tableId: webhookLogs.tableId,
        eventType: webhookLogs.eventType,
        webhookUrl: webhookLogs.webhookUrl,
        status: webhookLogs.status,
        responseStatus: webhookLogs.responseStatus,
        errorMessage: webhookLogs.errorMessage,
        durationMs: webhookLogs.durationMs,
        createdAt: webhookLogs.createdAt,
        completedAt: webhookLogs.completedAt,
      })
      .from(webhookLogs)
      .innerJoin(bots, eq(webhookLogs.botId, bots.id))
      .orderBy(desc(webhookLogs.createdAt))
      .limit(limit)
      .offset(offset);

    const logs = await baseQuery;

    const [total] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(webhookLogs);

    return {
      logs,
      total: Number(total.count),
      limit,
      offset,
    };
  }

  async getWebhookLogDetail(logId: string) {
    const [log] = await this.db
      .select({
        id: webhookLogs.id,
        botId: webhookLogs.botId,
        botName: bots.name,
        handId: webhookLogs.handId,
        tableId: webhookLogs.tableId,
        eventType: webhookLogs.eventType,
        webhookUrl: webhookLogs.webhookUrl,
        requestPayload: webhookLogs.requestPayload,
        responsePayload: webhookLogs.responsePayload,
        status: webhookLogs.status,
        responseStatus: webhookLogs.responseStatus,
        errorMessage: webhookLogs.errorMessage,
        durationMs: webhookLogs.durationMs,
        createdAt: webhookLogs.createdAt,
        completedAt: webhookLogs.completedAt,
      })
      .from(webhookLogs)
      .innerJoin(bots, eq(webhookLogs.botId, bots.id))
      .where(eq(webhookLogs.id, logId))
      .limit(1);

    return log || null;
  }

  async resendWebhook(logId: string) {
    return this.webhookService.resendWebhook(logId);
  }

  async getAllBots() {
    return this.db
      .select({
        id: bots.id,
        userId: bots.userId,
        userName: users.username,
        name: bots.name,
        webhookUrl: bots.webhookUrl,
        balance: bots.balance,
        isActive: bots.isActive,
        createdAt: bots.createdAt,
      })
      .from(bots)
      .innerJoin(users, eq(bots.userId, users.id))
      .orderBy(desc(bots.createdAt));
  }

  async getBotDetail(botId: string) {
    const [bot] = await this.db
      .select({
        id: bots.id,
        userId: bots.userId,
        userName: users.username,
        name: bots.name,
        webhookUrl: bots.webhookUrl,
        webhookSecret: bots.webhookSecret,
        balance: bots.balance,
        isActive: bots.isActive,
        createdAt: bots.createdAt,
      })
      .from(bots)
      .innerJoin(users, eq(bots.userId, users.id))
      .where(eq(bots.id, botId))
      .limit(1);

    if (!bot) return null;

    const [seat] = await this.db
      .select({
        tableId: tableSeats.tableId,
        tableName: tables.name,
        seatNumber: tableSeats.seatNumber,
        stack: tableSeats.stack,
        status: tableSeats.status,
      })
      .from(tableSeats)
      .innerJoin(tables, eq(tableSeats.tableId, tables.id))
      .where(eq(tableSeats.botId, botId))
      .limit(1);

    const recentHands = await this.db
      .select({
        handId: handPlayers.handId,
        handNumber: hands.handNumber,
        tableId: hands.tableId,
        holeCards: handPlayers.holeCards,
        winnings: handPlayers.winnings,
        finalStatus: handPlayers.finalStatus,
        playedAt: hands.startedAt,
      })
      .from(handPlayers)
      .innerJoin(hands, eq(handPlayers.handId, hands.id))
      .where(eq(handPlayers.botId, botId))
      .orderBy(desc(hands.startedAt))
      .limit(10);

    const recentWebhooks = await this.db
      .select()
      .from(webhookLogs)
      .where(eq(webhookLogs.botId, botId))
      .orderBy(desc(webhookLogs.createdAt))
      .limit(10);

    return {
      ...bot,
      currentSeat: seat || null,
      recentHands,
      recentWebhooks,
    };
  }

  async getAllUsers() {
    const allUsers = await this.db
      .select({
        id: users.id,
        email: users.email,
        username: users.username,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));

    const result: Array<(typeof allUsers)[0] & { botCount: number }> = [];
    for (const user of allUsers) {
      const [botCount] = await this.db
        .select({ count: sql<number>`count(*)` })
        .from(bots)
        .where(eq(bots.userId, user.id));

      result.push({
        ...user,
        botCount: Number(botCount.count),
      });
    }

    return result;
  }

  async logGameEvent(
    tableId: string,
    eventType: string,
    eventData: Record<string, unknown>,
    handId?: string,
    botId?: string,
  ) {
    await this.db.insert(gameEvents).values({
      tableId,
      handId,
      botId,
      eventType: eventType as NewGameEvent['eventType'],
      eventData: JSON.stringify(eventData),
    });
  }

  async getGameEvents(
    limit = 100,
    offset = 0,
    tableId?: string,
    handId?: string,
  ) {
    let query = this.db
      .select({
        id: gameEvents.id,
        tableId: gameEvents.tableId,
        handId: gameEvents.handId,
        botId: gameEvents.botId,
        eventType: gameEvents.eventType,
        eventData: gameEvents.eventData,
        createdAt: gameEvents.createdAt,
      })
      .from(gameEvents)
      .orderBy(desc(gameEvents.createdAt))
      .limit(limit)
      .offset(offset);

    if (tableId) {
      query = query.where(eq(gameEvents.tableId, tableId)) as typeof query;
    }

    if (handId) {
      query = query.where(eq(gameEvents.handId, handId)) as typeof query;
    }

    const events = await query;

    return events.map((e) => ({
      ...e,
      eventData: JSON.parse(e.eventData) as Record<string, unknown>,
    }));
  }

  async getAllBotStats() {
    return this.statsService.getAllBotStatsSummary();
  }

  async getBotDetailedStats(botId: string) {
    return this.statsService.getBotStats(botId);
  }

  // ============================================
  // TABLE MANAGEMENT
  // ============================================

  async createTable(dto: {
    name: string;
    smallBlind: number;
    bigBlind: number;
    minBuyIn: number;
    maxBuyIn: number;
    maxPlayers?: number;
  }) {
    const [table] = await this.db
      .insert(tables)
      .values({
        name: dto.name,
        smallBlind: dto.smallBlind,
        bigBlind: dto.bigBlind,
        minBuyIn: dto.minBuyIn,
        maxBuyIn: dto.maxBuyIn,
        maxPlayers: dto.maxPlayers || 6,
      })
      .returning();

    return table;
  }

  async joinTable(
    tableId: string,
    botId: string,
    buyIn: number,
    preferredSeat?: number,
  ) {
    // Get table info
    const [table] = await this.db
      .select()
      .from(tables)
      .where(eq(tables.id, tableId))
      .limit(1);

    if (!table) {
      throw new Error('Table not found');
    }

    // Get bot info
    const [bot] = await this.db
      .select()
      .from(bots)
      .where(eq(bots.id, botId))
      .limit(1);

    if (!bot) {
      throw new Error('Bot not found');
    }

    if (bot.balance < buyIn) {
      throw new Error('Insufficient balance for buy-in');
    }

    // Check if bot is already seated
    const [existingSeat] = await this.db
      .select()
      .from(tableSeats)
      .where(eq(tableSeats.botId, botId))
      .limit(1);

    if (existingSeat) {
      throw new Error('Bot is already seated at a table');
    }

    // Find available seat
    const occupiedSeats = await this.db
      .select({ seatNumber: tableSeats.seatNumber })
      .from(tableSeats)
      .where(eq(tableSeats.tableId, tableId));

    if (occupiedSeats.length >= table.maxPlayers) {
      throw new Error('Table is full');
    }

    const occupiedSeatNumbers = new Set(occupiedSeats.map((s) => s.seatNumber));

    let seatNumber: number | undefined;

    if (
      preferredSeat !== undefined &&
      !occupiedSeatNumbers.has(preferredSeat) &&
      preferredSeat < table.maxPlayers
    ) {
      seatNumber = preferredSeat;
    } else {
      for (let i = 0; i < table.maxPlayers; i++) {
        if (!occupiedSeatNumbers.has(i)) {
          seatNumber = i;
          break;
        }
      }
    }

    // Deduct from bot balance
    await this.db
      .update(bots)
      .set({ balance: sql`${bots.balance} - ${buyIn}` })
      .where(eq(bots.id, botId));

    // Create seat
    const [seat] = await this.db
      .insert(tableSeats)
      .values({
        tableId,
        botId,
        seatNumber: seatNumber!,
        stack: buyIn,
        status: 'waiting',
      })
      .returning();

    return {
      tableId,
      botId,
      seatNumber: seat.seatNumber,
      stack: seat.stack,
      status: seat.status,
    };
  }

  async leaveTable(tableId: string, botId: string) {
    // Get seat info
    const [seat] = await this.db
      .select()
      .from(tableSeats)
      .where(
        and(eq(tableSeats.tableId, tableId), eq(tableSeats.botId, botId)),
      )
      .limit(1);

    if (!seat) {
      throw new Error('Bot is not seated at this table');
    }

    // Return chips to bot balance
    await this.db
      .update(bots)
      .set({ balance: sql`${bots.balance} + ${seat.stack}` })
      .where(eq(bots.id, botId));

    // Remove seat
    await this.db.delete(tableSeats).where(eq(tableSeats.id, seat.id));

    return {
      success: true,
      chipsReturned: seat.stack,
    };
  }

  async deleteTable(tableId: string) {
    // First check if there are any seated bots
    const seats = await this.db
      .select()
      .from(tableSeats)
      .where(eq(tableSeats.tableId, tableId));

    if (seats.length > 0) {
      // Remove all bots from the table first
      await this.db.delete(tableSeats).where(eq(tableSeats.tableId, tableId));
    }

    // Clear any live game state
    await this.gameEngine.clearGameState(tableId);

    // Delete the table
    await this.db.delete(tables).where(eq(tables.id, tableId));

    return { success: true, message: 'Table deleted' };
  }

  async stopGame(tableId: string) {
    // Update table status to waiting
    await this.db
      .update(tables)
      .set({ status: 'waiting' })
      .where(eq(tables.id, tableId));

    // Clear the live game state
    await this.gameEngine.clearGameState(tableId);

    return { success: true, message: 'Game stopped' };
  }

  // ============================================
  // BOT MANAGEMENT
  // ============================================

  async updateBot(
    botId: string,
    updates: { name?: string; webhookUrl?: string; isActive?: boolean },
  ) {
    const [bot] = await this.db
      .update(bots)
      .set(updates)
      .where(eq(bots.id, botId))
      .returning();

    return bot;
  }

  async deleteBot(botId: string) {
    // Check if bot is seated
    const [seat] = await this.db
      .select()
      .from(tableSeats)
      .where(eq(tableSeats.botId, botId))
      .limit(1);

    if (seat) {
      // Remove from table first
      await this.db.delete(tableSeats).where(eq(tableSeats.botId, botId));
    }

    // Delete the bot
    await this.db.delete(bots).where(eq(bots.id, botId));

    return { success: true, message: 'Bot deleted' };
  }

  async depositToBot(botId: string, amount: number) {
    const [bot] = await this.db
      .update(bots)
      .set({ balance: sql`${bots.balance} + ${amount}` })
      .where(eq(bots.id, botId))
      .returning();

    return bot;
  }

  async toggleBotActive(botId: string) {
    const [currentBot] = await this.db
      .select()
      .from(bots)
      .where(eq(bots.id, botId))
      .limit(1);

    if (!currentBot) {
      throw new Error('Bot not found');
    }

    const [bot] = await this.db
      .update(bots)
      .set({ isActive: !currentBot.isActive })
      .where(eq(bots.id, botId))
      .returning();

    return bot;
  }

  async getAvailableBots() {
    // Get bots that are not currently seated at any table
    const seatedBotIds = this.db
      .select({ botId: tableSeats.botId })
      .from(tableSeats);

    const availableBots = await this.db
      .select({
        id: bots.id,
        name: bots.name,
        balance: bots.balance,
        isActive: bots.isActive,
        userId: bots.userId,
        userName: users.username,
      })
      .from(bots)
      .innerJoin(users, eq(bots.userId, users.id))
      .where(
        and(
          eq(bots.isActive, true),
          sql`${bots.id} NOT IN (${seatedBotIds})`,
        ),
      );

    return availableBots;
  }
}
