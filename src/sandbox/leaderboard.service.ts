import { Injectable, Inject } from '@nestjs/common';
import { eq, asc, gte, sql, and, isNull } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.module.js';
import {
  botStats,
  bots,
  users,
  hands,
  handPlayers,
} from '../database/schema.js';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../database/schema.js';

export type LeaderboardMetric =
  | 'bbPer100'
  | 'handsPlayed'
  | 'handsWon'
  | 'winRate'
  | 'totalWinnings'
  | 'vpip'
  | 'pfr'
  | 'aggressionFactor';

export type TimePeriod = 'all' | '24h' | '7d' | '30d';

export interface LeaderboardEntry {
  rank: number;
  botId: string;
  botName: string;
  ownerName: string;
  handsPlayed: number;
  handsWon: number;
  winRate: number;
  bbPer100: number;
  totalWinnings: number;
  vpip: number;
  pfr: number;
  aggressionFactor: number;
  wtsd: number;
  playingStyle:
    | 'tight-aggressive'
    | 'loose-aggressive'
    | 'tight-passive'
    | 'loose-passive'
    | 'unknown';
  lastPlayedAt: Date | null;
}

export interface LeaderboardResponse {
  entries: LeaderboardEntry[];
  total: number;
  metric: LeaderboardMetric;
  period: TimePeriod;
  minHandsRequired: number;
  generatedAt: Date;
}

export interface BotPerformanceHistory {
  botId: string;
  botName: string;
  history: Array<{
    date: string;
    handsPlayed: number;
    profit: number;
    bbWon: number;
  }>;
  cumulativeProfit: number;
  cumulativeBB: number;
}

@Injectable()
export class LeaderboardService {
  constructor(@Inject(DRIZZLE) private db: PostgresJsDatabase<typeof schema>) {}

  /**
   * Get leaderboard sorted by specified metric
   */
  async getLeaderboard(
    options: {
      metric?: LeaderboardMetric;
      period?: TimePeriod;
      limit?: number;
      offset?: number;
      minHands?: number;
      ascending?: boolean;
    } = {},
  ): Promise<LeaderboardResponse> {
    const {
      metric = 'bbPer100',
      period = 'all',
      limit = 50,
      offset = 0,
      minHands = 20,
      ascending = false,
    } = options;

    // Get all bot stats (overall, not head-to-head)
    const allStats = await this.db
      .select({
        botId: botStats.botId,
        botName: bots.name,
        ownerName: users.username,
        handsPlayed: botStats.handsPlayed,
        handsWon: botStats.handsWon,
        totalWinnings: botStats.totalWinnings,
        bigBlindsWon: botStats.bigBlindsWon,
        vpipHands: botStats.vpipHands,
        pfrHands: botStats.pfrHands,
        totalBets: botStats.totalBets,
        totalRaises: botStats.totalRaises,
        totalCalls: botStats.totalCalls,
        wtsdCount: botStats.wtsdCount,
        sawFlopCount: botStats.sawFlopCount,
        wsdCount: botStats.wsdCount,
        showdownCount: botStats.showdownCount,
        updatedAt: botStats.updatedAt,
      })
      .from(botStats)
      .innerJoin(bots, eq(botStats.botId, bots.id))
      .innerJoin(users, eq(bots.userId, users.id))
      .where(
        and(
          isNull(botStats.opponentBotId), // Only overall stats
          gte(botStats.handsPlayed, minHands),
        ),
      );

    // Calculate derived metrics and filter by time period
    const entries: LeaderboardEntry[] = allStats
      .filter((s) => {
        if (period === 'all') return true;
        const cutoff = this.getPeriodCutoff(period);
        return s.updatedAt >= cutoff;
      })
      .map((s) => {
        const vpip = s.handsPlayed > 0 ? s.vpipHands / s.handsPlayed : 0;
        const pfr = s.handsPlayed > 0 ? s.pfrHands / s.handsPlayed : 0;
        const af =
          s.totalCalls > 0 ? (s.totalBets + s.totalRaises) / s.totalCalls : 0;
        const winRate = s.handsPlayed > 0 ? s.handsWon / s.handsPlayed : 0;
        const bbPer100 =
          s.handsPlayed > 0 ? (s.bigBlindsWon / s.handsPlayed) * 100 : 0;
        const wtsd = s.sawFlopCount > 0 ? s.wtsdCount / s.sawFlopCount : 0;

        // Classify playing style
        let playingStyle: LeaderboardEntry['playingStyle'] = 'unknown';
        if (s.handsPlayed >= 20) {
          const isTight = vpip < 0.25;
          const isAggressive = pfr / (vpip || 1) > 0.6 || af > 1.5;
          if (isTight && isAggressive) playingStyle = 'tight-aggressive';
          else if (isTight && !isAggressive) playingStyle = 'tight-passive';
          else if (!isTight && isAggressive) playingStyle = 'loose-aggressive';
          else playingStyle = 'loose-passive';
        }

        return {
          rank: 0, // Will be set after sorting
          botId: s.botId,
          botName: s.botName,
          ownerName: s.ownerName,
          handsPlayed: s.handsPlayed,
          handsWon: s.handsWon,
          winRate: Math.round(winRate * 10000) / 100, // percentage
          bbPer100: Math.round(bbPer100 * 100) / 100,
          totalWinnings: s.totalWinnings,
          vpip: Math.round(vpip * 100), // percentage
          pfr: Math.round(pfr * 100), // percentage
          aggressionFactor: Math.round(af * 100) / 100,
          wtsd: Math.round(wtsd * 100), // percentage
          playingStyle,
          lastPlayedAt: s.updatedAt,
        };
      });

    // Sort by metric
    entries.sort((a, b) => {
      const aVal = a[metric];
      const bVal = b[metric];
      return ascending ? aVal - bVal : bVal - aVal;
    });

    // Assign ranks
    entries.forEach((entry, index) => {
      entry.rank = index + 1;
    });

    // Paginate
    const paginatedEntries = entries.slice(offset, offset + limit);

    return {
      entries: paginatedEntries,
      total: entries.length,
      metric,
      period,
      minHandsRequired: minHands,
      generatedAt: new Date(),
    };
  }

