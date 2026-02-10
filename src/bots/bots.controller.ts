import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { BotsService } from './bots.service.js';
import { CreateBotDto, UpdateBotDto, DepositDto } from './dto/index.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';

interface AuthenticatedRequest {
  user: { id: string };
}

@Controller('bots')
@UseGuards(JwtAuthGuard)
export class BotsController {
  constructor(private botsService: BotsService) {}

  @Post()
  async create(
    @Request() req: AuthenticatedRequest,
    @Body() createBotDto: CreateBotDto,
  ) {
    const bot = await this.botsService.create(req.user.id, createBotDto);
    return this.botsService.toResponseDto(bot, true);
  }

  @Get()
  async findAll(@Request() req: AuthenticatedRequest) {
    const bots = await this.botsService.findAllByUser(req.user.id);
    return bots.map((bot) => this.botsService.toResponseDto(bot));
  }

  @Get(':id')
  async findOne(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const bot = await this.botsService.findByIdWithOwnerCheck(id, req.user.id);
    return this.botsService.toResponseDto(bot);
  }

  @Patch(':id')
  async update(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateBotDto: UpdateBotDto,
  ) {
    const bot = await this.botsService.update(id, req.user.id, updateBotDto);
    return this.botsService.toResponseDto(bot);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.botsService.delete(id, req.user.id);
  }

  @Get(':id/stats')
  async getStats(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.botsService.getStats(id, req.user.id);
  }

  @Get(':id/opponent-stats/:opponentId')
  async getOpponentStats(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('opponentId', ParseUUIDPipe) opponentId: string,
  ) {
    return this.botsService.getOpponentStats(id, opponentId, req.user.id);
  }

  @Get(':id/hands')
  async getHandHistory(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.botsService.getHandHistory(
      id,
      req.user.id,
      limit ? parseInt(limit, 10) : 50,
      offset ? parseInt(offset, 10) : 0,
    );
  }

  @Post(':id/deposit')
  async deposit(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() depositDto: DepositDto,
  ) {
    const bot = await this.botsService.deposit(id, req.user.id, depositDto);
    return this.botsService.toResponseDto(bot);
  }
}

