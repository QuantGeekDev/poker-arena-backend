import { Injectable, Inject, BadRequestException } from '@nestjs/common';
import { eq, and, sql } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.module.js';
import {
  tables,
  tableSeats,
  hands,
  handPlayers,
  actions,
  bots,
  activeGameStates,
  activeGamePlayers,
} from '../database/schema.js';
import { createDeck, shuffleDeck, dealCards, Card } from './deck.js';
import { evaluateHand, compareHands } from './hand-evaluator.js';
import { calculatePots, PlayerContribution } from './pot-manager.js';
import {
  GameState,
  PlayerState,
  Street,
  ActionType,
  Position,
  ActionRecord,
  ActionRequest,
} from './types.js';
import { GameEventService } from '../events/game-event.service.js';
import { HandStateMachineService, HandStreet } from './hand-state-machine.js';
import { StatsService } from '../stats/stats.service.js';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../database/schema.js';

export class ConcurrencyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConcurrencyError';
  }
}

@Injectable()
export class GameEngineService {
  private stateMachineService = new HandStateMachineService();

  constructor(
    @Inject(DRIZZLE) private db: PostgresJsDatabase<typeof schema>,
    private gameEventService: GameEventService,
    private statsService: StatsService,
  ) {}

  async startHand(tableId: string): Promise<GameState> {
    return this.db.transaction(async (tx) => {
      const [table] = await tx
        .select()
        .from(tables)
        .where(eq(tables.id, tableId))
        .limit(1);

      if (!table) {
        throw new BadRequestException('Table not found');
      }

      const seats = await tx
        .select({
          id: tableSeats.id,
          seatNumber: tableSeats.seatNumber,
          botId: tableSeats.botId,
          stack: tableSeats.stack,
          status: tableSeats.status,
          botName: bots.name,
        })
        .from(tableSeats)
        .innerJoin(bots, eq(tableSeats.botId, bots.id))
        .where(eq(tableSeats.tableId, tableId));

      const activePlayers = seats.filter(
        (s) => s.status !== 'sitting_out' && s.stack > 0,
      );

      if (activePlayers.length < 2) {
        throw new BadRequestException(
          'Not enough players to start a hand (minimum 2)',
        );
      }

      const lastHandResult = await tx
        .select({ handNumber: hands.handNumber })
        .from(hands)
        .where(eq(hands.tableId, tableId))
        .orderBy(sql`${hands.handNumber} DESC`)
        .limit(1);

      const handNumber = (lastHandResult[0]?.handNumber || 0) + 1;

      let buttonSeat = table.buttonSeat ?? -1;
      const sortedSeats = activePlayers
        .map((s) => s.seatNumber)
        .sort((a, b) => a - b);

      if (buttonSeat === -1 || buttonSeat === null) {
        buttonSeat = sortedSeats[0];
      } else {
        const currentIndex = sortedSeats.indexOf(buttonSeat);
        buttonSeat = sortedSeats[(currentIndex + 1) % sortedSeats.length];
      }

      await tx
        .update(tables)
        .set({ buttonSeat, status: 'running' })
        .where(eq(tables.id, tableId));

      const [newHand] = await tx
        .insert(hands)
        .values({
          tableId,
          handNumber,
          buttonSeat,
          board: [],
          potTotal: 0,
          street: 'preflop',
        })
        .returning();

      this.stateMachineService.createActor(tableId, newHand.id, 'waiting');
      this.stateMachineService.send(newHand.id, { type: 'START_HAND' });

      let deck = shuffleDeck(createDeck());

      const positions = this.assignPositions(
        activePlayers.map((p) => p.seatNumber),
        buttonSeat,
      );

      const players: PlayerState[] = [];

      for (const seat of activePlayers) {
        const { cards, remaining } = dealCards(deck, 2);
        deck = remaining;

        const player: PlayerState = {
          seatNumber: seat.seatNumber,
          botId: seat.botId,
          botName: seat.botName,
          stack: seat.stack,
          holeCards: cards as [Card, Card],
          status: 'active',
          investedThisStreet: 0,
          investedThisHand: 0,
          position: positions.get(seat.seatNumber)!,
          hasActed: false,
        };

        players.push(player);

        await tx.insert(handPlayers).values({
          handId: newHand.id,
          botId: seat.botId,
          seatNumber: seat.seatNumber,
          holeCards: cards,
          startingStack: seat.stack,
          totalInvested: 0,
        });
      }

      players.sort((a, b) => a.seatNumber - b.seatNumber);

      const sbPlayer =
        activePlayers.length === 2
          ? players.find((p) => p.position === 'BTN')!
          : players.find((p) => p.position === 'SB')!;

      const bbPlayer = players.find((p) => p.position === 'BB')!;

      const sbAmount = Math.min(table.smallBlind, sbPlayer.stack);
      const bbAmount = Math.min(table.bigBlind, bbPlayer.stack);

      sbPlayer.stack -= sbAmount;
      sbPlayer.investedThisStreet = sbAmount;
      sbPlayer.investedThisHand = sbAmount;
      if (sbPlayer.stack === 0) sbPlayer.status = 'all_in';

      bbPlayer.stack -= bbAmount;
      bbPlayer.investedThisStreet = bbAmount;
      bbPlayer.investedThisHand = bbAmount;
      if (bbPlayer.stack === 0) bbPlayer.status = 'all_in';

      let firstToAct: number;
      if (activePlayers.length === 2) {
        firstToAct = players.findIndex((p) => p.position === 'BTN');
      } else {
        const bbIndex = players.findIndex((p) => p.position === 'BB');
        firstToAct = (bbIndex + 1) % players.length;
      }

      while (
        players[firstToAct].status !== 'active' ||
        players[firstToAct].stack === 0
      ) {
        firstToAct = (firstToAct + 1) % players.length;
      }

      const gameState: GameState = {
        handId: newHand.id,
        tableId,
        street: 'preflop',
        board: [],
        pot: sbAmount + bbAmount,
        deck,
        players,
        buttonSeat,
        currentPlayerIndex: firstToAct,
        lastRaiseAmount: table.bigBlind,
        minRaise: table.bigBlind,
        actionHistory: [],
        handNumber,
      };

      await this.saveGameStateWithTx(tx, gameState, 0);

      await this.gameEventService.emitHandStarted(
        tableId,
        newHand.id,
        {
          handNumber,
          buttonSeat,
          playerIds: players.map((p) => p.botId),
          blinds: { small: table.smallBlind, big: table.bigBlind },
        },
        tx,
      );

      await this.gameEventService.emitBlindsPosted(
        tableId,
        newHand.id,
        {
          smallBlind: { botId: sbPlayer.botId, amount: sbAmount },
          bigBlind: { botId: bbPlayer.botId, amount: bbAmount },
          pot: gameState.pot,
        },
        tx,
      );

      await this.gameEventService.emitCardsDealt(
        tableId,
        newHand.id,
        {
          street: 'preflop',
        },
        tx,
      );

      return gameState;
    });
  }

