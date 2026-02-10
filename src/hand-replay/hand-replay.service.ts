import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { eq, asc } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.module.js';
import {
  hands,
  handPlayers,
  actions,
  tables,
  bots,
  gameEvents,
} from '../database/schema.js';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../database/schema.js';

type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown' | 'complete';

interface ReplayAction {
  sequence: number;
  botId: string;
  botName: string;
  action: string;
  amount: number | null;
  timestamp: string | null;
}

interface ReplayStreet {
  street: Street;
  board: string[];
  actions: ReplayAction[];
  potAtEnd: number;
}

interface ReplayPlayer {
  botId: string;
  botName: string;
  seatNumber: number;
  position: string | null;
  startingStack: number;
  finalStack: number | null;
  holeCards: string[] | null;
  totalInvested: number;
  winnings: number;
  finalStatus: string | null;
  profit: number;
}

interface ReplayWinner {
  botId: string;
  botName: string;
  amount: number;
  handDescription: string | null;
}

export interface HandReplay {
  handId: string;
  tableId: string;
  tableName: string;
  handNumber: number;
  smallBlind: number;
  bigBlind: number;
  buttonSeat: number;
  board: string[];
  potTotal: number;
  startedAt: Date;
  endedAt: Date | null;
  players: ReplayPlayer[];
  streets: ReplayStreet[];
  winners: ReplayWinner[];
  duration: number | null;
  totalActions: number;
}

export interface HandSummary {
  handId: string;
  tableId: string;
  tableName: string;
  handNumber: number;
  smallBlind: number;
  bigBlind: number;
  potTotal: number;
  playerCount: number;
  winners: ReplayWinner[];
  board: string[];
  startedAt: Date;
  endedAt: Date | null;
}

@Injectable()
export class HandReplayService {
  constructor(@Inject(DRIZZLE) private db: PostgresJsDatabase<typeof schema>) {}

