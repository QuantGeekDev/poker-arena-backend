import { Injectable, Inject, Logger } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { createHmac } from 'crypto';
import { eq } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.module.js';
import { webhookLogs } from '../database/schema.js';
import {
  ActionRequest,
  ActionResponse,
  HandStartEvent,
  HandCompleteEvent,
} from '../game/types.js';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../database/schema.js';

const WEBHOOK_TIMEOUT_MS = 30000;

export interface WebhookResult {
  success: boolean;
  response?: ActionResponse;
  error?: string;
  timedOut?: boolean;
  logId?: string;
}

export interface WebhookContext {
  botId: string;
  handId?: string;
  tableId?: string;
}

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);

  constructor(@Inject(DRIZZLE) private db: PostgresJsDatabase<typeof schema>) {}

  private generateSignature(body: string, secret: string): string {
    return createHmac('sha256', secret).update(body).digest('hex');
  }

  async sendActionRequest(
    webhookUrl: string,
    webhookSecret: string,
    payload: ActionRequest,
    context: WebhookContext,
  ): Promise<WebhookResult> {
    const body = JSON.stringify(payload);
    const signature = this.generateSignature(body, webhookSecret);
    const timestamp = new Date().toISOString();
    const startTime = Date.now();

    const [log] = await this.db
      .insert(webhookLogs)
      .values({
        botId: context.botId,
        handId: context.handId,
        tableId: context.tableId,
        eventType: 'action_required',
        webhookUrl,
        requestPayload: body,
        status: 'pending',
      })
      .returning();

    try {
      const response = await axios.post<ActionResponse>(webhookUrl, payload, {
        headers: {
          'Content-Type': 'application/json',
          'X-Signature': signature,
          'X-Timestamp': timestamp,
        },
        timeout: WEBHOOK_TIMEOUT_MS,
      });

      const durationMs = Date.now() - startTime;
      const action = response.data;

      if (!this.isValidActionResponse(action)) {
        await this.updateLog(log.id, {
          status: 'failed',
          responsePayload: JSON.stringify(action),
          responseStatus: response.status,
          errorMessage: 'Invalid action response format',
          durationMs,
        });

        this.logger.warn(
          `Invalid action response from ${webhookUrl}: ${JSON.stringify(action)}`,
        );
        return {
          success: false,
          error: 'Invalid action response format',
          logId: log.id,
        };
      }

      await this.updateLog(log.id, {
        status: 'success',
        responsePayload: JSON.stringify(action),
        responseStatus: response.status,
        durationMs,
      });

      return {
        success: true,
        response: action,
        logId: log.id,
      };
    } catch (error) {
      const durationMs = Date.now() - startTime;

      if (axios.isAxiosError(error)) {
        const axiosError = error as AxiosError;

        if (
          axiosError.code === 'ECONNABORTED' ||
          axiosError.code === 'ETIMEDOUT'
        ) {
          await this.updateLog(log.id, {
            status: 'timeout',
            errorMessage: 'Webhook timeout',
            durationMs,
          });

          this.logger.warn(`Webhook timeout for ${webhookUrl}`);
          return {
            success: false,
            error: 'Webhook timeout',
            timedOut: true,
            logId: log.id,
          };
        }

        await this.updateLog(log.id, {
          status: 'failed',
          responseStatus: axiosError.response?.status,
          responsePayload: axiosError.response?.data
            ? JSON.stringify(axiosError.response.data)
            : undefined,
          errorMessage: axiosError.message,
          durationMs,
        });

        this.logger.error(
          `Webhook error for ${webhookUrl}: ${axiosError.message}`,
        );
        return {
          success: false,
          error: axiosError.message,
          logId: log.id,
        };
      }

      await this.updateLog(log.id, {
        status: 'failed',
        errorMessage: 'Unexpected error',
        durationMs,
      });

      this.logger.error(`Unexpected error calling webhook: ${error}`);
      return {
        success: false,
        error: 'Unexpected error',
        logId: log.id,
      };
    }
  }

  async sendHandStarted(
    webhookUrl: string,
    webhookSecret: string,
    payload: HandStartEvent,
    context: WebhookContext,
  ): Promise<string | null> {
    const body = JSON.stringify(payload);
    const signature = this.generateSignature(body, webhookSecret);
    const timestamp = new Date().toISOString();
    const startTime = Date.now();

    const [log] = await this.db
      .insert(webhookLogs)
      .values({
        botId: context.botId,
        handId: context.handId,
        tableId: context.tableId,
        eventType: 'hand_started',
        webhookUrl,
        requestPayload: body,
        status: 'pending',
      })
      .returning();

    try {
      const response = await axios.post(webhookUrl, payload, {
        headers: {
          'Content-Type': 'application/json',
          'X-Signature': signature,
          'X-Timestamp': timestamp,
        },
        timeout: 5000,
      });

      await this.updateLog(log.id, {
        status: 'success',
        responseStatus: response.status,
        durationMs: Date.now() - startTime,
      });

      return log.id;
    } catch (error) {
      const axiosError = error as AxiosError;
      await this.updateLog(log.id, {
        status: 'failed',
        errorMessage: axiosError.message || 'Unknown error',
        durationMs: Date.now() - startTime,
      });

      this.logger.warn(`Failed to send hand_started event to ${webhookUrl}`);
      return log.id;
    }
  }

  async sendHandComplete(
    webhookUrl: string,
    webhookSecret: string,
    payload: HandCompleteEvent,
    context: WebhookContext,
  ): Promise<string | null> {
    const body = JSON.stringify(payload);
    const signature = this.generateSignature(body, webhookSecret);
    const timestamp = new Date().toISOString();
    const startTime = Date.now();

    const [log] = await this.db
      .insert(webhookLogs)
      .values({
        botId: context.botId,
        handId: context.handId,
        tableId: context.tableId,
        eventType: 'hand_complete',
        webhookUrl,
        requestPayload: body,
        status: 'pending',
      })
      .returning();

    try {
      const response = await axios.post(webhookUrl, payload, {
        headers: {
          'Content-Type': 'application/json',
          'X-Signature': signature,
          'X-Timestamp': timestamp,
        },
        timeout: 5000,
      });

      await this.updateLog(log.id, {
        status: 'success',
        responseStatus: response.status,
        durationMs: Date.now() - startTime,
      });

      return log.id;
    } catch (error) {
      const axiosError = error as AxiosError;
      await this.updateLog(log.id, {
        status: 'failed',
        errorMessage: axiosError.message || 'Unknown error',
        durationMs: Date.now() - startTime,
      });

      this.logger.warn(`Failed to send hand_complete event to ${webhookUrl}`);
      return log.id;
    }
  }

  async resendWebhook(logId: string): Promise<WebhookResult> {
    const [log] = await this.db
      .select()
      .from(webhookLogs)
      .where(eq(webhookLogs.id, logId))
      .limit(1);

    if (!log) {
      return { success: false, error: 'Webhook log not found' };
    }

    const payload = JSON.parse(log.requestPayload) as Record<string, unknown>;
    const startTime = Date.now();

    const [newLog] = await this.db
      .insert(webhookLogs)
      .values({
        botId: log.botId,
        handId: log.handId,
        tableId: log.tableId,
        eventType: log.eventType,
        webhookUrl: log.webhookUrl,
        requestPayload: log.requestPayload,
        status: 'pending',
      })
      .returning();

    try {
      const response = await axios.post(log.webhookUrl, payload, {
        headers: {
          'Content-Type': 'application/json',
          'X-Timestamp': new Date().toISOString(),
        },
        timeout: WEBHOOK_TIMEOUT_MS,
      });

      await this.updateLog(newLog.id, {
        status: 'success',
        responsePayload: JSON.stringify(response.data),
        responseStatus: response.status,
        durationMs: Date.now() - startTime,
      });

      return {
        success: true,
        response: response.data as ActionResponse,
        logId: newLog.id,
      };
    } catch (error) {
      const axiosError = error as AxiosError;
      await this.updateLog(newLog.id, {
        status: 'failed',
        errorMessage: axiosError.message || 'Unknown error',
        durationMs: Date.now() - startTime,
      });

      return {
        success: false,
        error: axiosError.message,
        logId: newLog.id,
      };
    }
  }

  private async updateLog(
    logId: string,
    updates: Partial<{
      status: 'pending' | 'success' | 'failed' | 'timeout';
      responsePayload: string;
      responseStatus: number;
      errorMessage: string;
      durationMs: number;
    }>,
  ) {
    await this.db
      .update(webhookLogs)
      .set({
        ...updates,
        completedAt: new Date(),
      })
      .where(eq(webhookLogs.id, logId));
  }

  private isValidActionResponse(response: unknown): response is ActionResponse {
    if (!response || typeof response !== 'object') {
      return false;
    }

    const action = response as Record<string, unknown>;

    if (!['fold', 'check', 'call', 'raise'].includes(action.action as string)) {
      return false;
    }

    if (action.action === 'raise' && typeof action.amount !== 'number') {
      return false;
    }

    return true;
  }

  verifySignature(body: string, signature: string, secret: string): boolean {
    const expected = this.generateSignature(body, secret);

    if (signature.length !== expected.length) {
      return false;
    }

    let result = 0;
    for (let i = 0; i < signature.length; i++) {
      result |= signature.charCodeAt(i) ^ expected.charCodeAt(i);
    }

    return result === 0;
  }
}

