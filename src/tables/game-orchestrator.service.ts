import {
  Injectable,
  Logger,
  BadRequestException,
  OnModuleInit,
} from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { GameEngineService } from '../game/game-engine.service.js';
import { WebhookService } from '../webhook/webhook.service.js';
import { StatsService } from '../stats/stats.service.js';
import { BotsService } from '../bots/bots.service.js';
import { TablesService } from './tables.service.js';
import { GameQueueService } from '../queue/game-queue.service.js';
import { GameActionProcessor } from '../queue/game-action.processor.js';
import { GameEventService } from '../events/game-event.service.js';
import { ActionRequest, GameState } from '../game/types.js';

@Injectable()
export class GameOrchestratorService implements OnModuleInit {
  private readonly logger = new Logger(GameOrchestratorService.name);

  constructor(
    private gameEngine: GameEngineService,
    private webhookService: WebhookService,
    private statsService: StatsService,
    private botsService: BotsService,
    private tablesService: TablesService,
    private gameQueueService: GameQueueService,
    private gameActionProcessor: GameActionProcessor,
    private gameEventService: GameEventService,
  ) {}

  onModuleInit() {
    this.gameActionProcessor.setOrchestratorService(this);
    this.logger.log(
      'GameOrchestratorService initialized and connected to processor',
    );
  }

