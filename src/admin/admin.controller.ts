import {
  Controller,
  Get,
  Post,
  Delete,
  Patch,
  Param,
  Query,
  ParseUUIDPipe,
  Body,
} from '@nestjs/common';
import { AdminService } from './admin.service.js';
import { GameOrchestratorService } from '../tables/game-orchestrator.service.js';
import { BotsService } from '../bots/bots.service.js';
import { UsersService } from '../users/users.service.js';

// DTOs for admin operations
interface CreateTableDto {
  name: string;
  smallBlind: number;
  bigBlind: number;
  minBuyIn: number;
  maxBuyIn: number;
  maxPlayers?: number;
}

interface CreateBotDto {
  userId: string;
  name: string;
  webhookUrl: string;
}

interface UpdateBotDto {
  name?: string;
  webhookUrl?: string;
  isActive?: boolean;
}

interface JoinTableDto {
  botId: string;
  buyIn: number;
  seatNumber?: number;
}

interface DepositDto {
  amount: number;
}

@Controller('admin')
export class AdminController {
  constructor(
    private adminService: AdminService,
    private gameOrchestrator: GameOrchestratorService,
    private botsService: BotsService,
    private usersService: UsersService,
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

  @Get('bots/available')
  async getAvailableBots() {
    return this.adminService.getAvailableBots();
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

  // ============================================
  // TABLE MANAGEMENT
  // ============================================

  @Post('tables')
  async createTable(@Body() dto: CreateTableDto) {
    return this.adminService.createTable(dto);
  }

  @Delete('tables/:id')
  async deleteTable(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.deleteTable(id);
  }

  @Post('tables/:id/join')
  async joinTable(
    @Param('id', ParseUUIDPipe) tableId: string,
    @Body() dto: JoinTableDto,
  ) {
    return this.adminService.joinTable(
      tableId,
      dto.botId,
      dto.buyIn,
      dto.seatNumber,
    );
  }

  @Post('tables/:id/leave')
  async leaveTable(
    @Param('id', ParseUUIDPipe) tableId: string,
    @Body() body: { botId: string },
  ) {
    return this.adminService.leaveTable(tableId, body.botId);
  }

  @Post('tables/:id/start')
  async startGame(@Param('id', ParseUUIDPipe) tableId: string) {
    return this.gameOrchestrator.startGame(tableId);
  }

  @Post('tables/:id/stop')
  async stopGame(@Param('id', ParseUUIDPipe) tableId: string) {
    return this.adminService.stopGame(tableId);
  }

  // ============================================
  // BOT MANAGEMENT
  // ============================================

  @Post('bots')
  async createBot(@Body() dto: CreateBotDto) {
    return this.botsService.create(dto.userId, {
      name: dto.name,
      webhookUrl: dto.webhookUrl,
    });
  }

  @Patch('bots/:id')
  async updateBot(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBotDto,
  ) {
    return this.adminService.updateBot(id, dto);
  }

  @Delete('bots/:id')
  async deleteBot(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.deleteBot(id);
  }

  @Post('bots/:id/deposit')
  async depositToBot(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DepositDto,
  ) {
    return this.adminService.depositToBot(id, dto.amount);
  }

  @Post('bots/:id/toggle-active')
  async toggleBotActive(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.toggleBotActive(id);
  }

  // ============================================
  // USER MANAGEMENT
  // ============================================

  @Post('users')
  async createUser(
    @Body() body: { email: string; username: string; password: string },
  ) {
    return this.usersService.create({
      email: body.email,
      username: body.username,
      password: body.password,
    });
  }
}
