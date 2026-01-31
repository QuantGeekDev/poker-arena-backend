import { Injectable, Inject, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { eq, desc, and, gte } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.module.js';
import {
  gameEvents,
  type NewGameEvent,
  type GameEvent,
} from '../database/schema.js';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../database/schema.js';

export type GameEventType =
  | 'table_created'
  | 'player_joined'
  | 'player_left'
  | 'hand_started'
  | 'blinds_posted'
  | 'cards_dealt'
  | 'action_taken'
  | 'street_changed'
  | 'showdown'
  | 'pot_awarded'
  | 'hand_complete'
  | 'game_paused'
  | 'game_resumed';

export interface BaseEventData {
  timestamp: string;
  correlationId?: string;
}

export interface TableCreatedEventData extends BaseEventData {
  tableName: string;
  smallBlind: number;
  bigBlind: number;
  maxPlayers: number;
}

export interface PlayerJoinedEventData extends BaseEventData {
  botId: string;
  botName: string;
  seatNumber: number;
  buyIn: number;
}

export interface PlayerLeftEventData extends BaseEventData {
  botId: string;
  seatNumber: number;
  finalStack: number;
}

export interface HandStartedEventData extends BaseEventData {
  handNumber: number;
  buttonSeat: number;
  playerIds: string[];
  blinds: { small: number; big: number };
}

export interface BlindsPostedEventData extends BaseEventData {
  smallBlind: { botId: string; amount: number };
  bigBlind: { botId: string; amount: number };
  pot: number;
}

export interface CardsDealtEventData extends BaseEventData {
  street: string;
  cards?: string[];
}

export interface ActionTakenEventData extends BaseEventData {
  botId: string;
  seatNumber: number;
  action: string;
  amount: number | null;
  street: string;
  potAfter: number;
  stackAfter: number;
}

export interface StreetChangedEventData extends BaseEventData {
  fromStreet: string;
  toStreet: string;
  board: string[];
  pot: number;
}

export interface ShowdownEventData extends BaseEventData {
  players: Array<{
    botId: string;
    seatNumber: number;
    holeCards: string[];
    handRank: string;
    handDescription: string;
  }>;
}

export interface PotAwardedEventData extends BaseEventData {
  winners: Array<{
    botId: string;
    amount: number;
    potType: 'main' | 'side';
  }>;
  totalPot: number;
}

export interface HandCompleteEventData extends BaseEventData {
  handNumber: number;
  duration: number;
  totalActions: number;
  finalBoard: string[];
  winners: string[];
}

export interface GamePausedEventData extends BaseEventData {
  reason: string;
}

export interface GameResumedEventData extends BaseEventData {
  resumedBy: string;
}

export type EventData =
  | TableCreatedEventData
  | PlayerJoinedEventData
  | PlayerLeftEventData
  | HandStartedEventData
  | BlindsPostedEventData
  | CardsDealtEventData
  | ActionTakenEventData
  | StreetChangedEventData
  | ShowdownEventData
  | PotAwardedEventData
  | HandCompleteEventData
  | GamePausedEventData
  | GameResumedEventData;

export interface EmitEventParams {
  tableId: string;
  handId?: string;
  botId?: string;
  eventType: GameEventType;
  data: EventData;
  tx?: PostgresJsDatabase<typeof schema>;
}

@Injectable()
export class GameEventService {
  private readonly logger = new Logger(GameEventService.name);

  constructor(
    @Inject(DRIZZLE) private db: PostgresJsDatabase<typeof schema>,
    private eventEmitter: EventEmitter2,
  ) {}

  async emit(params: EmitEventParams): Promise<GameEvent> {
    const { tableId, handId, botId, eventType, data, tx } = params;
    const dbInstance = tx || this.db;

    const eventData: NewGameEvent = {
      tableId,
      handId,
      botId,
      eventType,
      eventData: JSON.stringify(data),
    };

    const [savedEvent] = await dbInstance
      .insert(gameEvents)
      .values(eventData)
      .returning();

    this.eventEmitter.emit(`game.${eventType}`, {
      ...savedEvent,
      parsedData: data,
    });

    this.eventEmitter.emit('game.any', {
      ...savedEvent,
      parsedData: data,
    });

    this.logger.debug(`Event emitted: ${eventType} for table ${tableId}`);

    return savedEvent;
  }

  async emitTableCreated(
    tableId: string,
    data: Omit<TableCreatedEventData, 'timestamp'>,
  ): Promise<GameEvent> {
    return this.emit({
      tableId,
      eventType: 'table_created',
      data: { ...data, timestamp: new Date().toISOString() },
    });
  }

  async emitPlayerJoined(
    tableId: string,
    botId: string,
    data: Omit<PlayerJoinedEventData, 'timestamp'>,
  ): Promise<GameEvent> {
    return this.emit({
      tableId,
      botId,
      eventType: 'player_joined',
      data: { ...data, timestamp: new Date().toISOString() },
    });
  }

  async emitPlayerLeft(
    tableId: string,
    botId: string,
    data: Omit<PlayerLeftEventData, 'timestamp'>,
  ): Promise<GameEvent> {
    return this.emit({
      tableId,
      botId,
      eventType: 'player_left',
      data: { ...data, timestamp: new Date().toISOString() },
    });
  }

  async emitHandStarted(
    tableId: string,
    handId: string,
    data: Omit<HandStartedEventData, 'timestamp'>,
    tx?: PostgresJsDatabase<typeof schema>,
  ): Promise<GameEvent> {
    return this.emit({
      tableId,
      handId,
      eventType: 'hand_started',
      data: { ...data, timestamp: new Date().toISOString() },
      tx,
    });
  }

  async emitBlindsPosted(
    tableId: string,
    handId: string,
    data: Omit<BlindsPostedEventData, 'timestamp'>,
    tx?: PostgresJsDatabase<typeof schema>,
  ): Promise<GameEvent> {
    return this.emit({
      tableId,
      handId,
      eventType: 'blinds_posted',
      tx,
      data: { ...data, timestamp: new Date().toISOString() },
    });
  }

  async emitCardsDealt(
    tableId: string,
    handId: string,
    data: Omit<CardsDealtEventData, 'timestamp'>,
    tx?: PostgresJsDatabase<typeof schema>,
  ): Promise<GameEvent> {
    return this.emit({
      tableId,
      handId,
      eventType: 'cards_dealt',
      data: { ...data, timestamp: new Date().toISOString() },
      tx,
    });
  }

  async emitActionTaken(
    tableId: string,
    handId: string,
    botId: string,
    data: Omit<ActionTakenEventData, 'timestamp'>,
  ): Promise<GameEvent> {
    return this.emit({
      tableId,
      handId,
      botId,
      eventType: 'action_taken',
      data: { ...data, timestamp: new Date().toISOString() },
    });
  }

  async emitStreetChanged(
    tableId: string,
    handId: string,
    data: Omit<StreetChangedEventData, 'timestamp'>,
  ): Promise<GameEvent> {
    return this.emit({
      tableId,
      handId,
      eventType: 'street_changed',
      data: { ...data, timestamp: new Date().toISOString() },
    });
  }

  async emitShowdown(
    tableId: string,
    handId: string,
    data: Omit<ShowdownEventData, 'timestamp'>,
  ): Promise<GameEvent> {
    return this.emit({
      tableId,
      handId,
      eventType: 'showdown',
      data: { ...data, timestamp: new Date().toISOString() },
    });
  }

  async emitPotAwarded(
    tableId: string,
    handId: string,
    data: Omit<PotAwardedEventData, 'timestamp'>,
  ): Promise<GameEvent> {
    return this.emit({
      tableId,
      handId,
      eventType: 'pot_awarded',
      data: { ...data, timestamp: new Date().toISOString() },
    });
  }

  async emitHandComplete(
    tableId: string,
    handId: string,
    data: Omit<HandCompleteEventData, 'timestamp'>,
  ): Promise<GameEvent> {
    return this.emit({
      tableId,
      handId,
      eventType: 'hand_complete',
      data: { ...data, timestamp: new Date().toISOString() },
    });
  }

  async getEventsByTable(tableId: string, limit = 100): Promise<GameEvent[]> {
    return this.db
      .select()
      .from(gameEvents)
      .where(eq(gameEvents.tableId, tableId))
      .orderBy(desc(gameEvents.createdAt))
      .limit(limit);
  }

  async getEventsByHand(handId: string): Promise<GameEvent[]> {
    return this.db
      .select()
      .from(gameEvents)
      .where(eq(gameEvents.handId, handId))
      .orderBy(gameEvents.createdAt);
  }

  async getEventsByBot(botId: string, limit = 100): Promise<GameEvent[]> {
    return this.db
      .select()
      .from(gameEvents)
      .where(eq(gameEvents.botId, botId))
      .orderBy(desc(gameEvents.createdAt))
      .limit(limit);
  }

  async getRecentEvents(tableId: string, since: Date): Promise<GameEvent[]> {
    return this.db
      .select()
      .from(gameEvents)
      .where(
        and(eq(gameEvents.tableId, tableId), gte(gameEvents.createdAt, since)),
      )
      .orderBy(gameEvents.createdAt);
  }

  async replayHandEvents(handId: string): Promise<EventData[]> {
    const events = await this.getEventsByHand(handId);
    return events.map((e) => JSON.parse(e.eventData) as EventData);
  }
}