  private assignPositions(
    seatNumbers: number[],
    buttonSeat: number,
  ): Map<number, Position> {
    const positions = new Map<number, Position>();
    const sorted = [...seatNumbers].sort((a, b) => a - b);
    const numPlayers = sorted.length;

    const buttonIndex = sorted.indexOf(buttonSeat);

    if (numPlayers === 2) {
      positions.set(sorted[buttonIndex], 'BTN');
      positions.set(sorted[(buttonIndex + 1) % numPlayers], 'BB');
    } else {
      const positionNames: Position[] = [
        'BTN',
        'SB',
        'BB',
        'UTG',
        'UTG+1',
        'MP',
        'MP+1',
        'CO',
      ];

      for (let i = 0; i < numPlayers; i++) {
        const seatIndex = (buttonIndex + i) % numPlayers;
        const seat = sorted[seatIndex];
        positions.set(
          seat,
          positionNames[Math.min(i, positionNames.length - 1)],
        );
      }
    }

    return positions;
  }

  async getGameState(tableId: string): Promise<GameState | null> {
    return this.loadGameState(tableId);
  }

  async getGameStateWithVersion(
    tableId: string,
  ): Promise<{ state: GameState; version: number } | null> {
    const [savedState] = await this.db
      .select()
      .from(activeGameStates)
      .where(eq(activeGameStates.tableId, tableId))
      .limit(1);

    if (!savedState) {
      return null;
    }

    const savedPlayers = await this.db
      .select()
      .from(activeGamePlayers)
      .where(eq(activeGamePlayers.gameStateId, savedState.id))
      .orderBy(activeGamePlayers.seatNumber);

    const players: PlayerState[] = savedPlayers.map((p) => ({
      seatNumber: p.seatNumber,
      botId: p.botId,
      botName: p.botName,
      stack: p.stack,
      holeCards: p.holeCards as [Card, Card],
      status: p.status,
      investedThisStreet: p.investedThisStreet,
      investedThisHand: p.investedThisHand,
      position: p.position,
      hasActed: p.hasActed,
    }));

    const state: GameState = {
      handId: savedState.handId,
      tableId: savedState.tableId,
      street: savedState.street,
      board: savedState.board,
      pot: savedState.pot,
      deck: savedState.deck,
      players,
      buttonSeat: savedState.buttonSeat,
      currentPlayerIndex: savedState.currentPlayerIndex,
      lastRaiseAmount: savedState.lastRaiseAmount,
      minRaise: savedState.minRaise,
      actionHistory: JSON.parse(savedState.actionHistory) as ActionRecord[],
      handNumber: savedState.handNumber,
    };

    return { state, version: savedState.version };
  }

