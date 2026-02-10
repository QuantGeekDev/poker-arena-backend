import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
  Request,
  ParseUUIDPipe,
} from '@nestjs/common';
import { HandReplayService } from './hand-replay.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';

interface AuthenticatedRequest {
  user: { id: string };
}

@Controller('hands')
export class HandReplayController {
  constructor(private handReplayService: HandReplayService) {}

  /**
   * Get a full street-by-street replay of a hand.
   * Requires authentication. Hole cards are only shown for
   * bots owned by the requesting user or bots that showed at showdown.
   */
  @Get(':id/replay')
  @UseGuards(JwtAuthGuard)
  async getHandReplay(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) handId: string,
  ) {
    return this.handReplayService.getHandReplay(handId, req.user.id);
  }

  /**
   * Get a quick summary of a hand (no detailed actions).
   * Public endpoint - does not require authentication.
   */
  @Get(':id/summary')
  async getHandSummary(@Param('id', ParseUUIDPipe) handId: string) {
    return this.handReplayService.getHandSummary(handId);
  }

  /**
   * Get the most recent hands for a table.
   * Public endpoint - returns summaries without hole cards.
   */
  @Get('table/:tableId/recent')
  async getRecentTableHands(
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Query('limit') limit?: string,
  ) {
    return this.handReplayService.getRecentTableHands(
      tableId,
      limit ? parseInt(limit, 10) : 20,
    );
  }
}
