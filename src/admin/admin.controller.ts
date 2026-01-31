import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  ParseUUIDPipe,
  Body,
} from '@nestjs/common';
import { AdminService } from './admin.service.js';
import { GameOrchestratorService } from '../tables/game-orchestrator.service.js';

@Controller('admin')
export class AdminController {
  constructor(
    private adminService: AdminService,
    private gameOrchestrator: GameOrchestratorService,
  ) {}

  @Get('dashboard')
  async getDashboard() {
    return this.adminService.getDashboardStats();
  }

  @Get('tables')
  async getTables() {
    return this.adminService.getAllTables();
  }

  @Get('tables/:id')
  async getTable(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.getTableDetail(id);
  }

  @Get('tables/:tableId/state/:botId')
  async getLiveGameState(
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Param('botId', ParseUUIDPipe) botId: string,
  ) {
    return this.adminService.getLiveGameState(tableId, botId);
  }

  @Post('tables/:tableId/action')
  async submitAction(
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Body()
    body: {
      botId: string;
      action: 'fold' | 'check' | 'call' | 'raise';
      amount?: number;
    },
  ) {
    return this.gameOrchestrator.processManualAction(
      tableId,
      body.botId,
      body.action,
      body.amount,
    );
  }

  @Get('hands')
  async getHands(
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('tableId') tableId?: string,
    @Query('botId') botId?: string,
  ) {
    return this.adminService.getHandHistory(
      limit ? parseInt(limit, 10) : 50,
      offset ? parseInt(offset, 10) : 0,
      tableId,
      botId,
    );
  }

  @Get('hands/:id')
  async getHand(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.getHandDetail(id);
  }

  @Get('webhooks')
  async getWebhooks(
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('botId') botId?: string,
    @Query('handId') handId?: string,
    @Query('status') status?: string,
  ) {
    return this.adminService.getWebhookLogs(
      limit ? parseInt(limit, 10) : 50,
      offset ? parseInt(offset, 10) : 0,
      botId,
      handId,
      status,
    );
  }

  @Get('webhooks/:id')
  async getWebhook(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.getWebhookLogDetail(id);
  }

  @Post('webhooks/:id/resend')
  async resendWebhook(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.resendWebhook(id);
  }

  @Get('bots')
  async getBots() {
    return this.adminService.getAllBots();
  }

  @Get('bots/:id')
  async getBot(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.getBotDetail(id);
  }

  @Get('users')
  async getUsers() {
    return this.adminService.getAllUsers();
  }

  @Get('events')
  async getEvents(
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('tableId') tableId?: string,
    @Query('handId') handId?: string,
  ) {
    return this.adminService.getGameEvents(
      limit ? parseInt(limit, 10) : 100,
      offset ? parseInt(offset, 10) : 0,
      tableId,
      handId,
    );
  }

  @Get('stats')
  async getAllBotStats() {
    return this.adminService.getAllBotStats();
  }

  @Get('stats/:botId')
  async getBotStats(@Param('botId', ParseUUIDPipe) botId: string) {
    return this.adminService.getBotDetailedStats(botId);
  }
}
