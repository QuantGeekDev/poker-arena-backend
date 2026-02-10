import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Request,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { TablesService } from './tables.service.js';
import { GameOrchestratorService } from './game-orchestrator.service.js';
import {
  CreateTableDto,
  JoinTableDto,
  LeaveTableDto,
  SubmitActionDto,
} from './dto/index.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';

interface AuthenticatedRequest {
  user: { id: string };
}

@Controller('tables')
export class TablesController {
  constructor(
    private tablesService: TablesService,
    private gameOrchestrator: GameOrchestratorService,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  async create(@Body() createTableDto: CreateTableDto) {
    const table = await this.tablesService.create(createTableDto);
    return {
      id: table.id,
      name: table.name,
      smallBlind: table.smallBlind,
      bigBlind: table.bigBlind,
      minBuyIn: table.minBuyIn,
      maxBuyIn: table.maxBuyIn,
      maxPlayers: table.maxPlayers,
      status: table.status,
      seats: [],
      createdAt: table.createdAt,
    };
  }

  @Get()
  async findAll() {
    const tables = await this.tablesService.findAll();
    return tables.map((t) => ({
      id: t.id,
      name: t.name,
      smallBlind: t.smallBlind,
      bigBlind: t.bigBlind,
      status: t.status,
      maxPlayers: t.maxPlayers,
      createdAt: t.createdAt,
    }));
  }

  @Get(':id')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.tablesService.getTableWithSeats(id);
  }

  @Post(':id/join')
  @UseGuards(JwtAuthGuard)
  async join(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() joinDto: JoinTableDto,
  ) {
    return this.tablesService.join(id, req.user.id, joinDto);
  }

  @Post(':id/leave')
  @UseGuards(JwtAuthGuard)
  async leave(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() leaveDto: LeaveTableDto,
  ) {
    return this.tablesService.leave(id, req.user.id, leaveDto);
  }

  @Post(':id/start')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async start(@Param('id', ParseUUIDPipe) id: string) {
    const gameState = await this.gameOrchestrator.startGame(id);
    return {
      success: true,
      handId: gameState.handId,
      handNumber: gameState.handNumber,
      buttonSeat: gameState.buttonSeat,
      playersCount: gameState.players.length,
    };
  }

  @Get(':id/state/:botId')
  @UseGuards(JwtAuthGuard)
  async getGameState(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) tableId: string,
    @Param('botId', ParseUUIDPipe) botId: string,
  ) {
    const state = await this.gameOrchestrator.getGameStateForBot(
      tableId,
      botId,
      req.user.id,
    );

    if (!state) {
      return {
        message: 'No active hand or bot not in this hand',
      };
    }

    return state;
  }

  @Post(':id/action')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async submitAction(
    @Param('id', ParseUUIDPipe) tableId: string,
    @Body() actionDto: SubmitActionDto,
  ) {
    return this.gameOrchestrator.processManualAction(
      tableId,
      actionDto.botId,
      actionDto.action,
      actionDto.amount,
    );
  }
}