  private async saveGameStateWithTx(
    tx: PostgresJsDatabase<typeof schema>,
    gameState: GameState,
    expectedVersion: number,
  ): Promise<void> {
    await tx
      .delete(activeGameStates)
      .where(eq(activeGameStates.tableId, gameState.tableId));

    const [savedState] = await tx
      .insert(activeGameStates)
      .values({
        tableId: gameState.tableId,
        handId: gameState.handId,
        street: gameState.street,
        board: gameState.board,
        pot: gameState.pot,
        deck: gameState.deck,
        buttonSeat: gameState.buttonSeat,
        currentPlayerIndex: gameState.currentPlayerIndex,
        lastRaiseAmount: gameState.lastRaiseAmount,
        minRaise: gameState.minRaise,
        actionHistory: JSON.stringify(gameState.actionHistory),
        handNumber: gameState.handNumber,
        version: expectedVersion + 1,
        updatedAt: new Date(),
      })
      .returning();

    for (const player of gameState.players) {
      await tx.insert(activeGamePlayers).values({
        gameStateId: savedState.id,
        seatNumber: player.seatNumber,
        botId: player.botId,
        botName: player.botName,
        stack: player.stack,
        holeCards: player.holeCards,
        status: player.status,
        investedThisStreet: player.investedThisStreet,
        investedThisHand: player.investedThisHand,
        position: player.position,
        hasActed: player.hasActed,
      });
    }
  }

