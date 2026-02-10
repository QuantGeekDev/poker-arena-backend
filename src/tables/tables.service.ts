import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { eq, sql, and } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.module.js';
import {
  tables,
  Table,
  tableSeats,
  TableSeat,
  bots,
  hands,
} from '../database/schema.js';
import { CreateTableDto, JoinTableDto, LeaveTableDto } from './dto/index.js';
import { BotsService } from '../bots/bots.service.js';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../database/schema.js';

@Injectable()
export class TablesService {
  constructor(
    @Inject(DRIZZLE) private db: PostgresJsDatabase<typeof schema>,
    private botsService: BotsService,
  ) {}

  async create(createTableDto: CreateTableDto): Promise<Table> {
    if (createTableDto.bigBlind <= createTableDto.smallBlind) {
      throw new BadRequestException(
        'Big blind must be greater than small blind',
      );
    }

    if (createTableDto.maxBuyIn < createTableDto.minBuyIn) {
      throw new BadRequestException(
        'Max buy-in must be greater than or equal to min buy-in',
      );
    }

    const [table] = await this.db
      .insert(tables)
      .values(createTableDto)
      .returning();

    return table;
  }

  async findAll(): Promise<Table[]> {
    return this.db.select().from(tables);
  }

  async findById(tableId: string): Promise<Table | null> {
    const [table] = await this.db
      .select()
      .from(tables)
      .where(eq(tables.id, tableId))
      .limit(1);

    return table || null;
  }

  async findByIdOrThrow(tableId: string): Promise<Table> {
    const table = await this.findById(tableId);
    if (!table) {
      throw new NotFoundException('Table not found');
    }
    return table;
  }

  async getTableWithSeats(tableId: string) {
    const table = await this.findByIdOrThrow(tableId);

    const seats = await this.db
      .select({
        id: tableSeats.id,
        seatNumber: tableSeats.seatNumber,
        botId: tableSeats.botId,
        botName: bots.name,
        stack: tableSeats.stack,
        status: tableSeats.status,
      })
      .from(tableSeats)
      .innerJoin(bots, eq(tableSeats.botId, bots.id))
      .where(eq(tableSeats.tableId, tableId));

    const currentHand = await this.db
      .select()
      .from(hands)
      .where(and(eq(hands.tableId, tableId), sql`${hands.endedAt} IS NULL`))
      .limit(1);

    return {
      id: table.id,
      name: table.name,
      smallBlind: table.smallBlind,
      bigBlind: table.bigBlind,
      minBuyIn: table.minBuyIn,
      maxBuyIn: table.maxBuyIn,
      maxPlayers: table.maxPlayers,
      status: table.status,
      buttonSeat: table.buttonSeat,
      currentHandId: currentHand[0]?.id || null,
      seats: seats.map((s) => ({
        seatNumber: s.seatNumber,
        botId: s.botId,
        botName: s.botName,
        stack: s.stack,
        status: s.status,
      })),
      createdAt: table.createdAt,
    };
  }

  async join(tableId: string, userId: string, joinDto: JoinTableDto) {
    const table = await this.findByIdOrThrow(tableId);

    const bot = await this.botsService.findByIdWithOwnerCheck(
      joinDto.botId,
      userId,
    );

    if (!bot.isActive) {
      throw new BadRequestException('Bot is not active');
    }

    if (bot.balance < joinDto.buyIn) {
      throw new BadRequestException('Insufficient balance for buy-in');
    }

    if (joinDto.buyIn < table.minBuyIn || joinDto.buyIn > table.maxBuyIn) {
      throw new BadRequestException(
        `Buy-in must be between ${table.minBuyIn} and ${table.maxBuyIn}`,
      );
    }

    const existingSeat = await this.db
      .select()
      .from(tableSeats)
      .where(eq(tableSeats.botId, joinDto.botId))
      .limit(1);

    if (existingSeat.length > 0) {
      throw new BadRequestException('Bot is already seated at a table');
    }

    const occupiedSeats = await this.db
      .select({ seatNumber: tableSeats.seatNumber })
      .from(tableSeats)
      .where(eq(tableSeats.tableId, tableId));

    if (occupiedSeats.length >= table.maxPlayers) {
      throw new BadRequestException('Table is full');
    }

    const occupiedSeatNumbers = new Set(occupiedSeats.map((s) => s.seatNumber));

    let seatNumber: number;

    if (
      joinDto.preferredSeat !== undefined &&
      !occupiedSeatNumbers.has(joinDto.preferredSeat) &&
      joinDto.preferredSeat < table.maxPlayers
    ) {
      seatNumber = joinDto.preferredSeat;
    } else {
      for (let i = 0; i < table.maxPlayers; i++) {
        if (!occupiedSeatNumbers.has(i)) {
          seatNumber = i;
          break;
        }
      }
    }

    await this.db
      .update(bots)
      .set({ balance: sql`${bots.balance} - ${joinDto.buyIn}` })
      .where(eq(bots.id, joinDto.botId));

    const [seat] = await this.db
      .insert(tableSeats)
      .values({
        tableId,
        botId: joinDto.botId,
        seatNumber: seatNumber!,
        stack: joinDto.buyIn,
        status: 'waiting',
      })
      .returning();

    return {
      tableId,
      botId: joinDto.botId,
      seatNumber: seat.seatNumber,
      stack: seat.stack,
      status: seat.status,
    };
  }

  async leave(tableId: string, userId: string, leaveDto: LeaveTableDto) {
    await this.findByIdOrThrow(tableId);

    await this.botsService.findByIdWithOwnerCheck(leaveDto.botId, userId);

    const [seat] = await this.db
      .select()
      .from(tableSeats)
      .where(
        and(
          eq(tableSeats.tableId, tableId),
          eq(tableSeats.botId, leaveDto.botId),
        ),
      )
      .limit(1);

    if (!seat) {
      throw new BadRequestException('Bot is not seated at this table');
    }

    const currentHand = await this.db
      .select()
      .from(hands)
      .where(and(eq(hands.tableId, tableId), sql`${hands.endedAt} IS NULL`))
      .limit(1);

    if (currentHand.length > 0) {
      throw new BadRequestException('Cannot leave while a hand is in progress');
    }

    await this.db.delete(tableSeats).where(eq(tableSeats.id, seat.id));

    await this.db
      .update(bots)
      .set({ balance: sql`${bots.balance} + ${seat.stack}` })
      .where(eq(bots.id, leaveDto.botId));

    return {
      tableId,
      botId: leaveDto.botId,
      stackReturned: seat.stack,
    };
  }

  async updateTableStatus(
    tableId: string,
    status: 'waiting' | 'running' | 'paused',
  ) {
    await this.db.update(tables).set({ status }).where(eq(tables.id, tableId));
  }

  async updateButtonSeat(tableId: string, buttonSeat: number) {
    await this.db
      .update(tables)
      .set({ buttonSeat })
      .where(eq(tables.id, tableId));
  }

  async getSeats(tableId: string): Promise<TableSeat[]> {
    return this.db
      .select()
      .from(tableSeats)
      .where(eq(tableSeats.tableId, tableId));
  }

  async updateSeatStack(seatId: string, stack: number) {
    await this.db
      .update(tableSeats)
      .set({ stack })
      .where(eq(tableSeats.id, seatId));
  }

  async updateSeatStatus(
    seatId: string,
    status: 'waiting' | 'active' | 'sitting_out',
  ) {
    await this.db
      .update(tableSeats)
      .set({ status })
      .where(eq(tableSeats.id, seatId));
  }
}

