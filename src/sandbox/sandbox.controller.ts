import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  ParseUUIDPipe,
  ParseIntPipe,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBody } from '@nestjs/swagger';
import { SandboxService, SandboxSettings } from './sandbox.service.js';
import { LeaderboardService } from './leaderboard.service.js';
import type { LeaderboardMetric, TimePeriod } from './leaderboard.service.js';

@ApiTags('sandbox')
@Controller('api/sandbox')
export class SandboxController {
  constructor(
    private sandboxService: SandboxService,
    private leaderboardService: LeaderboardService,
  ) {}

  // ============================================
  // AUTO-PLAY / SESSION MANAGEMENT
  // ============================================

  @Post('sessions/start/:tableId')
  @ApiOperation({ summary: 'Start an auto-play sandbox session' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        handsToPlay: {
          type: 'number',
          description: 'Number of hands to play (null for unlimited)',
        },
        delayBetweenHands: {
          type: 'number',
          description: 'Delay in ms between hands (0 for instant)',
        },
        autoRebuy: {
          type: 'boolean',
          description: 'Auto-rebuy when a bot busts',
        },
        rebuyAmount: {
          type: 'number',
          description: 'Rebuy amount (null for max buy-in)',
        },
        stopOnBust: {
          type: 'boolean',
          description: 'Stop session if any bot busts',
        },
        webhookTimeoutMs: {
          type: 'number',
          description: 'Webhook timeout in ms',
        },
      },
    },
  })
  async startSession(
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Body() settings: Partial<SandboxSettings>,
  ) {
    return this.sandboxService.startSession(tableId, settings);
  }

  @Delete('sessions/:sessionId')
  @ApiOperation({ summary: 'Stop a running sandbox session' })
  stopSession(@Param('sessionId') sessionId: string) {
    const session = this.sandboxService.stopSession(sessionId);
    if (!session) {
      throw new BadRequestException('Session not found');
    }
    return session;
  }

  @Get('sessions/:sessionId')
  @ApiOperation({ summary: 'Get session status and progress' })
  getSession(@Param('sessionId') sessionId: string) {
    const session = this.sandboxService.getSession(sessionId);
    if (!session) {
      throw new BadRequestException('Session not found');
    }
    return session;
  }

  @Get('sessions/:sessionId/results')
  @ApiOperation({ summary: 'Get session results with bot statistics' })
  async getSessionResults(@Param('sessionId') sessionId: string) {
    const results = await this.sandboxService.getSessionResults(sessionId);
    if (!results) {
      throw new BadRequestException('Session not found');
    }
    return results;
  }

  @Get('sessions')
  @ApiOperation({ summary: 'Get all active sandbox sessions' })
  getActiveSessions() {
    return this.sandboxService.getActiveSessions();
  }

  @Get('sessions/history')
  @ApiOperation({ summary: 'Get historical sessions' })
  getSessionHistory(@Query('limit', ParseIntPipe) limit: number = 20) {
    return this.sandboxService.getSessionHistory(limit);
  }

  // ============================================
  // QUICK MATCH
  // ============================================

  @Post('quick-match')
  @ApiOperation({ summary: 'Start a quick heads-up match between two bots' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['bot1Id', 'bot2Id'],
      properties: {
        bot1Id: { type: 'string', format: 'uuid' },
        bot2Id: { type: 'string', format: 'uuid' },
        handsToPlay: { type: 'number', default: 100 },
        delayBetweenHands: { type: 'number', default: 500 },
      },
    },
  })
  async quickMatch(
    @Body()
    body: {
      bot1Id: string;
      bot2Id: string;
      handsToPlay?: number;
      delayBetweenHands?: number;
    },
  ) {
    return this.sandboxService.quickMatch(
      body.bot1Id,
      body.bot2Id,
      body.handsToPlay ?? 100,
      { delayBetweenHands: body.delayBetweenHands ?? 500 },
    );
  }

  // ============================================
  // STATS MANAGEMENT
  // ============================================

  @Post('reset-stats')
  @ApiOperation({ summary: 'Reset statistics for specific bots' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['botIds'],
      properties: {
        botIds: { type: 'array', items: { type: 'string', format: 'uuid' } },
      },
    },
  })
  async resetStats(@Body() body: { botIds: string[] }) {
    await this.sandboxService.resetBotStats(body.botIds);
    return {
      success: true,
      message: `Reset stats for ${body.botIds.length} bots`,
    };
  }

  // ============================================
  // LEADERBOARD
  // ============================================

  @Get('leaderboard')
  @ApiOperation({ summary: 'Get bot leaderboard' })
  @ApiQuery({
    name: 'metric',
    enum: [
      'bbPer100',
      'handsPlayed',
      'handsWon',
      'winRate',
      'totalWinnings',
      'vpip',
      'pfr',
      'aggressionFactor',
    ],
    required: false,
  })
  @ApiQuery({
    name: 'period',
    enum: ['all', '24h', '7d', '30d'],
    required: false,
  })
  @ApiQuery({ name: 'limit', type: 'number', required: false })
  @ApiQuery({ name: 'offset', type: 'number', required: false })
  @ApiQuery({ name: 'minHands', type: 'number', required: false })
  @ApiQuery({ name: 'ascending', type: 'boolean', required: false })
  async getLeaderboard(
    @Query('metric') metric?: LeaderboardMetric,
    @Query('period') period?: TimePeriod,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('minHands') minHands?: string,
    @Query('ascending') ascending?: string,
  ) {
    return this.leaderboardService.getLeaderboard({
      metric,
      period,
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
      minHands: minHands ? parseInt(minHands, 10) : undefined,
      ascending: ascending === 'true',
    });
  }

  @Get('leaderboard/top-performers')
  @ApiOperation({ summary: 'Get top performers in various categories' })
  async getTopPerformers() {
    return this.leaderboardService.getTopPerformers();
  }

  @Get('leaderboard/global-stats')
  @ApiOperation({ summary: 'Get global statistics across all bots' })
  async getGlobalStats() {
    return this.leaderboardService.getGlobalStats();
  }

  @Get('leaderboard/head-to-head/:bot1Id/:bot2Id')
  @ApiOperation({ summary: 'Get head-to-head statistics between two bots' })
  async getHeadToHead(
    @Param('bot1Id', ParseUUIDPipe) bot1Id: string,
    @Param('bot2Id', ParseUUIDPipe) bot2Id: string,
  ) {
    return this.leaderboardService.getHeadToHead(bot1Id, bot2Id);
  }

  @Get('leaderboard/bot/:botId/history')
  @ApiOperation({ summary: 'Get performance history for a bot' })
  @ApiQuery({ name: 'days', type: 'number', required: false })
  async getBotHistory(
    @Param('botId', ParseUUIDPipe) botId: string,
    @Query('days') days?: string,
  ) {
    const result = await this.leaderboardService.getBotPerformanceHistory(
      botId,
      days ? parseInt(days, 10) : 30,
    );
    if (!result) {
      throw new BadRequestException('Bot not found');
    }
    return result;
  }
}