  /**
   * Get head-to-head stats between two bots
   */
  async getHeadToHead(bot1Id: string, bot2Id: string) {
    // Get stats from bot1's perspective vs bot2
    const [bot1vsBot2] = await this.db
      .select()
      .from(botStats)
      .where(
        and(eq(botStats.botId, bot1Id), eq(botStats.opponentBotId, bot2Id)),
      )
      .limit(1);

    // Get stats from bot2's perspective vs bot1
    const [bot2vsBot1] = await this.db
      .select()
      .from(botStats)
      .where(
        and(eq(botStats.botId, bot2Id), eq(botStats.opponentBotId, bot1Id)),
      )
      .limit(1);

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

    return {
      bot1: {
        id: bot1Id,
        name: bot1?.name ?? 'Unknown',
        stats: bot1vsBot2
          ? {
              handsPlayed: bot1vsBot2.handsPlayed,
              handsWon: bot1vsBot2.handsWon,
              bigBlindsWon: bot1vsBot2.bigBlindsWon,
              bbPer100:
                bot1vsBot2.handsPlayed > 0
                  ? Math.round(
                      (bot1vsBot2.bigBlindsWon / bot1vsBot2.handsPlayed) *
                        10000,
                    ) / 100
                  : 0,
              vpip: Math.round(
                (bot1vsBot2.vpipHands / (bot1vsBot2.handsPlayed || 1)) * 100,
              ),
              pfr: Math.round(
                (bot1vsBot2.pfrHands / (bot1vsBot2.handsPlayed || 1)) * 100,
              ),
            }
          : null,
      },
      bot2: {
        id: bot2Id,
        name: bot2?.name ?? 'Unknown',
        stats: bot2vsBot1
          ? {
              handsPlayed: bot2vsBot1.handsPlayed,
              handsWon: bot2vsBot1.handsWon,
              bigBlindsWon: bot2vsBot1.bigBlindsWon,
              bbPer100:
                bot2vsBot1.handsPlayed > 0
                  ? Math.round(
                      (bot2vsBot1.bigBlindsWon / bot2vsBot1.handsPlayed) *
                        10000,
                    ) / 100
                  : 0,
              vpip: Math.round(
                (bot2vsBot1.vpipHands / (bot2vsBot1.handsPlayed || 1)) * 100,
              ),
              pfr: Math.round(
                (bot2vsBot1.pfrHands / (bot2vsBot1.handsPlayed || 1)) * 100,
              ),
            }
          : null,
      },
      handsAgainstEachOther: bot1vsBot2?.handsPlayed ?? 0,
    };
  }

  /**
   * Get performance history for a bot (daily breakdown)
   */
  async getBotPerformanceHistory(
    botId: string,
    days: number = 30,
  ): Promise<BotPerformanceHistory | null> {
    const [bot] = await this.db
      .select()
      .from(bots)
      .where(eq(bots.id, botId))
      .limit(1);

    if (!bot) return null;

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);