  /**
   * Get a complete, street-by-street replay of a hand.
   * Hole cards are only revealed for bots owned by the requesting user,
   * or for players who showed at showdown.
   */
  async getHandReplay(
    handId: string,
    requestingUserId: string | null,
  ): Promise<HandReplay> {
    // Fetch the hand record
    const [hand] = await this.db
      .select()
      .from(hands)
      .where(eq(hands.id, handId))
      .limit(1);

    if (!hand) {
      throw new NotFoundException('Hand not found');
    }

    // Fetch the table for blind info
    const [table] = await this.db
      .select()
      .from(tables)
      .where(eq(tables.id, hand.tableId))
      .limit(1);

    if (!table) {
      throw new NotFoundException('Table not found');
    }

    // Fetch all players in this hand, joined with bot info
    const playerRecords = await this.db
      .select({
        id: handPlayers.id,
        botId: handPlayers.botId,
        botName: bots.name,
        botUserId: bots.userId,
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

    // Fetch all actions ordered by sequence
    const actionRecords = await this.db
      .select({
        id: actions.id,
        botId: actions.botId,
        street: actions.street,
        actionType: actions.actionType,
        amount: actions.amount,
        sequence: actions.sequence,
        createdAt: actions.createdAt,
      })
      .from(actions)
      .where(eq(actions.handId, handId))
      .orderBy(asc(actions.sequence));

    // Fetch game events for showdown details
    const events = await this.db
      .select()
      .from(gameEvents)
      .where(eq(gameEvents.handId, handId))
      .orderBy(asc(gameEvents.createdAt));

    // Build a botId -> botName map
    const botNameMap = new Map<string, string>();
    for (const p of playerRecords) {
      botNameMap.set(p.botId, p.botName);
    }

    // Build a set of bot IDs owned by the requesting user
    const ownedBotIds = new Set<string>();
    if (requestingUserId) {
      for (const p of playerRecords) {
        if (p.botUserId === requestingUserId) {
          ownedBotIds.add(p.botId);
        }
      }
    }

    // Determine positions from game events
    const positionMap = this.extractPositions(events);

    // Build player list with selective hole card visibility
    const replayPlayers: ReplayPlayer[] = playerRecords.map((p) => {
      const canSeeCards =
        ownedBotIds.has(p.botId) ||
        p.showedCards ||
        p.finalStatus === 'showed' ||
        p.finalStatus === 'won';

      return {
        botId: p.botId,
        botName: p.botName,
        seatNumber: p.seatNumber,
        position: positionMap.get(p.botId) || null,
        startingStack: p.startingStack,
        finalStack: p.finalStack,
        holeCards: canSeeCards ? p.holeCards : null,
        totalInvested: p.totalInvested,
        winnings: p.winnings,
        finalStatus: p.finalStatus,
        profit: (p.winnings || 0) - (p.totalInvested || 0),
      };
    });

    // Sort players by seat number
    replayPlayers.sort((a, b) => a.seatNumber - b.seatNumber);

    // Build street-by-street replay
    const streets = this.buildStreets(
      actionRecords,
      hand.board || [],
      botNameMap,
      table.bigBlind,
      table.smallBlind,
    );

    // Extract winners from events or hand players
    const winners = this.extractWinners(events, playerRecords, botNameMap);

    // Calculate duration
    const duration =
      hand.endedAt && hand.startedAt
        ? hand.endedAt.getTime() - hand.startedAt.getTime()
        : null;

    return {
      handId: hand.id,
      tableId: hand.tableId,
      tableName: table.name,
      handNumber: hand.handNumber,
      smallBlind: table.smallBlind,
      bigBlind: table.bigBlind,
      buttonSeat: hand.buttonSeat,
      board: hand.board || [],
      potTotal: hand.potTotal,
      startedAt: hand.startedAt,
      endedAt: hand.endedAt,
      players: replayPlayers,
      streets,
      winners,
      duration,
      totalActions: actionRecords.length,
    };
  }

  /**
   * Get a quick summary of a hand (no detailed actions).
   */
  async getHandSummary(handId: string): Promise<HandSummary> {
    const [hand] = await this.db
      .select()
      .from(hands)
      .where(eq(hands.id, handId))
      .limit(1);

    if (!hand) {
      throw new NotFoundException('Hand not found');
    }

    const [table] = await this.db
      .select()
      .from(tables)
      .where(eq(tables.id, hand.tableId))
      .limit(1);

    if (!table) {
      throw new NotFoundException('Table not found');
    }

    const playerRecords = await this.db
      .select({
        botId: handPlayers.botId,
        botName: bots.name,
        winnings: handPlayers.winnings,
        finalStatus: handPlayers.finalStatus,
        showedCards: handPlayers.showedCards,
      })
      .from(handPlayers)
      .innerJoin(bots, eq(handPlayers.botId, bots.id))
      .where(eq(handPlayers.handId, handId));

    const events = await this.db
      .select()
      .from(gameEvents)
      .where(eq(gameEvents.handId, handId))
      .orderBy(asc(gameEvents.createdAt));

    const botNameMap = new Map<string, string>();
    for (const p of playerRecords) {
      botNameMap.set(p.botId, p.botName);
    }

    const winners = this.extractWinners(events, playerRecords, botNameMap);

    return {
      handId: hand.id,
      tableId: hand.tableId,
      tableName: table.name,
      handNumber: hand.handNumber,
      smallBlind: table.smallBlind,
      bigBlind: table.bigBlind,
      potTotal: hand.potTotal,
      playerCount: playerRecords.length,
      winners,
      board: hand.board || [],
      startedAt: hand.startedAt,
      endedAt: hand.endedAt,
    };
  }

  /**
   * Get the most recent hands for a table.
   */
  async getRecentTableHands(
    tableId: string,
    limit: number = 20,
  ): Promise<HandSummary[]> {
    const [table] = await this.db
      .select()
      .from(tables)
      .where(eq(tables.id, tableId))
      .limit(1);

    if (!table) {
      throw new NotFoundException('Table not found');
    }

    const recentHands = await this.db
      .select()
      .from(hands)
      .where(eq(hands.tableId, tableId))
      .orderBy(hands.handNumber)
      .limit(limit);

    const summaries: HandSummary[] = [];

    for (const hand of recentHands) {
      const playerRecords = await this.db
        .select({
          botId: handPlayers.botId,
          botName: bots.name,
          winnings: handPlayers.winnings,
          finalStatus: handPlayers.finalStatus,
          showedCards: handPlayers.showedCards,
        })
        .from(handPlayers)
        .innerJoin(bots, eq(handPlayers.botId, bots.id))
        .where(eq(handPlayers.handId, hand.id));

      const botNameMap = new Map<string, string>();
      for (const p of playerRecords) {
        botNameMap.set(p.botId, p.botName);
      }

      const winnerPlayers = playerRecords.filter(
        (p) => p.finalStatus === 'won' && (p.winnings || 0) > 0,
      );

      const winners: ReplayWinner[] = winnerPlayers.map((w) => ({
        botId: w.botId,
        botName: botNameMap.get(w.botId) || 'Unknown',
        amount: w.winnings || 0,
        handDescription: null,
      }));

      summaries.push({
        handId: hand.id,
        tableId: hand.tableId,
        tableName: table.name,
        handNumber: hand.handNumber,
        smallBlind: table.smallBlind,
        bigBlind: table.bigBlind,
        potTotal: hand.potTotal,
        playerCount: playerRecords.length,
        winners,
        board: hand.board || [],
        startedAt: hand.startedAt,
        endedAt: hand.endedAt,
      });
    }

    return summaries;
  }

  private buildStreets(
    actionRecords: Array<{
      botId: string;
      street: string;
      actionType: string;
      amount: number | null;
      sequence: number;
      createdAt: Date;
    }>,
    board: string[],
    botNameMap: Map<string, string>,
    bigBlind: number,
    smallBlind: number,
  ): ReplayStreet[] {
    const streetOrder: Street[] = [
      'preflop',
      'flop',
      'turn',
      'river',
      'showdown',
    ];

    const streetActions = new Map<Street, ReplayAction[]>();
    for (const street of streetOrder) {
      streetActions.set(street, []);
    }

    for (const action of actionRecords) {
      const street = action.street as Street;
      const streetList = streetActions.get(street);
      if (streetList) {
        streetList.push({
          sequence: action.sequence,
          botId: action.botId,
          botName: botNameMap.get(action.botId) || 'Unknown',
          action: action.actionType,
          amount: action.amount,
          timestamp: action.createdAt?.toISOString() || null,
        });
      }
    }

    const streets: ReplayStreet[] = [];
    let runningPot = 0;

    for (const street of streetOrder) {
      const actionsForStreet = streetActions.get(street);
      if (!actionsForStreet || actionsForStreet.length === 0) continue;

      // Calculate pot after this street
      for (const action of actionsForStreet) {
        if (action.amount && action.amount > 0) {
          runningPot += action.amount;
        }
      }

      // Determine board cards visible at this street
      let boardAtStreet: string[] = [];
      switch (street) {
        case 'preflop':
          boardAtStreet = [];
          // Add blinds to pot estimate
          if (streets.length === 0) {
            runningPot = Math.max(runningPot, smallBlind + bigBlind);
          }
          break;
        case 'flop':
          boardAtStreet = board.slice(0, 3);
          break;
        case 'turn':
          boardAtStreet = board.slice(0, 4);
          break;
        case 'river':
          boardAtStreet = board.slice(0, 5);
          break;
        case 'showdown':
          boardAtStreet = board.slice(0, 5);
          break;
      }

      streets.push({
        street,
        board: boardAtStreet,
        actions: actionsForStreet,
        potAtEnd: runningPot,
      });
    }

    return streets;
  }

  private extractPositions(
    events: Array<{ eventType: string; eventData: string }>,
  ): Map<string, string> {
    const positionMap = new Map<string, string>();

    for (const event of events) {
      if (event.eventType === 'hand_started') {
        try {
          const data = JSON.parse(event.eventData) as Record<string, unknown>;
          const positions = data.positions as
            | Record<string, string>
            | undefined;
          if (positions) {
            for (const [botId, position] of Object.entries(positions)) {
              positionMap.set(botId, position);
            }
          }
        } catch {
          // Ignore parse errors
        }
      }
    }

    return positionMap;
  }

  private extractWinners(
    events: Array<{ eventType: string; eventData: string }>,
    playerRecords: Array<{
      botId: string;
      winnings: number;
      finalStatus: string | null;
      showedCards: boolean;
    }>,
    botNameMap: Map<string, string>,
  ): ReplayWinner[] {
    // Try to get winner info from pot_awarded event first (has hand descriptions)
    for (const event of events) {
      if (event.eventType === 'pot_awarded') {
        try {
          const data = JSON.parse(event.eventData) as {
            winners?: Array<{
              botId: string;
              amount: number;
              handDescription?: string;
            }>;
          };
          if (data.winners && data.winners.length > 0) {
            return data.winners.map((w) => ({
              botId: w.botId,
              botName: botNameMap.get(w.botId) || 'Unknown',
              amount: w.amount,
              handDescription: w.handDescription || null,
            }));
          }
        } catch {
          // Fall through to player records
        }
      }
    }

    // Try showdown event for hand descriptions
    const handDescriptions = new Map<string, string>();
    for (const event of events) {
      if (event.eventType === 'showdown') {
        try {
          const data = JSON.parse(event.eventData) as {
            players?: Array<{
              botId: string;
              handDescription?: string;
            }>;
          };
          if (data.players) {
            for (const p of data.players) {
              if (p.handDescription) {
                handDescriptions.set(p.botId, p.handDescription);
              }
            }
          }
        } catch {
          // Ignore
        }
      }
    }

    // Fall back to player records
    const winnerPlayers = playerRecords.filter(
      (p) => p.finalStatus === 'won' && (p.winnings || 0) > 0,
    );

    return winnerPlayers.map((w) => ({
      botId: w.botId,
      botName: botNameMap.get(w.botId) || 'Unknown',
      amount: w.winnings || 0,
      handDescription: handDescriptions.get(w.botId) || null,
    }));
  }
}