  async startGame(tableId: string): Promise<GameState> {
    const tableState = await this.tablesService.getTableWithSeats(tableId);

    if (tableState.seats.length < 2) {
      throw new BadRequestException('Need at least 2 players to start');
    }

    const gameState = await this.gameEngine.startHand(tableId);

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
            tableId: gameState.tableId,
          },
        );
      }
    }

    const currentPlayer = gameState.players[gameState.currentPlayerIndex];
    await this.gameQueueService.addRequestActionJob({
      tableId,
      botId: currentPlayer.botId,
      handId: gameState.handId,
      correlationId: uuidv4(),
    });

    return gameState;
  }

  async processWebhookAction(
    tableId: string,
    botId: string,
    handId: string,
  ): Promise<void> {
    const gameState = await this.gameEngine.getGameState(tableId);
    if (!gameState) {
      this.logger.warn(`No game state for table ${tableId}`);
      return;
    }

    if (gameState.handId !== handId) {
      this.logger.warn(
        `Hand ID mismatch: expected ${gameState.handId}, got ${handId}`,
      );
      return;
    }

    const currentPlayer = gameState.players[gameState.currentPlayerIndex];
    if (currentPlayer.botId !== botId) {
      this.logger.warn(
        `Bot ID mismatch: expected ${currentPlayer.botId}, got ${botId}`,
      );
      return;
    }

    if (currentPlayer.status !== 'active') {
      this.logger.warn(`Current player ${botId} is not active`);
      return;
    }

    const actionRequest = await this.gameEngine.buildActionRequest(
      tableId,
      botId,
    );
    if (!actionRequest) {
      this.logger.warn(`Could not build action request for bot ${botId}`);
      return;
    }

    const bot = await this.botsService.findById(botId);
    if (!bot) {
      this.logger.warn(`Bot ${botId} not found`);
      return;
    }

    const opponentStats = await this.statsService.getOpponentStatsForWebhook(
      botId,
      gameState.players.filter((p) => p.botId !== botId).map((p) => p.botId),
    );

    const requestWithStats: ActionRequest = {
      ...actionRequest,
      opponentStats: opponentStats,
    };

    const result = await this.webhookService.sendActionRequest(
      bot.webhookUrl,
      bot.webhookSecret,
      requestWithStats,
      {
        botId,
        handId: gameState.handId,
        tableId,
      },
    );

    let action: 'fold' | 'check' | 'call' | 'raise';
    let amount: number | undefined;

    if (result.success && result.response) {
      action = result.response.action;
      amount = result.response.amount;
    } else {
      this.logger.warn(
        `Bot ${bot.id} failed to respond, auto-folding/checking`,
      );
      action = actionRequest.validActions.includes('check') ? 'check' : 'fold';
    }

    await this.processActionFromQueue(tableId, botId, action, amount);
  }

  async processActionFromQueue(
    tableId: string,
    botId: string,
    action: 'fold' | 'check' | 'call' | 'raise',
    amount?: number,
  ): Promise<{
    success: boolean;
    handComplete: boolean;
    nextToAct: string | null;
  }> {
    const gameState = await this.gameEngine.getGameState(tableId);
    if (!gameState) {
      throw new BadRequestException('No active hand at this table');
    }

    try {
      const processResult = await this.gameEngine.processAction(
        tableId,
        botId,
        action,
        amount,
      );

      if (processResult.handComplete) {
        await this.handleHandComplete(tableId, gameState.handId);
        return { success: true, handComplete: true, nextToAct: null };
      }

      if (processResult.nextToAct) {
        await this.gameQueueService.addRequestActionJob({
          tableId,
          botId: processResult.nextToAct,
          handId: gameState.handId,
          correlationId: uuidv4(),
        });
      }

      return {
        success: true,
        handComplete: false,
        nextToAct: processResult.nextToAct,
      };
    } catch (error) {
      this.logger.error(`Error processing action: ${error}`);

      try {
        const foldResult = await this.gameEngine.processAction(
          tableId,
          botId,
          'fold',
        );

        if (foldResult.handComplete) {
          await this.handleHandComplete(tableId, gameState.handId);
          return { success: true, handComplete: true, nextToAct: null };
        }

        if (foldResult.nextToAct) {
          await this.gameQueueService.addRequestActionJob({
            tableId,
            botId: foldResult.nextToAct,
            handId: gameState.handId,
            correlationId: uuidv4(),
          });
        }

        return {
          success: true,
          handComplete: false,
          nextToAct: foldResult.nextToAct,
        };
      } catch (foldError) {
        this.logger.error(`Error processing fallback fold: ${foldError}`);
        throw foldError;
      }
    }
  }

  async recoverGame(tableId: string): Promise<void> {
    const gameState = await this.gameEngine.getGameState(tableId);
    if (!gameState) {
      this.logger.warn(`No game state to recover for table ${tableId}`);
      return;
    }

    const currentPlayer = gameState.players[gameState.currentPlayerIndex];
    if (currentPlayer.status !== 'active') {
      this.logger.warn(`Current player is not active, cannot recover`);
      return;
    }

    this.logger.log(
      `Recovering game at table ${tableId}, requesting action from ${currentPlayer.botId}`,
    );

    await this.gameQueueService.addRequestActionJob({
      tableId,
      botId: currentPlayer.botId,
      handId: gameState.handId,
      correlationId: uuidv4(),
    });
  }

  async startNextHand(tableId: string): Promise<void> {
    try {
      const tableState = await this.tablesService.getTableWithSeats(tableId);
      const playersWithChips = tableState.seats.filter((s) => s.stack > 0);

      if (playersWithChips.length < 2) {
        this.logger.log(
          `Not enough players with chips at table ${tableId} to start next hand`,
        );
        return;
      }

      await this.startGame(tableId);
    } catch (error) {
      this.logger.error(
        `Error starting next hand at table ${tableId}: ${error}`,
      );
    }
  }

  private async handleHandComplete(
    tableId: string,
    handId: string,
  ): Promise<void> {
    await this.statsService.updateStatsForHand(handId);
    
    // Reset table status to waiting so a new hand can be started
    await this.tablesService.updateTableStatus(tableId, 'waiting');
    
    // Clear the game state since the hand is complete
    await this.gameEngine.clearGameState(tableId);
    
    this.logger.log(`Hand ${handId} complete at table ${tableId}`);
  }

  async processManualAction(
    tableId: string,
    botId: string,
    action: 'fold' | 'check' | 'call' | 'raise',
    amount?: number,
  ) {
    const gameState = await this.gameEngine.getGameState(tableId);
    if (!gameState) {
      throw new BadRequestException('No active hand at this table');
    }

    const result = await this.gameEngine.processAction(
      tableId,
      botId,
      action,
      amount,
    );

    if (result.handComplete) {
      await this.handleHandComplete(tableId, gameState.handId);
    }

    const updatedGameState = await this.gameEngine.getGameState(tableId);
    const actionHistory =
      updatedGameState?.actionHistory || gameState.actionHistory;
    const actionRecord = actionHistory[actionHistory.length - 1];

    return {
      success: result.success,
      handId: gameState.handId,
      actionRecorded: actionRecord
        ? {
            action: actionRecord.action,
            amount: actionRecord.amount,
            street: actionRecord.street,
            sequence: actionHistory.length,
          }
        : null,
      nextToAct: result.nextToAct,
      handComplete: result.handComplete,
    };
  }

  async getGameStateForBot(tableId: string, botId: string, userId: string) {
    await this.botsService.findByIdWithOwnerCheck(botId, userId);
    return this.gameEngine.getGameStateForBot(tableId, botId);
  }

  async getGameStateForAdmin(tableId: string, botId: string) {
    return this.gameEngine.getGameStateForBot(tableId, botId);
  }

  async continueGame(tableId: string): Promise<void> {
    const gameState = await this.gameEngine.getGameState(tableId);
    if (!gameState) {
      return;
    }

    const currentPlayer = gameState.players[gameState.currentPlayerIndex];
    if (currentPlayer.status === 'active') {
      await this.gameQueueService.addRequestActionJob({
        tableId,
        botId: currentPlayer.botId,
        handId: gameState.handId,
        correlationId: uuidv4(),
      });
    }
  }

  async getQueueStats() {
    return this.gameQueueService.getQueueStats();
  }
}
