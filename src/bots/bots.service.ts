import {
  Injectable,
  Inject,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { eq, and, desc, sql } from 'drizzle-orm';
import { randomBytes } from 'crypto';
import { DRIZZLE } from '../database/database.module.js';
import {
  bots,
  Bot,
  tableSeats,
  handPlayers,
  hands,
  botStats,
} from '../database/schema.js';
import { CreateBotDto, UpdateBotDto, DepositDto } from './dto/index.js';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../database/schema.js';

@Injectable()
export class BotsService {
  constructor(@Inject(DRIZZLE) private db: PostgresJsDatabase<typeof schema>) {}

  async create(userId: string, createBotDto: CreateBotDto): Promise<Bot> {
    const webhookSecret = randomBytes(32).toString('hex');

    const [bot] = await this.db
      .insert(bots)
      .values({
        userId,
        name: createBotDto.name,
        webhookUrl: createBotDto.webhookUrl,
        webhookSecret,
      })
      .returning();

    return bot;
  }

  async findAllByUser(userId: string): Promise<Bot[]> {
    return this.db.select().from(bots).where(eq(bots.userId, userId));
  }

  async findById(botId: string): Promise<Bot | null> {
    const [bot] = await this.db
      .select()
      .from(bots)
      .where(eq(bots.id, botId))
      .limit(1);

    return bot || null;
  }

  async findByIdWithOwnerCheck(botId: string, userId: string): Promise<Bot> {
    const bot = await this.findById(botId);
    if (!bot) {
      throw new NotFoundException('Bot not found');
    }
    if (bot.userId !== userId) {
      throw new ForbiddenException('Not authorized to access this bot');
    }
    return bot;
  }

  async update(
    botId: string,
    userId: string,
    updateBotDto: UpdateBotDto,
  ): Promise<Bot> {
    await this.findByIdWithOwnerCheck(botId, userId);

    const [bot] = await this.db
      .update(bots)
      .set(updateBotDto)
      .where(eq(bots.id, botId))
      .returning();

    return bot;
  }

  async delete(botId: string, userId: string): Promise<void> {
    await this.findByIdWithOwnerCheck(botId, userId);

    const seatedBot = await this.db
      .select()
      .from(tableSeats)
      .where(eq(tableSeats.botId, botId))
      .limit(1);

    if (seatedBot.length > 0) {
      throw new BadRequestException('Bot is currently seated at a table');
    }

    await this.db.delete(bots).where(eq(bots.id, botId));
  }

  async deposit(
    botId: string,
    userId: string,
    depositDto: DepositDto,
  ): Promise<Bot> {
    await this.findByIdWithOwnerCheck(botId, userId);

    const [bot] = await this.db
      .update(bots)
      .set({
        balance: sql`${bots.balance} + ${depositDto.amount}`,
      })
      .where(eq(bots.id, botId))
      .returning();

    return bot;
  }

  async getStats(botId: string, userId: string) {
    await this.findByIdWithOwnerCheck(botId, userId);

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const [stats] = await this.db
      .select()
      .from(botStats)
      .where(
        and(eq(botStats.botId, botId), sql`${botStats.opponentBotId} IS NULL`),
      )
      .limit(1);

    if (!stats || stats.handsPlayed < 20) {
      return {
        botId,
        handsPlayed: stats?.handsPlayed || 0,
        handsWon: stats?.handsWon || 0,
        totalWinnings: stats?.totalWinnings || 0,
        message: 'Insufficient data for detailed statistics (minimum 20 hands)',
      };
    }

    const vpip = stats.vpipHands / stats.handsPlayed;
    const pfr = stats.pfrHands / stats.handsPlayed;
    const aggressionFactor =
      stats.totalCalls > 0
        ? (stats.totalBets + stats.totalRaises) / stats.totalCalls
        : 0;
    const threeBetPct =
      stats.threeBetOpportunities > 0
        ? stats.threeBetCount / stats.threeBetOpportunities
        : 0;
    const cbetPct =
      stats.cbetOpportunities > 0
        ? stats.cbetCount / stats.cbetOpportunities
        : 0;
    const wtsd =
      stats.sawFlopCount > 0 ? stats.wtsdCount / stats.sawFlopCount : 0;
    const wsd =
      stats.showdownCount > 0 ? stats.wsdCount / stats.showdownCount : 0;
    const bbPer100 =
      stats.handsPlayed > 0
        ? (stats.bigBlindsWon / stats.handsPlayed) * 100
        : 0;

    return {
      botId,
      handsPlayed: stats.handsPlayed,
      handsWon: stats.handsWon,
      totalWinnings: stats.totalWinnings,
      vpip: Math.round(vpip * 100) / 100,
      pfr: Math.round(pfr * 100) / 100,
      aggressionFactor: Math.round(aggressionFactor * 100) / 100,
      threeBetPct: Math.round(threeBetPct * 100) / 100,
      cbetPct: Math.round(cbetPct * 100) / 100,
      wtsd: Math.round(wtsd * 100) / 100,
      wsd: Math.round(wsd * 100) / 100,
      bbPer100: Math.round(bbPer100 * 100) / 100,
    };
  }

  async getOpponentStats(botId: string, opponentId: string, userId: string) {
    await this.findByIdWithOwnerCheck(botId, userId);

    const [stats] = await this.db
      .select()
      .from(botStats)
      .where(
        and(eq(botStats.botId, opponentId), eq(botStats.opponentBotId, botId)),
      )
      .limit(1);

    const opponent = await this.findById(opponentId);

    if (!stats || stats.handsPlayed < 20) {
      return {
        opponentId,
        opponentName: opponent?.name,
        handsPlayed: stats?.handsPlayed || 0,
        message: 'Insufficient data for detailed statistics (minimum 20 hands)',
      };
    }

    const vpip = stats.vpipHands / stats.handsPlayed;
    const pfr = stats.pfrHands / stats.handsPlayed;
    const aggressionFactor =
      stats.totalCalls > 0
        ? (stats.totalBets + stats.totalRaises) / stats.totalCalls
        : 0;
    const threeBetPct =
      stats.threeBetOpportunities > 0
        ? stats.threeBetCount / stats.threeBetOpportunities
        : 0;
    const foldToThreeBet =
      stats.foldToThreeBetOpportunities > 0
        ? stats.foldToThreeBetCount / stats.foldToThreeBetOpportunities
        : 0;
    const cbetPct =
      stats.cbetOpportunities > 0
        ? stats.cbetCount / stats.cbetOpportunities
        : 0;
    const foldToCbet =
      stats.foldToCbetOpportunities > 0
        ? stats.foldToCbetCount / stats.foldToCbetOpportunities
        : 0;
    const wtsd =
      stats.sawFlopCount > 0 ? stats.wtsdCount / stats.sawFlopCount : 0;
    const wsd =
      stats.showdownCount > 0 ? stats.wsdCount / stats.showdownCount : 0;

    return {
      opponentId,
      opponentName: opponent?.name,
      handsPlayed: stats.handsPlayed,
      vpip: Math.round(vpip * 100) / 100,
      pfr: Math.round(pfr * 100) / 100,
      aggressionFactor: Math.round(aggressionFactor * 100) / 100,
      threeBetPct: Math.round(threeBetPct * 100) / 100,
      foldToThreeBet: Math.round(foldToThreeBet * 100) / 100,
      cbetPct: Math.round(cbetPct * 100) / 100,
      foldToCbet: Math.round(foldToCbet * 100) / 100,
      wtsd: Math.round(wtsd * 100) / 100,
      wsd: Math.round(wsd * 100) / 100,
      lastPlayed: stats.updatedAt,
    };
  }

  async getHandHistory(botId: string, userId: string, limit = 50, offset = 0) {
    await this.findByIdWithOwnerCheck(botId, userId);

    const query = this.db
      .select({
        handId: hands.id,
        tableId: hands.tableId,
        handNumber: hands.handNumber,
        holeCards: handPlayers.holeCards,
        board: hands.board,
        startingStack: handPlayers.startingStack,
        finalStack: handPlayers.finalStack,
        totalInvested: handPlayers.totalInvested,
        winnings: handPlayers.winnings,
        finalStatus: handPlayers.finalStatus,
        showedCards: handPlayers.showedCards,
        playedAt: hands.startedAt,
      })
      .from(handPlayers)
      .innerJoin(hands, eq(handPlayers.handId, hands.id))
      .where(eq(handPlayers.botId, botId))
      .orderBy(desc(hands.startedAt))
      .limit(limit)
      .offset(offset);

    const handsList = await query;

    const totalResult = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(handPlayers)
      .where(eq(handPlayers.botId, botId));

    const formattedHands = handsList.map((h) => ({
      handId: h.handId,
      tableId: h.tableId,
      handNumber: h.handNumber,
      holeCards: h.holeCards,
      board: h.board,
      result: h.finalStatus,
      profit: (h.winnings || 0) - (h.totalInvested || 0),
      showdown: h.showedCards,
      playedAt: h.playedAt,
    }));

    return {
      hands: formattedHands,
      total: Number(totalResult[0]?.count || 0),
      limit,
      offset,
    };
  }

  toResponseDto(bot: Bot, includeSecret = false) {
    const response: Record<string, unknown> = {
      id: bot.id,
      name: bot.name,
      webhookUrl: bot.webhookUrl,
      balance: bot.balance,
      isActive: bot.isActive,
      createdAt: bot.createdAt,
    };

    if (includeSecret) {
      response.webhookSecret = bot.webhookSecret;
    }

    return response;
  }
}

