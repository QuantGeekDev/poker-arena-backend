import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { GAME_ACTIONS_QUEUE } from './queue.module.js';
import {
  GameJobData,
  RequestActionJobData,
  ProcessActionJobData,
  RecoverGameJobData,
  StartNextHandJobData,
} from './game-queue.service.js';

interface OrchestratorServiceInterface {
  processWebhookAction(
    tableId: string,
    botId: string,
    handId: string,
  ): Promise<void>;
  processActionFromQueue(
    tableId: string,
    botId: string,
    action: string,
    amount?: number,
  ): Promise<{
    success: boolean;
    handComplete: boolean;
    nextToAct: string | null;
  }>;
  recoverGame(tableId: string): Promise<void>;
  startNextHand(tableId: string): Promise<void>;
}

interface JobResult {
  success?: boolean;
  skipped?: boolean;
  reason?: string;
  error?: string;
  recovered?: boolean;
  handComplete?: boolean;
  nextToAct?: string | null;
}

@Processor(GAME_ACTIONS_QUEUE)
export class GameActionProcessor extends WorkerHost {
  private readonly logger = new Logger(GameActionProcessor.name);
  private orchestratorService: OrchestratorServiceInterface | null = null;

  setOrchestratorService(service: OrchestratorServiceInterface): void {
    this.orchestratorService = service;
  }

  async process(job: Job<GameJobData>): Promise<JobResult> {
    this.logger.debug(`Processing job ${job.name} (${job.id})`);

    if (!this.orchestratorService) {
      this.logger.warn('Orchestrator service not set, skipping job');
      return { skipped: true, reason: 'orchestrator_not_ready' };
    }

    const data = job.data;

    switch (data.type) {
      case 'request_action':
        return this.handleRequestAction(data);

      case 'process_action':
        return this.handleProcessAction(data);

      case 'recover_game':
        return this.handleRecoverGame(data);

      case 'start_next_hand':
        return this.handleStartNextHand(data);

      default: {
        const exhaustiveCheck: never = data;
        this.logger.warn(
          `Unknown job type: ${(exhaustiveCheck as GameJobData).type}`,
        );
        return { error: 'unknown_job_type' };
      }
    }
  }

  private async handleRequestAction(
    data: RequestActionJobData,
  ): Promise<JobResult> {
    this.logger.debug(
      `Requesting action for bot ${data.botId} at table ${data.tableId}`,
    );

    try {
      await this.orchestratorService!.processWebhookAction(
        data.tableId,
        data.botId,
        data.handId,
      );
      return { success: true };
    } catch (error) {
      this.logger.error(`Error requesting action: ${error}`);
      throw error;
    }
  }

  private async handleProcessAction(
    data: ProcessActionJobData,
  ): Promise<JobResult> {
    this.logger.debug(
      `Processing action ${data.action} for bot ${data.botId} at table ${data.tableId}`,
    );

    try {
      const result = await this.orchestratorService!.processActionFromQueue(
        data.tableId,
        data.botId,
        data.action,
        data.amount,
      );
      return result;
    } catch (error) {
      this.logger.error(`Error processing action: ${error}`);
      throw error;
    }
  }

  private async handleRecoverGame(
    data: RecoverGameJobData,
  ): Promise<JobResult> {
    this.logger.log(`Recovering game at table ${data.tableId}: ${data.reason}`);

    try {
      await this.orchestratorService!.recoverGame(data.tableId);
      return { success: true, recovered: true };
    } catch (error) {
      this.logger.error(`Error recovering game: ${error}`);
      throw error;
    }
  }

  private async handleStartNextHand(
    data: StartNextHandJobData,
  ): Promise<JobResult> {
    this.logger.debug(`Starting next hand at table ${data.tableId}`);

    try {
      await this.orchestratorService!.startNextHand(data.tableId);
      return { success: true };
    } catch (error) {
      this.logger.error(`Error starting next hand: ${error}`);
      throw error;
    }
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<GameJobData>): void {
    this.logger.debug(`Job ${job.name} (${job.id}) completed`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<GameJobData>, error: Error): void {
    this.logger.error(
      `Job ${job.name} (${job.id}) failed: ${error.message}`,
      error.stack,
    );
  }

  @OnWorkerEvent('active')
  onActive(job: Job<GameJobData>): void {
    this.logger.debug(`Job ${job.name} (${job.id}) started processing`);
  }

  @OnWorkerEvent('stalled')
  onStalled(jobId: string): void {
    this.logger.warn(`Job ${jobId} stalled`);
  }
}
