import { Injectable, Inject, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { eq, and, gt, isNull } from 'drizzle-orm';
import { createHmac } from 'crypto';
import { DRIZZLE } from '../database/database.module.js';
import {
  debugSessions,
  debugPendingRequests,
  bots,
  type DebugSession,
} from '../database/schema.js';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../database/schema.js';

export interface DebugWebhookEvent {
  type: 'request' | 'response' | 'timeout' | 'session_ended';
  sessionId: string;
  requestId?: string;
  payload?: unknown;
  timestamp: string;
}

export interface PendingRequestWithMeta {
  id: string;
  sessionId: string;
  eventType: 'action_required' | 'hand_started' | 'hand_complete';
  requestPayload: string;
  parsedPayload: unknown;
  signature: string;
  timestamp: string;
  responsePayload: string | null;
  respondedAt: Date | null;
  expiresAt: Date;
  createdAt: Date;
  timeRemaining: number;
  isExpired: boolean;
}

const DEBUG_SESSION_DURATION_MS = 4 * 60 * 60 * 1000; // 4 hours
const REQUEST_TIMEOUT_MS = 60 * 1000; // 60 seconds for manual response

@Injectable()
export class DebugWebhookService {
  private readonly logger = new Logger(DebugWebhookService.name);
  private readonly pendingPromises = new Map<
    string,
    {
      resolve: (response: { action: string; amount?: number }) => void;
      reject: (error: Error) => void;
      timeoutId: NodeJS.Timeout;
    }
  >();

  constructor(
    @Inject(DRIZZLE) private db: PostgresJsDatabase<typeof schema>,
    private eventEmitter: EventEmitter2,
  ) {}

  private generateSignature(body: string, secret: string): string {
    return createHmac('sha256', secret).update(body).digest('hex');
  }

  async createSession(botId: string): Promise<{
    session: DebugSession;
    debugWebhookUrl: string;
    bot: { id: string; name: string; originalWebhookUrl: string };
  }> {
    // Get bot details
    const [bot] = await this.db
      .select()
      .from(bots)
      .where(eq(bots.id, botId))
      .limit(1);

    if (!bot) {
      throw new NotFoundException('Bot not found');
    }

    // Check for existing active session
    const [existingSession] = await this.db
      .select()
      .from(debugSessions)
      .where(
        and(
          eq(debugSessions.botId, botId),
          eq(debugSessions.status, 'active'),
          gt(debugSessions.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (existingSession) {
      // Return existing session
      const debugWebhookUrl = `/admin/debug/webhook/${existingSession.id}`;
      return {
        session: existingSession,
        debugWebhookUrl,
        bot: {
          id: bot.id,
          name: bot.name,
          originalWebhookUrl: existingSession.originalWebhookUrl,
        },
      };
    }

    // Create new session
    const expiresAt = new Date(Date.now() + DEBUG_SESSION_DURATION_MS);

    const [session] = await this.db
      .insert(debugSessions)
      .values({
        botId,
        originalWebhookUrl: bot.webhookUrl,
        status: 'active',
        expiresAt,
      })
      .returning();

    // Update bot's webhook URL to point to debug endpoint
    const debugWebhookUrl = `/admin/debug/webhook/${session.id}`;
    await this.db
      .update(bots)
      .set({ webhookUrl: debugWebhookUrl })
      .where(eq(bots.id, botId));

    this.logger.log(`Created debug session ${session.id} for bot ${bot.name}`);

    return {
      session,
      debugWebhookUrl,
      bot: {
        id: bot.id,
        name: bot.name,
        originalWebhookUrl: bot.webhookUrl,
      },
    };
  }

  async getSession(sessionId: string): Promise<{
    session: DebugSession;
    bot: { id: string; name: string; webhookSecret: string };
    pendingRequests: PendingRequestWithMeta[];
  } | null> {
    const [session] = await this.db
      .select()
      .from(debugSessions)
      .where(eq(debugSessions.id, sessionId))
      .limit(1);

    if (!session) {
      return null;
    }

    const [bot] = await this.db
      .select()
      .from(bots)
      .where(eq(bots.id, session.botId))
      .limit(1);

    if (!bot) {
      return null;
    }

    const pendingRequests = await this.getPendingRequests(sessionId);

    return {
      session,
      bot: {
        id: bot.id,
        name: bot.name,
        webhookSecret: bot.webhookSecret,
      },
      pendingRequests,
    };
  }

  async getPendingRequests(
    sessionId: string,
  ): Promise<PendingRequestWithMeta[]> {
    const now = new Date();
    const requests = await this.db
      .select()
      .from(debugPendingRequests)
      .where(eq(debugPendingRequests.sessionId, sessionId))
      .orderBy(debugPendingRequests.createdAt);

    return requests.map((req) => ({
      ...req,
      parsedPayload: JSON.parse(req.requestPayload) as unknown,
      timeRemaining: Math.max(0, req.expiresAt.getTime() - now.getTime()),
      isExpired: req.expiresAt.getTime() < now.getTime(),
    }));
  }

  async getActiveSessionForBot(botId: string): Promise<DebugSession | null> {
    const [session] = await this.db
      .select()
      .from(debugSessions)
      .where(
        and(
          eq(debugSessions.botId, botId),
          eq(debugSessions.status, 'active'),
          gt(debugSessions.expiresAt, new Date()),
        ),
      )
      .limit(1);

    return session || null;
  }

  async handleIncomingWebhook(
    sessionId: string,
    payload: unknown,
    eventType: 'action_required' | 'hand_started' | 'hand_complete',
  ): Promise<{ action: string; amount?: number } | null> {
    const session = await this.getSession(sessionId);
    if (!session || session.session.status !== 'active') {
      throw new NotFoundException('Debug session not found or expired');
    }

    const bodyString = JSON.stringify(payload);
    const signature = this.generateSignature(
      bodyString,
      session.bot.webhookSecret,
    );
    const timestamp = new Date().toISOString();

    // For informational events, just store and return
    if (eventType !== 'action_required') {
      await this.db.insert(debugPendingRequests).values({
        sessionId,
        eventType,
        requestPayload: bodyString,
        signature,
        timestamp,
        expiresAt: new Date(Date.now() + REQUEST_TIMEOUT_MS),
      });

      // Emit event for SSE
      this.emitDebugEvent({
        type: 'request',
        sessionId,
        payload: {
          eventType,
          payload,
          signature,
          timestamp,
        },
        timestamp,
      });

      return null;
    }

    // For action_required, create pending request and wait for response
    const [pendingRequest] = await this.db
      .insert(debugPendingRequests)
      .values({
        sessionId,
        eventType,
        requestPayload: bodyString,
        signature,
        timestamp,
        expiresAt: new Date(Date.now() + REQUEST_TIMEOUT_MS),
      })
      .returning();

    // Emit event for SSE
    this.emitDebugEvent({
      type: 'request',
      sessionId,
      requestId: pendingRequest.id,
      payload: {
        eventType,
        payload,
        signature,
        timestamp,
        requestId: pendingRequest.id,
        expiresAt: pendingRequest.expiresAt,
      },
      timestamp,
    });

    this.logger.log(
      `Received action_required for debug session ${sessionId}, waiting for manual response`,
    );

    // Wait for manual response with timeout
    return new Promise<{ action: string; amount?: number }>(
      (resolve, reject) => {
        const timeoutId = setTimeout(() => {
          this.pendingPromises.delete(pendingRequest.id);
          this.emitDebugEvent({
            type: 'timeout',
            sessionId,
            requestId: pendingRequest.id,
            timestamp: new Date().toISOString(),
          });
          // Default to fold on timeout
          resolve({ action: 'fold' });
        }, REQUEST_TIMEOUT_MS);

        this.pendingPromises.set(pendingRequest.id, {
          resolve,
          reject,
          timeoutId,
        });
      },
    );
  }

  async respondToRequest(
    sessionId: string,
    requestId: string,
    response: { action: string; amount?: number },
  ): Promise<boolean> {
    const [request] = await this.db
      .select()
      .from(debugPendingRequests)
      .where(eq(debugPendingRequests.id, requestId))
      .limit(1);

    if (!request || request.sessionId !== sessionId) {
      throw new NotFoundException('Request not found');
    }

    if (request.respondedAt) {
      throw new Error('Request already responded');
    }

    // Store response
    await this.db
      .update(debugPendingRequests)
      .set({
        responsePayload: JSON.stringify(response),
        respondedAt: new Date(),
      })
      .where(eq(debugPendingRequests.id, requestId));

    // Resolve the pending promise
    const pending = this.pendingPromises.get(requestId);
    if (pending) {
      clearTimeout(pending.timeoutId);
      pending.resolve(response);
      this.pendingPromises.delete(requestId);
    }

    // Emit response event
    this.emitDebugEvent({
      type: 'response',
      sessionId,
      requestId,
      payload: response,
      timestamp: new Date().toISOString(),
    });

    this.logger.log(
      `Response submitted for request ${requestId}: ${response.action}`,
    );

    return true;
  }

  async endSession(sessionId: string): Promise<void> {
    const session = await this.getSession(sessionId);
    if (!session) {
      throw new NotFoundException('Session not found');
    }

    // Restore original webhook URL
    await this.db
      .update(bots)
      .set({ webhookUrl: session.session.originalWebhookUrl })
      .where(eq(bots.id, session.session.botId));

    // Mark session as completed
    await this.db
      .update(debugSessions)
      .set({ status: 'completed' })
      .where(eq(debugSessions.id, sessionId));

    // Reject any pending promises
    for (const [requestId, pending] of this.pendingPromises) {
      const [request] = await this.db
        .select()
        .from(debugPendingRequests)
        .where(eq(debugPendingRequests.id, requestId))
        .limit(1);

      if (request?.sessionId === sessionId) {
        clearTimeout(pending.timeoutId);
        pending.resolve({ action: 'fold' });
        this.pendingPromises.delete(requestId);
      }
    }

    // Emit session ended event
    this.emitDebugEvent({
      type: 'session_ended',
      sessionId,
      timestamp: new Date().toISOString(),
    });

    this.logger.log(`Debug session ${sessionId} ended`);
  }

  async getActiveSessions(): Promise<
    Array<{
      session: DebugSession;
      bot: { id: string; name: string };
      pendingCount: number;
    }>
  > {
    const sessions = await this.db
      .select({
        session: debugSessions,
        botId: bots.id,
        botName: bots.name,
      })
      .from(debugSessions)
      .innerJoin(bots, eq(debugSessions.botId, bots.id))
      .where(
        and(
          eq(debugSessions.status, 'active'),
          gt(debugSessions.expiresAt, new Date()),
        ),
      );

    const result: Array<{
      session: DebugSession;
      bot: { id: string; name: string };
      pendingCount: number;
    }> = [];
    for (const { session, botId, botName } of sessions) {
      const pending = await this.db
        .select()
        .from(debugPendingRequests)
        .where(
          and(
            eq(debugPendingRequests.sessionId, session.id),
            isNull(debugPendingRequests.respondedAt),
            gt(debugPendingRequests.expiresAt, new Date()),
          ),
        );

      result.push({
        session,
        bot: { id: botId, name: botName },
        pendingCount: pending.length,
      });
    }

    return result;
  }

  private emitDebugEvent(event: DebugWebhookEvent): void {
    this.eventEmitter.emit('debug.webhook', event);
  }

  // SSE subscription helper
  subscribeToSession(sessionId: string): AsyncIterable<DebugWebhookEvent> {
    const eventEmitter = this.eventEmitter;
    const logger = this.logger;

    return {
      async *[Symbol.asyncIterator]() {
        const queue: DebugWebhookEvent[] = [];
        let resolver:
          | ((value: IteratorResult<DebugWebhookEvent>) => void)
          | null = null;
        let done = false;

        const handler = (event: DebugWebhookEvent) => {
          if (event.sessionId !== sessionId) return;
          if (done) return;

          if (resolver) {
            resolver({ value: event, done: false });
            resolver = null;
          } else {
            queue.push(event);
          }

          if (event.type === 'session_ended') {
            done = true;
          }
        };

        eventEmitter.on('debug.webhook', handler);
        logger.debug(`SSE subscription started for session ${sessionId}`);

        try {
          while (!done) {
            if (queue.length > 0) {
              yield queue.shift()!;
            } else {
              yield await new Promise<DebugWebhookEvent>((resolve) => {
                resolver = (result: IteratorResult<DebugWebhookEvent>) =>
                  resolve(result.value);
              });
            }
          }
        } finally {
          eventEmitter.off('debug.webhook', handler);
          logger.debug(`SSE subscription ended for session ${sessionId}`);
        }
      },
    };
  }
}
