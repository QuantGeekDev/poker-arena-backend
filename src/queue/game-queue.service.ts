import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue, Job } from 'bullmq';
import { GAME_ACTIONS_QUEUE } from './queue.module.js';

export interface RequestActionJobData {
  type: 'request_action';
  tableId: string;
  botId: string;
  handId: string;
  correlationId: string;
}

export interface ProcessActionJobData {
  type: 'process_action';
  tableId: string;
  botId: string;
  handId: string;
  action: 'fold' | 'check' | 'call' | 'raise';
  amount?: number;
  correlationId: string;
}

export interface RecoverGameJobData {
  type: 'recover_game';
  tableId: string;
  reason: string;
}

export interface StartNextHandJobData {
  type: 'start_next_hand';
  tableId: string;
  delayMs?: number;
}

export type GameJobData =
  | RequestActionJobData
  | ProcessActionJobData
  | RecoverGameJobData
  | StartNextHandJobData;

@Injectable()
export class GameQueueService {
  private readonly logger = new Logger(GameQueueService.name);

  constructor(
    @InjectQueue(GAME_ACTIONS_QUEUE) private gameQueue: Queue<GameJobData>,
  ) {}

  async addRequestActionJob(
    data: Omit<RequestActionJobData, 'type'>,
  ): Promise<Job<GameJobData>> {
    const jobData: RequestActionJobData = { type: 'request_action', ...data };
    const job = await this.gameQueue.add('request-action', jobData, {
      jobId: `request-action-${data.tableId}-${data.correlationId}`,
      priority: 1,
    });
    this.logger.debug(`Queued request-action job for table ${data.tableId}`);
    return job;
  }

  async addProcessActionJob(
    data: Omit<ProcessActionJobData, 'type'>,
  ): Promise<Job<GameJobData>> {
    const jobData: ProcessActionJobData = { type: 'process_action', ...data };
    const job = await this.gameQueue.add('process-action', jobData, {
      jobId: `process-action-${data.tableId}-${data.correlationId}`,
      priority: 1,
    });
    this.logger.debug(`Queued process-action job for table ${data.tableId}`);
    return job;
  }

  async addRecoverGameJob(
    data: Omit<RecoverGameJobData, 'type'>,
  ): Promise<Job<GameJobData>> {
    const jobData: RecoverGameJobData = { type: 'recover_game', ...data };
    const job = await this.gameQueue.add('recover-game', jobData, {
      jobId: `recover-game-${data.tableId}-${Date.now()}`,
      priority: 2,
    });
    this.logger.debug(`Queued recover-game job for table ${data.tableId}`);
    return job;
  }

  async addStartNextHandJob(
    data: Omit<StartNextHandJobData, 'type'>,
  ): Promise<Job<GameJobData>> {
    const jobData: StartNextHandJobData = { type: 'start_next_hand', ...data };
    const job = await this.gameQueue.add('start-next-hand', jobData, {
      jobId: `start-next-hand-${data.tableId}-${Date.now()}`,
      delay: data.delayMs || 2000,
      priority: 3,
    });
    this.logger.debug(`Queued start-next-hand job for table ${data.tableId}`);
    return job;
  }

  async getQueueStats() {
    const [waiting, active, completed, failed, delayed] = await Promise.all([
      this.gameQueue.getWaitingCount(),
      this.gameQueue.getActiveCount(),
      this.gameQueue.getCompletedCount(),
      this.gameQueue.getFailedCount(),
      this.gameQueue.getDelayedCount(),
    ]);

    return {
      waiting,
      active,
      completed,
      failed,
      delayed,
      total: waiting + active + delayed,
    };
  }

  async getJobsByTable(tableId: string): Promise<Job<GameJobData>[]> {
    const jobs = await this.gameQueue.getJobs(['waiting', 'active', 'delayed']);
    return jobs.filter((job) => {
      const data = job.data;
      return 'tableId' in data && data.tableId === tableId;
    });
  }

  async removeJobsByTable(tableId: string): Promise<number> {
    const jobs = await this.getJobsByTable(tableId);
    let removed = 0;
    for (const job of jobs) {
      try {
        await job.remove();
        removed++;
      } catch {
        this.logger.warn(`Failed to remove job ${job.id}`);
      }
    }
    return removed;
  }

  async pauseQueue(): Promise<void> {
    await this.gameQueue.pause();
    this.logger.log('Game queue paused');
  }

  async resumeQueue(): Promise<void> {
    await this.gameQueue.resume();
    this.logger.log('Game queue resumed');
  }
}