  private async saveGameState(gameState: GameState): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ version: activeGameStates.version })
        .from(activeGameStates)
        .where(eq(activeGameStates.tableId, gameState.tableId))
        .limit(1);

      const currentVersion = existing?.version ?? -1;
      await this.saveGameStateWithTx(tx, gameState, currentVersion);
    });
  }

  private async saveGameStateWithOptimisticLock(
    gameState: GameState,
    expectedVersion: number,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ version: activeGameStates.version })
        .from(activeGameStates)
        .where(eq(activeGameStates.tableId, gameState.tableId))
        .limit(1);

      if (existing && existing.version !== expectedVersion) {
        throw new ConcurrencyError(
          `State was modified by another request. Expected version ${expectedVersion}, got ${existing.version}`,
        );
      }

      await this.saveGameStateWithTx(tx, gameState, expectedVersion);
    });
  }

  private async loadGameState(tableId: string): Promise<GameState | null> {
    const [savedState] = await this.db
      .select()
      .from(activeGameStates)
      .where(eq(activeGameStates.tableId, tableId))
      .limit(1);

    if (!savedState) {
      return null;
    }

    const savedPlayers = await this.db
      .select()
      .from(activeGamePlayers)
      .where(eq(activeGamePlayers.gameStateId, savedState.id))
      .orderBy(activeGamePlayers.seatNumber);

    const players: PlayerState[] = savedPlayers.map((p) => ({
      seatNumber: p.seatNumber,
      botId: p.botId,
      botName: p.botName,
      stack: p.stack,
      holeCards: p.holeCards as [Card, Card],
      status: p.status,
      investedThisStreet: p.investedThisStreet,
      investedThisHand: p.investedThisHand,
      position: p.position,
      hasActed: p.hasActed,
    }));

    return {
      handId: savedState.handId,
      tableId: savedState.tableId,
      street: savedState.street,
      board: savedState.board,
      pot: savedState.pot,
      deck: savedState.deck,
      players,
      buttonSeat: savedState.buttonSeat,
      currentPlayerIndex: savedState.currentPlayerIndex,
      lastRaiseAmount: savedState.lastRaiseAmount,
      minRaise: savedState.minRaise,
      actionHistory: JSON.parse(savedState.actionHistory) as ActionRecord[],
      handNumber: savedState.handNumber,
    };
  }

  private async deleteGameState(tableId: string): Promise<void> {
    await this.db
      .delete(activeGameStates)
      .where(eq(activeGameStates.tableId, tableId));
  }

  /**
   * Public method to clear game state - used by admin to stop games
   */
  async clearGameState(tableId: string): Promise<void> {
    await this.deleteGameState(tableId);
  }

  async buildActionRequest(
    tableId: string,
    botId: string,
  ): Promise<ActionRequest | null> {
    const gameState = await this.loadGameState(tableId);
    if (!gameState) return null;

    const player = gameState.players.find((p) => p.botId === botId);
    if (!player) return null;

    const currentPlayer = gameState.players[gameState.currentPlayerIndex];
    if (currentPlayer.botId !== botId) return null;

    const maxBet = Math.max(
      ...gameState.players.map((p) => p.investedThisStreet),
    );
    const toCall = maxBet - player.investedThisStreet;

    const validActions = this.getValidActions(gameState, player);

    const opponentBotIds = gameState.players
      .filter((p) => p.botId !== botId)
      .map((p) => p.botId);

    const opponentStats = await this.statsService.getOpponentStatsForWebhook(
      botId,
      opponentBotIds,
    );

    return {
      event: 'action_required',
      handId: gameState.handId,
      tableId: gameState.tableId,
      street: gameState.street,
      board: gameState.board,
      pot: gameState.pot,
      holeCards: player.holeCards,
      yourSeat: player.seatNumber,
      yourStack: player.stack,
      yourPosition: player.position,
      yourInvestedThisHand: player.investedThisHand,
      toCall,
      minRaise: this.calculateMinRaise(gameState),
      maxRaise: player.stack,
      players: gameState.players.map((p) => ({
        seat: p.seatNumber,
        stack: p.stack,
        status: p.status,
        investedThisStreet: p.investedThisStreet,
        investedThisHand: p.investedThisHand,
        position: p.position,
      })),
      actionHistory: gameState.actionHistory,
      validActions,
      opponentStats,
    };
  }

  private getValidActions(
    gameState: GameState,
    player: PlayerState,
  ): ActionType[] {
    const validActions: ActionType[] = ['fold'];

    const maxBet = Math.max(
      ...gameState.players.map((p) => p.investedThisStreet),
    );
    const toCall = maxBet - player.investedThisStreet;

    if (toCall === 0) {
      validActions.push('check');
      if (player.stack > 0) {
        validActions.push('raise');
      }
    } else {
      validActions.push('call');
      if (player.stack > toCall) {
        validActions.push('raise');
      }
    }

    return validActions;
  }

  private calculateMinRaise(gameState: GameState): number {
    const maxBet = Math.max(
      ...gameState.players.map((p) => p.investedThisStreet),
    );
    return maxBet + gameState.lastRaiseAmount;
  }

  async processAction(
    tableId: string,
    botId: string,
    action: 'fold' | 'check' | 'call' | 'raise',
    amount?: number,
  ): Promise<{
    success: boolean;
    nextToAct: string | null;
    handComplete: boolean;
  }> {
    return this.db.transaction(async (tx) => {
      const stateWithVersion = await this.getGameStateWithVersion(tableId);
      if (!stateWithVersion) {
        throw new BadRequestException('No active hand at this table');
      }

      const { state: gameState, version } = stateWithVersion;

      const player = gameState.players[gameState.currentPlayerIndex];
      if (player.botId !== botId) {
        throw new BadRequestException('Not your turn');
      }

      const validActions = this.getValidActions(gameState, player);

      let actionType: ActionType = action;
      let actionAmount: number | null = null;

      const maxBet = Math.max(
        ...gameState.players.map((p) => p.investedThisStreet),
      );
      const toCall = maxBet - player.investedThisStreet;

      switch (action) {
        case 'fold':
          if (!validActions.includes('fold')) {
            throw new BadRequestException('Cannot fold');
          }
          player.status = 'folded';
          break;

        case 'check':
          if (!validActions.includes('check')) {
            throw new BadRequestException('Cannot check - must call or fold');
          }
          break;

        case 'call': {
          if (!validActions.includes('call')) {
            throw new BadRequestException('Cannot call - nothing to call');
          }
          const callAmount = Math.min(toCall, player.stack);
          player.stack -= callAmount;
          player.investedThisStreet += callAmount;
          player.investedThisHand += callAmount;
          gameState.pot += callAmount;
          actionAmount = callAmount;
          if (player.stack === 0) {
            player.status = 'all_in';
            actionType = 'all_in';
          }
          break;
        }

        case 'raise': {
          if (!validActions.includes('raise')) {
            throw new BadRequestException('Cannot raise');
          }
          const minRaise = this.calculateMinRaise(gameState);
          const raiseAmount = amount || minRaise;

          if (raiseAmount < minRaise && raiseAmount < player.stack) {
            throw new BadRequestException(`Minimum raise is ${minRaise}`);
          }

          const totalToCommit = Math.min(raiseAmount, player.stack);
          const raiseOver = totalToCommit - toCall;

          player.stack -= totalToCommit;
          player.investedThisStreet += totalToCommit;
          player.investedThisHand += totalToCommit;
          gameState.pot += totalToCommit;
          gameState.lastRaiseAmount = Math.max(
            raiseOver,
            gameState.lastRaiseAmount,
          );
          actionAmount = totalToCommit;

          if (player.stack === 0) {
            player.status = 'all_in';
            actionType = 'all_in';
          }

          for (const p of gameState.players) {
            if (p.botId !== botId && p.status === 'active') {
              p.hasActed = false;
            }
          }
          break;
        }
      }

      player.hasActed = true;

      const actionRecord: ActionRecord = {
        seat: player.seatNumber,
        street: gameState.street,
        action: actionType,
        amount: actionAmount,
      };
      gameState.actionHistory.push(actionRecord);

      const sequenceResult = await tx
        .select({ count: sql<number>`count(*)` })
        .from(actions)
        .where(eq(actions.handId, gameState.handId));

      await tx.insert(actions).values({
        handId: gameState.handId,
        botId: player.botId,
        street: gameState.street,
        actionType: actionType,
        amount: actionAmount,
        sequence: Number(sequenceResult[0]?.count || 0) + 1,
      });

      await tx
        .update(handPlayers)
        .set({
          totalInvested: player.investedThisHand,
        })
        .where(
          and(
            eq(handPlayers.handId, gameState.handId),
            eq(handPlayers.botId, player.botId),
          ),
        );

      await this.gameEventService.emitActionTaken(
        tableId,
        gameState.handId,
        player.botId,
        {
          botId: player.botId,
          seatNumber: player.seatNumber,
          action: actionType,
          amount: actionAmount,
          street: gameState.street,
          potAfter: gameState.pot,
          stackAfter: player.stack,
        },
      );

      const activePlayers = gameState.players.filter(
        (p) => p.status !== 'folded',
      );

      if (activePlayers.length === 1) {
        this.stateMachineService.send(gameState.handId, {
          type: 'SINGLE_WINNER',
        });
        await this.endHandWithTx(tx, tableId, gameState, [
          activePlayers[0].botId,
        ]);
        return { success: true, nextToAct: null, handComplete: true };
      }

      const playersWhoCanAct = gameState.players.filter(
        (p) => p.status === 'active' && !p.hasActed,
      );

      if (playersWhoCanAct.length === 0 || this.isBettingComplete(gameState)) {
        const canContinue = await this.advanceStreetWithTx(
          tx,
          tableId,
          gameState,
        );
        if (!canContinue) {
          return { success: true, nextToAct: null, handComplete: true };
        }
      } else {
        this.moveToNextPlayer(gameState);
      }

      await this.saveGameStateWithTx(tx, gameState, version);

      const currentPlayer = gameState.players[gameState.currentPlayerIndex];
      return {
        success: true,
        nextToAct:
          currentPlayer.status === 'active' ? currentPlayer.botId : null,
        handComplete: false,
      };
    });
  }

  private isBettingComplete(gameState: GameState): boolean {
    const activePlayers = gameState.players.filter(
      (p) => p.status === 'active',
    );

    if (activePlayers.length === 0) return true;

    const maxBet = Math.max(
      ...gameState.players.map((p) => p.investedThisStreet),
    );

    return activePlayers.every(
      (p) => p.hasActed && p.investedThisStreet === maxBet,
    );
  }

  private moveToNextPlayer(gameState: GameState): void {
    let nextIndex =
      (gameState.currentPlayerIndex + 1) % gameState.players.length;
    let attempts = 0;

    while (attempts < gameState.players.length) {
      const nextPlayer = gameState.players[nextIndex];
      if (nextPlayer.status === 'active' && !nextPlayer.hasActed) {
        gameState.currentPlayerIndex = nextIndex;
        return;
      }
      nextIndex = (nextIndex + 1) % gameState.players.length;
      attempts++;
    }
  }

  private async advanceStreetWithTx(
    tx: PostgresJsDatabase<typeof schema>,
    tableId: string,
    gameState: GameState,
  ): Promise<boolean> {
    for (const player of gameState.players) {
      player.investedThisStreet = 0;
      player.hasActed = player.status !== 'active';
    }

    const activePlayers = gameState.players.filter(
      (p) => p.status !== 'folded',
    );
    const canAct = activePlayers.filter((p) => p.status === 'active');

    const fromStreet = gameState.street;
    let nextStreet: Street;
    let cardsToDealt = 0;

    switch (gameState.street) {
      case 'preflop':
        nextStreet = 'flop';
        cardsToDealt = 3;
        break;
      case 'flop':
        nextStreet = 'turn';
        cardsToDealt = 1;
        break;
      case 'turn':
        nextStreet = 'river';
        cardsToDealt = 1;
        break;
      case 'river':
        nextStreet = 'showdown';
        break;
      default:
        return false;
    }

    if (canAct.length <= 1 && nextStreet !== 'showdown') {
      this.stateMachineService.send(gameState.handId, {
        type: 'ALL_IN_RUNOUT',
      });
      nextStreet = 'showdown';
    } else if (nextStreet !== 'showdown') {
      this.stateMachineService.send(gameState.handId, {
        type: 'ADVANCE_STREET',
      });
    }

    if (nextStreet === 'showdown') {
      while (gameState.board.length < 5) {
        const { cards, remaining } = dealCards(gameState.deck, 1);
        gameState.deck = remaining;
        gameState.board.push(cards[0]);
      }

      const winners = this.determineWinners(gameState);

      await this.gameEventService.emitShowdown(tableId, gameState.handId, {
        players: activePlayers.map((p) => ({
          botId: p.botId,
          seatNumber: p.seatNumber,
          holeCards: p.holeCards,
          handRank: 'evaluated',
          handDescription: 'Hand evaluation',
        })),
      });

      this.stateMachineService.send(gameState.handId, { type: 'AWARD_POT' });
      await this.endHandWithTx(tx, tableId, gameState, winners);
      return false;
    }

    const { cards, remaining } = dealCards(gameState.deck, cardsToDealt);
    gameState.deck = remaining;
    gameState.board.push(...cards);

    gameState.street = nextStreet;
    gameState.lastRaiseAmount = 0;

    await tx
      .update(hands)
      .set({
        street: nextStreet,
        board: gameState.board,
        potTotal: gameState.pot,
      })
      .where(eq(hands.id, gameState.handId));

    await this.gameEventService.emitStreetChanged(tableId, gameState.handId, {
      fromStreet,
      toStreet: nextStreet,
      board: gameState.board,
      pot: gameState.pot,
    });

    await this.gameEventService.emitCardsDealt(tableId, gameState.handId, {
      street: nextStreet,
      cards: cards,
    });

    const buttonIndex = gameState.players.findIndex(
      (p) => p.seatNumber === gameState.buttonSeat,
    );
    let firstToAct = (buttonIndex + 1) % gameState.players.length;

    while (gameState.players[firstToAct].status !== 'active') {
      firstToAct = (firstToAct + 1) % gameState.players.length;
      if (firstToAct === buttonIndex) break;
    }

    gameState.currentPlayerIndex = firstToAct;

    return true;
  }

  private determineWinners(gameState: GameState): string[] {
    const activePlayers = gameState.players.filter(
      (p) => p.status !== 'folded',
    );

    if (activePlayers.length === 1) {
      return [activePlayers[0].botId];
    }

    const evaluatedHands = activePlayers.map((p) => ({
      botId: p.botId,
      hand: evaluateHand(p.holeCards, gameState.board),
    }));

    evaluatedHands.sort((a, b) => compareHands(b.hand, a.hand));

    const winners: string[] = [evaluatedHands[0].botId];
    for (let i = 1; i < evaluatedHands.length; i++) {
      if (compareHands(evaluatedHands[i].hand, evaluatedHands[0].hand) === 0) {
        winners.push(evaluatedHands[i].botId);
      } else {
        break;
      }
    }

    return winners;
  }

  private async endHandWithTx(
    tx: PostgresJsDatabase<typeof schema>,
    tableId: string,
    gameState: GameState,
    winnerBotIds: string[],
  ): Promise<void> {
    const contributions: PlayerContribution[] = gameState.players.map((p) => ({
      seatNumber: p.seatNumber,
      botId: p.botId,
      amount: p.investedThisHand,
      folded: p.status === 'folded',
    }));

    const pots = calculatePots(contributions);

    const winningsMap = new Map<string, number>();

    for (const pot of pots) {
      const eligibleWinners = winnerBotIds.filter((w) =>
        pot.eligiblePlayers.includes(w),
      );

      if (eligibleWinners.length > 0) {
        const share = Math.floor(pot.amount / eligibleWinners.length);
        const remainder = pot.amount % eligibleWinners.length;

        for (let i = 0; i < eligibleWinners.length; i++) {
          const winnerId = eligibleWinners[i];
          const amount = share + (i === 0 ? remainder : 0);
          winningsMap.set(winnerId, (winningsMap.get(winnerId) || 0) + amount);
        }
      }
    }

    for (const player of gameState.players) {
      const winnings = winningsMap.get(player.botId) || 0;
      const finalStack = player.stack + winnings;

      let finalStatus: 'folded' | 'showed' | 'mucked' | 'won';
      if (player.status === 'folded') {
        finalStatus = 'folded';
      } else if (winnings > 0) {
        finalStatus = 'won';
      } else {
        finalStatus = 'showed';
      }

      await tx
        .update(handPlayers)
        .set({
          finalStack,
          winnings,
          finalStatus,
          showedCards: finalStatus === 'showed' || finalStatus === 'won',
        })
        .where(
          and(
            eq(handPlayers.handId, gameState.handId),
            eq(handPlayers.botId, player.botId),
          ),
        );

      await tx
        .update(tableSeats)
        .set({ stack: finalStack })
        .where(
          and(
            eq(tableSeats.tableId, tableId),
            eq(tableSeats.botId, player.botId),
          ),
        );
    }

    await tx
      .update(hands)
      .set({
        street: 'complete',
        board: gameState.board,
        potTotal: gameState.pot,
        endedAt: new Date(),
      })
      .where(eq(hands.id, gameState.handId));

    await tx
      .delete(activeGameStates)
      .where(eq(activeGameStates.tableId, tableId));

    const winners = Array.from(winningsMap.entries()).map(
      ([botId, amount]) => ({
        botId,
        amount,
        potType: 'main' as const,
      }),
    );

    await this.gameEventService.emitPotAwarded(tableId, gameState.handId, {
      winners,
      totalPot: gameState.pot,
    });

    await this.gameEventService.emitHandComplete(tableId, gameState.handId, {
      handNumber: gameState.handNumber,
      duration: 0,
      totalActions: gameState.actionHistory.length,
      finalBoard: gameState.board,
      winners: winnerBotIds,
    });

    this.stateMachineService.removeActor(gameState.handId);

    const remainingSeats = await tx
      .select()
      .from(tableSeats)
      .where(
        and(eq(tableSeats.tableId, tableId), sql`${tableSeats.stack} > 0`),
      );

    if (remainingSeats.length < 2) {
      await tx
        .update(tables)
        .set({ status: 'waiting' })
        .where(eq(tables.id, tableId));
    }
  }

  async getGameStateForBot(tableId: string, botId: string) {
    const gameState = await this.loadGameState(tableId);
    if (!gameState) {
      return null;
    }

    const player = gameState.players.find((p) => p.botId === botId);
    if (!player) {
      return null;
    }

    return this.buildActionRequest(tableId, botId);
  }

  async getHandResult(tableId: string) {
    const gameState = await this.loadGameState(tableId);
    if (!gameState) return null;

    return {
      handId: gameState.handId,
      board: gameState.board,
      pot: gameState.pot,
      players: gameState.players.map((p) => ({
        seatNumber: p.seatNumber,
        botId: p.botId,
        stack: p.stack,
        status: p.status,
        investedThisHand: p.investedThisHand,
      })),
    };
  }

  getStateMachineState(handId: string): HandStreet | null {
    return this.stateMachineService.getState(handId);
  }

  getStateMachineHistory(handId: string): Array<{
    from: HandStreet;
    to: HandStreet;
    trigger: string;
    timestamp: Date;
  }> {
    return this.stateMachineService.getTransitionHistory(handId);
  }
}
