import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Sse,
  ParseUUIDPipe,
  NotFoundException,
  Logger,
  MessageEvent,
} from '@nestjs/common';
import { Observable, from, map, takeWhile } from 'rxjs';
import {
  DebugWebhookService,
  DebugWebhookEvent,
} from './debug-webhook.service.js';

@Controller('admin/debug')
export class DebugWebhookController {
  private readonly logger = new Logger(DebugWebhookController.name);

  constructor(private debugWebhookService: DebugWebhookService) {}

  @Post('sessions')
  async createSession(@Body() body: { botId: string }) {
    const result = await this.debugWebhookService.createSession(body.botId);
    return {
      sessionId: result.session.id,
      debugWebhookUrl: result.debugWebhookUrl,
      bot: result.bot,
      expiresAt: result.session.expiresAt,
      status: result.session.status,
    };
  }

  @Get('sessions')
  async getActiveSessions() {
    return this.debugWebhookService.getActiveSessions();
  }

  @Get('sessions/:sessionId')
  async getSession(@Param('sessionId', ParseUUIDPipe) sessionId: string) {
    const session = await this.debugWebhookService.getSession(sessionId);
    if (!session) {
      throw new NotFoundException('Session not found');
    }
    return {
      session: session.session,
      bot: {
        id: session.bot.id,
        name: session.bot.name,
      },
      pendingRequests: session.pendingRequests,
    };
  }

  @Delete('sessions/:sessionId')
  async endSession(@Param('sessionId', ParseUUIDPipe) sessionId: string) {
    await this.debugWebhookService.endSession(sessionId);
    return { success: true };
  }

  @Post('sessions/:sessionId/respond')
  async respondToRequest(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() body: { requestId: string; action: string; amount?: number },
  ) {
    const success = await this.debugWebhookService.respondToRequest(
      sessionId,
      body.requestId,
      { action: body.action, amount: body.amount },
    );
    return { success };
  }

  @Sse('sessions/:sessionId/events')
  subscribeToEvents(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ): Observable<MessageEvent> {
    this.logger.log(`SSE connection opened for session ${sessionId}`);

    const asyncIterable =
      this.debugWebhookService.subscribeToSession(sessionId);

    return from(asyncIterable).pipe(
      takeWhile((event) => event.type !== 'session_ended', true),
      map((event: DebugWebhookEvent) => ({
        data: event,
        type: event.type,
        id: `${event.sessionId}-${Date.now()}`,
      })),
    );
  }

  // Webhook receiver endpoint - this is where the game engine will send webhooks
  @Post('webhook/:sessionId')
  async receiveWebhook(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() payload: Record<string, unknown>,
  ) {
    const eventType = payload.event as
      | 'action_required'
      | 'hand_started'
      | 'hand_complete';

    if (
      !['action_required', 'hand_started', 'hand_complete'].includes(eventType)
    ) {
      this.logger.warn(`Unknown event type: ${eventType}`);
      return { status: 'ok' };
    }

    const response = await this.debugWebhookService.handleIncomingWebhook(
      sessionId,
      payload,
      eventType,
    );

    if (eventType === 'action_required') {
      // Return the response from manual input
      return response || { action: 'fold' };
    }

    // For informational events, just acknowledge
    return { status: 'ok' };
  }

  @Get('bot/:botId/session')
  async getSessionForBot(@Param('botId', ParseUUIDPipe) botId: string) {
    const session =
      await this.debugWebhookService.getActiveSessionForBot(botId);
    if (!session) {
      return { hasSession: false };
    }
    return {
      hasSession: true,
      sessionId: session.id,
      expiresAt: session.expiresAt,
      status: session.status,
    };
  }
}