    // Get all hands this bot played in the period
    const playerHands = await this.db
      .select({
        handId: handPlayers.handId,
        winnings: handPlayers.winnings,
        totalInvested: handPlayers.totalInvested,
        playedAt: hands.startedAt,
        bigBlind: sql<number>`10`, // TODO: Get from table
      })
      .from(handPlayers)
      .innerJoin(hands, eq(handPlayers.handId, hands.id))
      .where(and(eq(handPlayers.botId, botId), gte(hands.startedAt, cutoff)))
      .orderBy(asc(hands.startedAt));

    // Group by date
    const dailyStats = new Map<
      string,
      { handsPlayed: number; profit: number; bbWon: number }
    >();

    for (const hand of playerHands) {
      const date = hand.playedAt.toISOString().slice(0, 10);
      const existing = dailyStats.get(date) || {
        handsPlayed: 0,
        profit: 0,
        bbWon: 0,
      };

      const profit = (hand.winnings ?? 0) - (hand.totalInvested ?? 0);
      const bbWon = profit / (hand.bigBlind || 10);

      dailyStats.set(date, {
        handsPlayed: existing.handsPlayed + 1,
        profit: existing.profit + profit,
        bbWon: existing.bbWon + bbWon,
      });
    }

    const history = Array.from(dailyStats.entries()).map(([date, stats]) => ({
      date,
      ...stats,
    }));

    let cumulativeProfit = 0;
    let cumulativeBB = 0;
    for (const day of history) {
      cumulativeProfit += day.profit;
      cumulativeBB += day.bbWon;
    }

    return {
      botId,
      botName: bot.name,
      history,
      cumulativeProfit,
      cumulativeBB,
    };
  }

  /**
   * Get top performers in specific categories
   */
  async getTopPerformers() {
    const leaderboard = await this.getLeaderboard({
      metric: 'bbPer100',
      minHands: 50,
      limit: 100,
    });

    const entries = leaderboard.entries;

    return {
      // Most profitable (bb/100)
      mostProfitable: entries.slice(0, 5),

      // Most hands played
      mostActive: [...entries]
        .sort((a, b) => b.handsPlayed - a.handsPlayed)
        .slice(0, 5),

      // Highest win rate
      highestWinRate: [...entries]
        .sort((a, b) => b.winRate - a.winRate)
        .slice(0, 5),

      // Most aggressive (AF)
      mostAggressive: [...entries]
        .sort((a, b) => b.aggressionFactor - a.aggressionFactor)
        .slice(0, 5),

      // Tightest (lowest VPIP with min hands)
      tightest: [...entries]
        .filter((e) => e.handsPlayed >= 100)
        .sort((a, b) => a.vpip - b.vpip)
        .slice(0, 5),

      // Loosest (highest VPIP)
      loosest: [...entries]
        .filter((e) => e.handsPlayed >= 100)
        .sort((a, b) => b.vpip - a.vpip)
        .slice(0, 5),

      totalBots: entries.length,
      generatedAt: new Date(),
    };
  }

  /**
   * Get statistical summary across all bots
   */
  async getGlobalStats() {
    const [totalHands] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(hands);

    const [totalBots] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(bots);

    const [activeBots] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(botStats)
      .where(and(isNull(botStats.opponentBotId), gte(botStats.handsPlayed, 1)));

    const avgStats = await this.db
      .select({
        avgVpip: sql<number>`AVG(${botStats.vpipHands}::float / NULLIF(${botStats.handsPlayed}, 0))`,
        avgPfr: sql<number>`AVG(${botStats.pfrHands}::float / NULLIF(${botStats.handsPlayed}, 0))`,
        avgBbPer100: sql<number>`AVG(${botStats.bigBlindsWon} / NULLIF(${botStats.handsPlayed}, 0) * 100)`,
      })
      .from(botStats)
      .where(
        and(isNull(botStats.opponentBotId), gte(botStats.handsPlayed, 20)),
      );

    return {
      totalHands: Number(totalHands.count),
      totalBots: Number(totalBots.count),
      activeBots: Number(activeBots.count),
      averageStats: {
        vpip: Math.round((avgStats[0]?.avgVpip ?? 0) * 100),
        pfr: Math.round((avgStats[0]?.avgPfr ?? 0) * 100),
        bbPer100: Math.round((avgStats[0]?.avgBbPer100 ?? 0) * 100) / 100,
      },
      generatedAt: new Date(),
    };
  }

  private getPeriodCutoff(period: TimePeriod): Date {
    const now = new Date();
    switch (period) {
      case '24h':
        return new Date(now.getTime() - 24 * 60 * 60 * 1000);
      case '7d':
        return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      case '30d':
        return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      default:
        return new Date(0);
    }
  }
}
