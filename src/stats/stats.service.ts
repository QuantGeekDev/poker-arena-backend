import { Injectable, Inject } from '@nestjs/common';
import { eq, and, sql, isNull } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.module.js';
import {
  botStats,
  handPlayers,
  hands,
  actions,
  tables,
  bots,
} from '../database/schema.js';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../database/schema.js';
import type { OpponentStats } from '../game/types.js';
import type {
  BotStatsDto,
  BotStatsSummaryDto,
} from '../bots/dto/bot-stats.dto.js';

type ActionRecord = typeof actions.$inferSelect;
type HandPlayerRecord = typeof handPlayers.$inferSelect;
type HandRecord = typeof hands.$inferSelect;
type TableRecord = typeof tables.$inferSelect;
type BotStatsRecord = typeof botStats.$inferSelect;

interface HandContext {
  hand: HandRecord;
  table: TableRecord;
  players: HandPlayerRecord[];
  allActions: ActionRecord[];
  preflopRaiser: string | null;
  preflopRaiseCount: number;
  buttonSeat: number;
  sbSeat: number;
  bbSeat: number;
}

interface PlayerHandStats {
  botId: string;
  vpip: boolean;
  pfr: boolean;
  limped: boolean;
  openRaised: boolean;
  hadOpenRaiseOpportunity: boolean;
  threeBet: boolean;
  hadThreeBetOpportunity: boolean;
  foldedToThreeBet: boolean;
  hadFoldToThreeBetOpportunity: boolean;
  calledThreeBet: boolean;
  fourBet: boolean;
  hadFourBetOpportunity: boolean;
  foldedToFourBet: boolean;
  hadFoldToFourBetOpportunity: boolean;
  attemptedSteal: boolean;
  hadStealOpportunity: boolean;
  foldedToSteal: boolean;
  hadFoldToStealOpportunity: boolean;
  defendedBlind: boolean;
  hadBlindDefendOpportunity: boolean;
  cbet: boolean;
  hadCbetOpportunity: boolean;
  foldedToCbet: boolean;
  hadFoldToCbetOpportunity: boolean;
  raisedCbet: boolean;
  calledCbet: boolean;
  turnCbet: boolean;
  hadTurnCbetOpportunity: boolean;
  foldedToTurnCbet: boolean;
  hadFoldToTurnCbetOpportunity: boolean;
  riverCbet: boolean;
  hadRiverCbetOpportunity: boolean;
  donkBet: boolean;
  hadDonkBetOpportunity: boolean;
  foldedToDonkBet: boolean;
  hadFoldToDonkBetOpportunity: boolean;
  checkRaised: boolean;
  hadCheckRaiseOpportunity: boolean;
  foldedToCheckRaise: boolean;
  hadFoldToCheckRaiseOpportunity: boolean;
  probeBet: boolean;
  hadProbeBetOpportunity: boolean;
  floated: boolean;
  hadFloatOpportunity: boolean;
  sawFlop: boolean;
  sawTurn: boolean;
  sawRiver: boolean;
  wentToShowdown: boolean;
  wonAtShowdown: boolean;
  wonWhenSawFlop: boolean;
  wentAllIn: boolean;
  wonAllIn: boolean;
  totalBets: number;
  totalRaises: number;
  totalCalls: number;
  totalFolds: number;
  totalChecks: number;
  preflopAggActions: number;
  preflopPassiveActions: number;
  flopAggActions: number;
  flopPassiveActions: number;
  turnAggActions: number;
  turnPassiveActions: number;
  riverAggActions: number;
  riverPassiveActions: number;
  totalBetAmount: number;
  totalRaiseAmount: number;
  potSizeAtBets: number;
  potSizeAtRaises: number;
  preflopRaiseAmount: number;
  profit: number;
  bbWon: number;
}

@Injectable()
export class StatsService {
  constructor(@Inject(DRIZZLE) private db: PostgresJsDatabase<typeof schema>) {}

  async updateStatsForHand(handId: string): Promise<void> {
    const [hand] = await this.db
      .select()
      .from(hands)
      .where(eq(hands.id, handId))
      .limit(1);

    if (!hand) return;

    const [table] = await this.db
      .select()
      .from(tables)
      .where(eq(tables.id, hand.tableId))
      .limit(1);

    if (!table) return;

    const players = await this.db
      .select()
      .from(handPlayers)
      .where(eq(handPlayers.handId, handId));

    const handActions = await this.db
      .select()
      .from(actions)
      .where(eq(actions.handId, handId))
      .orderBy(actions.sequence);

    const context = this.buildHandContext(hand, table, players, handActions);

    for (const player of players) {
      const playerStats = this.analyzePlayerHand(player, context);
      await this.updateBotStats(player.botId, null, playerStats);

      for (const opponent of players) {
        if (opponent.botId !== player.botId) {
          await this.updateBotStats(player.botId, opponent.botId, playerStats);
        }
      }
    }
  }

  private buildHandContext(
    hand: HandRecord,
    table: TableRecord,
    players: HandPlayerRecord[],
    allActions: ActionRecord[],
  ): HandContext {
    const preflopActions = allActions.filter((a) => a.street === 'preflop');
    const raiseActions = preflopActions.filter((a) =>
      ['raise', 'all_in', 'bet'].includes(a.actionType),
    );

    const buttonSeat = hand.buttonSeat;
    const playerCount = players.length;
    const sbSeat = (buttonSeat % playerCount) + 1;
    const bbSeat = ((buttonSeat + 1) % playerCount) + 1;

    return {
      hand,
      table,
      players,
      allActions,
      preflopRaiser: raiseActions.length > 0 ? raiseActions[0].botId : null,
      preflopRaiseCount: raiseActions.length,
      buttonSeat,
      sbSeat,
      bbSeat,
    };
  }

  private analyzePlayerHand(
    player: HandPlayerRecord,
    context: HandContext,
  ): PlayerHandStats {
    const { allActions, table, preflopRaiser } = context;
    const playerActions = allActions.filter((a) => a.botId === player.botId);

    const preflopActions = playerActions.filter((a) => a.street === 'preflop');
    const flopActions = playerActions.filter((a) => a.street === 'flop');
    const turnActions = playerActions.filter((a) => a.street === 'turn');
    const riverActions = playerActions.filter((a) => a.street === 'river');

    const allPreflopActions = allActions.filter((a) => a.street === 'preflop');
    const allFlopActions = allActions.filter((a) => a.street === 'flop');
    const allTurnActions = allActions.filter((a) => a.street === 'turn');
    const allRiverActions = allActions.filter((a) => a.street === 'river');

    const isAggressive = (type: string) =>
      ['bet', 'raise', 'all_in'].includes(type);
    const isPassive = (type: string) => ['call', 'check'].includes(type);

    // Basic action counts
    const totalBets = playerActions.filter(
      (a) => a.actionType === 'bet',
    ).length;
    const totalRaises = playerActions.filter((a) =>
      ['raise', 'all_in'].includes(a.actionType),
    ).length;
    const totalCalls = playerActions.filter(
      (a) => a.actionType === 'call',
    ).length;
    const totalFolds = playerActions.filter(
      (a) => a.actionType === 'fold',
    ).length;
    const totalChecks = playerActions.filter(
      (a) => a.actionType === 'check',
    ).length;

    // VPIP and PFR
    const vpip = preflopActions.some((a) =>
      ['call', 'bet', 'raise', 'all_in'].includes(a.actionType),
    );
    const pfr = preflopActions.some((a) =>
      ['bet', 'raise', 'all_in'].includes(a.actionType),
    );

    // Limp detection
    const firstPreflopAction = preflopActions[0];
    const limped =
      firstPreflopAction?.actionType === 'call' &&
      !allPreflopActions.some(
        (a) =>
          a.sequence < firstPreflopAction.sequence &&
          ['raise', 'all_in'].includes(a.actionType),
      );

    // Open raise detection
    const playerFirstAction = preflopActions[0];
    const actionsBeforePlayer = allPreflopActions.filter(
      (a) => playerFirstAction && a.sequence < playerFirstAction.sequence,
    );
    const hadOpenRaiseOpportunity =
      !actionsBeforePlayer.some((a) =>
        ['raise', 'all_in', 'call'].includes(a.actionType),
      ) && playerFirstAction !== undefined;
    const openRaised =
      hadOpenRaiseOpportunity &&
      ['raise', 'all_in'].includes(playerFirstAction?.actionType || '');

    // 3-bet detection
    const preflopRaises = allPreflopActions.filter((a) =>
      ['raise', 'all_in'].includes(a.actionType),
    );
    const hadThreeBetOpportunity =
      preflopRaises.length === 1 &&
      preflopRaises[0].botId !== player.botId &&
      preflopActions.some((a) => a.sequence > preflopRaises[0].sequence);
    const threeBet =
      hadThreeBetOpportunity &&
      preflopActions.some(
        (a) =>
          a.sequence > preflopRaises[0].sequence &&
          ['raise', 'all_in'].includes(a.actionType),
      );

    // Fold to 3-bet
    const playerRaised = preflopActions.some((a) =>
      ['raise', 'all_in'].includes(a.actionType),
    );
    const facedThreeBet =
      playerRaised &&
      preflopRaises.length >= 2 &&
      preflopRaises[1].botId !== player.botId;
    const hadFoldToThreeBetOpportunity = facedThreeBet;
    const foldedToThreeBet =
      hadFoldToThreeBetOpportunity &&
      preflopActions.some((a) => a.actionType === 'fold');

    // Call 3-bet
    const calledThreeBet =
      hadFoldToThreeBetOpportunity &&
      preflopActions.some(
        (a) =>
          a.actionType === 'call' &&
          a.sequence > (preflopRaises[1]?.sequence || 0),
      );

    // 4-bet detection
    const hadFourBetOpportunity =
      preflopRaises.length === 2 &&
      preflopRaises[1].botId !== player.botId &&
      preflopActions.some((a) => a.sequence > preflopRaises[1].sequence);
    const fourBet =
      hadFourBetOpportunity &&
      preflopActions.some(
        (a) =>
          a.sequence > preflopRaises[1].sequence &&
          ['raise', 'all_in'].includes(a.actionType),
      );

    // Fold to 4-bet
    const playerThreeBet =
      preflopRaises.length >= 2 && preflopRaises[1].botId === player.botId;
    const facedFourBet =
      playerThreeBet &&
      preflopRaises.length >= 3 &&
      preflopRaises[2].botId !== player.botId;
    const hadFoldToFourBetOpportunity = facedFourBet;
    const foldedToFourBet =
      hadFoldToFourBetOpportunity &&
      preflopActions.some((a) => a.actionType === 'fold');

    // Steal detection (BTN, CO, SB opening when folded to)
    const isStealPosition =
      player.seatNumber === context.buttonSeat ||
      player.seatNumber ===
        ((context.buttonSeat - 1 + context.players.length) %
          context.players.length) +
          1 ||
      player.seatNumber === context.sbSeat;
    const foldedToPlayer = !actionsBeforePlayer.some(
      (a) => a.actionType !== 'fold',
    );
    const hadStealOpportunity =
      isStealPosition && foldedToPlayer && playerFirstAction !== undefined;
    const attemptedSteal =
      hadStealOpportunity &&
      ['raise', 'all_in'].includes(playerFirstAction?.actionType || '');

    // Fold to steal
    const isBlindPosition =
      player.seatNumber === context.sbSeat ||
      player.seatNumber === context.bbSeat;
    const facedSteal =
      isBlindPosition &&
      preflopRaises.length === 1 &&
      preflopRaises[0].botId !== player.botId;
    const hadFoldToStealOpportunity = facedSteal;
    const foldedToSteal =
      hadFoldToStealOpportunity &&
      preflopActions.some((a) => a.actionType === 'fold');

    // Blind defend
    const hadBlindDefendOpportunity = facedSteal;
    const defendedBlind =
      hadBlindDefendOpportunity &&
      preflopActions.some((a) =>
        ['call', 'raise', 'all_in'].includes(a.actionType),
      );

    // C-bet detection
    const wasPreflopRaiser = preflopRaiser === player.botId;
    const sawFlop = flopActions.length > 0 || player.finalStatus !== 'folded';
    const hadCbetOpportunity =
      wasPreflopRaiser &&
      sawFlop &&
      allFlopActions.length > 0 &&
      allFlopActions[0].botId === player.botId;
    const cbet =
      hadCbetOpportunity &&
      flopActions.some((a) =>
        ['bet', 'raise', 'all_in'].includes(a.actionType),
      );

    // Fold to C-bet
    const facedCbet =
      !wasPreflopRaiser &&
      sawFlop &&
      allFlopActions.some(
        (a) =>
          a.botId === preflopRaiser &&
          ['bet', 'raise', 'all_in'].includes(a.actionType),
      );
    const hadFoldToCbetOpportunity = facedCbet;
    const foldedToCbet =
      hadFoldToCbetOpportunity &&
      flopActions.some((a) => a.actionType === 'fold');

    // Raise C-bet
    const raisedCbet =
      hadFoldToCbetOpportunity &&
      flopActions.some((a) => ['raise', 'all_in'].includes(a.actionType));

    // Call C-bet
    const calledCbet =
      hadFoldToCbetOpportunity &&
      flopActions.some((a) => a.actionType === 'call');

    // Turn C-bet
    const sawTurn =
      turnActions.length > 0 || (sawFlop && player.finalStatus !== 'folded');
    const cbetOnFlop =
      wasPreflopRaiser &&
      allFlopActions.some(
        (a) =>
          a.botId === player.botId &&
          ['bet', 'raise', 'all_in'].includes(a.actionType),
      );
    const hadTurnCbetOpportunity =
      cbetOnFlop &&
      sawTurn &&
      allTurnActions.length > 0 &&
      allTurnActions[0].botId === player.botId;
    const turnCbet =
      hadTurnCbetOpportunity &&
      turnActions.some((a) =>
        ['bet', 'raise', 'all_in'].includes(a.actionType),
      );

    // Fold to turn C-bet
    const facedTurnCbet =
      !wasPreflopRaiser &&
      sawTurn &&
      allTurnActions.some(
        (a) =>
          a.botId === preflopRaiser &&
          ['bet', 'raise', 'all_in'].includes(a.actionType),
      );
    const hadFoldToTurnCbetOpportunity = facedTurnCbet;
    const foldedToTurnCbet =
      hadFoldToTurnCbetOpportunity &&
      turnActions.some((a) => a.actionType === 'fold');

    // River C-bet
    const sawRiver =
      riverActions.length > 0 || (sawTurn && player.finalStatus !== 'folded');
    const cbetOnTurn =
      wasPreflopRaiser &&
      allTurnActions.some(
        (a) =>
          a.botId === player.botId &&
          ['bet', 'raise', 'all_in'].includes(a.actionType),
      );
    const hadRiverCbetOpportunity =
      cbetOnTurn &&
      sawRiver &&
      allRiverActions.length > 0 &&
      allRiverActions[0].botId === player.botId;
    const riverCbet =
      hadRiverCbetOpportunity &&
      riverActions.some((a) =>
        ['bet', 'raise', 'all_in'].includes(a.actionType),
      );

    // Donk bet detection
    const hadDonkBetOpportunity =
      !wasPreflopRaiser &&
      sawFlop &&
      allFlopActions.length > 0 &&
      allFlopActions[0].botId === player.botId;
    const donkBet =
      hadDonkBetOpportunity &&
      flopActions.some((a) =>
        ['bet', 'raise', 'all_in'].includes(a.actionType),
      );

    // Fold to donk bet
    const facedDonkBet =
      wasPreflopRaiser &&
      sawFlop &&
      allFlopActions.length > 0 &&
      allFlopActions[0].botId !== player.botId &&
      ['bet', 'raise', 'all_in'].includes(allFlopActions[0].actionType);
    const hadFoldToDonkBetOpportunity = facedDonkBet;
    const foldedToDonkBet =
      hadFoldToDonkBetOpportunity &&
      flopActions.some((a) => a.actionType === 'fold');

    // Check-raise detection
    const playerCheckedFirst = (
      streetActions: ActionRecord[],
      _allStreetActions: ActionRecord[],
    ) => {
      const firstAction = streetActions[0];
      return firstAction?.actionType === 'check';
    };
    const raisedAfterCheck = (
      streetActions: ActionRecord[],
      _allStreetActions: ActionRecord[],
    ) => {
      const checkAction = streetActions.find((a) => a.actionType === 'check');
      if (!checkAction) return false;
      return streetActions.some(
        (a) =>
          a.sequence > checkAction.sequence &&
          ['raise', 'all_in'].includes(a.actionType),
      );
    };

    const hadCheckRaiseOpportunity =
      (playerCheckedFirst(flopActions, allFlopActions) &&
        allFlopActions.some(
          (a) =>
            a.botId !== player.botId &&
            ['bet', 'raise', 'all_in'].includes(a.actionType),
        )) ||
      (playerCheckedFirst(turnActions, allTurnActions) &&
        allTurnActions.some(
          (a) =>
            a.botId !== player.botId &&
            ['bet', 'raise', 'all_in'].includes(a.actionType),
        )) ||
      (playerCheckedFirst(riverActions, allRiverActions) &&
        allRiverActions.some(
          (a) =>
            a.botId !== player.botId &&
            ['bet', 'raise', 'all_in'].includes(a.actionType),
        ));

    const checkRaised =
      raisedAfterCheck(flopActions, allFlopActions) ||
      raisedAfterCheck(turnActions, allTurnActions) ||
      raisedAfterCheck(riverActions, allRiverActions);

    // Fold to check-raise
    const facedCheckRaise = (
      streetActions: ActionRecord[],
      allStreetActions: ActionRecord[],
    ) => {
      const playerBet = streetActions.find((a) =>
        ['bet', 'raise', 'all_in'].includes(a.actionType),
      );
      if (!playerBet) return false;
      const opponentCheckRaise = allStreetActions.find(
        (a) =>
          a.botId !== player.botId &&
          a.sequence > playerBet.sequence &&
          ['raise', 'all_in'].includes(a.actionType),
      );
      return !!opponentCheckRaise;
    };

    const hadFoldToCheckRaiseOpportunity =
      facedCheckRaise(flopActions, allFlopActions) ||
      facedCheckRaise(turnActions, allTurnActions) ||
      facedCheckRaise(riverActions, allRiverActions);

    const foldedToCheckRaise =
      hadFoldToCheckRaiseOpportunity &&
      playerActions.some((a) => a.actionType === 'fold');

    // Probe bet detection
    const pfrChecked =
      wasPreflopRaiser === false &&
      preflopRaiser !== null &&
      allFlopActions.some(
        (a) => a.botId === preflopRaiser && a.actionType === 'check',
      );
    const hadProbeBetOpportunity =
      pfrChecked && sawFlop && flopActions.some((a) => a.sequence > 0);
    const probeBet =
      hadProbeBetOpportunity &&
      flopActions.some((a) =>
        ['bet', 'raise', 'all_in'].includes(a.actionType),
      );

    // Float detection
    const calledFlopBet =
      flopActions.some((a) => a.actionType === 'call') &&
      allFlopActions.some(
        (a) =>
          a.botId !== player.botId &&
          ['bet', 'raise', 'all_in'].includes(a.actionType),
      );
    const opponentCheckedTurn =
      sawTurn &&
      allTurnActions.length > 0 &&
      allTurnActions.some(
        (a) => a.botId !== player.botId && a.actionType === 'check',
      );
    const hadFloatOpportunity = calledFlopBet && opponentCheckedTurn;
    const floated =
      hadFloatOpportunity &&
      turnActions.some((a) =>
        ['bet', 'raise', 'all_in'].includes(a.actionType),
      );

    // Showdown stats
    const wentToShowdown =
      player.finalStatus === 'showed' || player.finalStatus === 'won';
    const wonAtShowdown = player.finalStatus === 'won';
    const wonWhenSawFlop = sawFlop && (player.winnings || 0) > 0;

    // All-in stats
    const wentAllIn = playerActions.some((a) => a.actionType === 'all_in');
    const wonAllIn = wentAllIn && (player.winnings || 0) > 0;

    // Street-specific aggression
    const countAgg = (acts: ActionRecord[]) =>
      acts.filter((a) => isAggressive(a.actionType)).length;
    const countPassive = (acts: ActionRecord[]) =>
      acts.filter((a) => isPassive(a.actionType)).length;

    // Sizing calculations
    let totalBetAmount = 0;
    let totalRaiseAmount = 0;
    let potSizeAtBets = 0;
    let potSizeAtRaises = 0;
    let preflopRaiseAmount = 0;

    for (const action of playerActions) {
      if (action.actionType === 'bet' && action.amount) {
        totalBetAmount += action.amount;
        potSizeAtBets += 1;
      }
      if (['raise', 'all_in'].includes(action.actionType) && action.amount) {
        totalRaiseAmount += action.amount;
        potSizeAtRaises += 1;
        if (action.street === 'preflop') {
          preflopRaiseAmount = action.amount;
        }
      }
    }

    const profit = (player.winnings || 0) - (player.totalInvested || 0);
    const bbWon = profit / table.bigBlind;

    return {
      botId: player.botId,
      vpip,
      pfr,
      limped,
      openRaised,
      hadOpenRaiseOpportunity,
      threeBet,
      hadThreeBetOpportunity,
      foldedToThreeBet,
      hadFoldToThreeBetOpportunity,
      calledThreeBet,
      fourBet,
      hadFourBetOpportunity,
      foldedToFourBet,
      hadFoldToFourBetOpportunity,
      attemptedSteal,
      hadStealOpportunity,
      foldedToSteal,
      hadFoldToStealOpportunity,
      defendedBlind,
      hadBlindDefendOpportunity,
      cbet,
      hadCbetOpportunity,
      foldedToCbet,
      hadFoldToCbetOpportunity,
      raisedCbet,
      calledCbet,
      turnCbet,
      hadTurnCbetOpportunity,
      foldedToTurnCbet,
      hadFoldToTurnCbetOpportunity,
      riverCbet,
      hadRiverCbetOpportunity,
      donkBet,
      hadDonkBetOpportunity,
      foldedToDonkBet,
      hadFoldToDonkBetOpportunity,
      checkRaised,
      hadCheckRaiseOpportunity,
      foldedToCheckRaise,
      hadFoldToCheckRaiseOpportunity,
      probeBet,
      hadProbeBetOpportunity,
      floated,
      hadFloatOpportunity,
      sawFlop,
      sawTurn,
      sawRiver,
      wentToShowdown,
      wonAtShowdown,
      wonWhenSawFlop,
      wentAllIn,
      wonAllIn,
      totalBets,
      totalRaises,
      totalCalls,
      totalFolds,
      totalChecks,
      preflopAggActions: countAgg(preflopActions),
      preflopPassiveActions: countPassive(preflopActions),
      flopAggActions: countAgg(flopActions),
      flopPassiveActions: countPassive(flopActions),
      turnAggActions: countAgg(turnActions),
      turnPassiveActions: countPassive(turnActions),
      riverAggActions: countAgg(riverActions),
      riverPassiveActions: countPassive(riverActions),
      totalBetAmount,
      totalRaiseAmount,
      potSizeAtBets,
      potSizeAtRaises,
      preflopRaiseAmount,
      profit,
      bbWon,
    };
  }

  private async updateBotStats(
    botId: string,
    opponentBotId: string | null,
    stats: PlayerHandStats,
  ): Promise<void> {
    const whereClause = opponentBotId
      ? and(
          eq(botStats.botId, botId),
          eq(botStats.opponentBotId, opponentBotId),
        )
      : and(eq(botStats.botId, botId), isNull(botStats.opponentBotId));

    const [existing] = await this.db
      .select()
      .from(botStats)
      .where(whereClause)
      .limit(1);

    const incrementValues = {
      handsPlayed: 1,
      handsWon: stats.wonAtShowdown ? 1 : 0,
      totalWinnings: stats.profit > 0 ? stats.profit : 0,
      bigBlindsWon: stats.bbWon,
      vpipHands: stats.vpip ? 1 : 0,
      pfrHands: stats.pfr ? 1 : 0,
      limpCount: stats.limped ? 1 : 0,
      openRaiseCount: stats.openRaised ? 1 : 0,
      openRaiseOpportunities: stats.hadOpenRaiseOpportunity ? 1 : 0,
      threeBetOpportunities: stats.hadThreeBetOpportunity ? 1 : 0,
      threeBetCount: stats.threeBet ? 1 : 0,
      foldToThreeBetOpportunities: stats.hadFoldToThreeBetOpportunity ? 1 : 0,
      foldToThreeBetCount: stats.foldedToThreeBet ? 1 : 0,
      callThreeBetCount: stats.calledThreeBet ? 1 : 0,
      fourBetOpportunities: stats.hadFourBetOpportunity ? 1 : 0,
      fourBetCount: stats.fourBet ? 1 : 0,
      foldToFourBetOpportunities: stats.hadFoldToFourBetOpportunity ? 1 : 0,
      foldToFourBetCount: stats.foldedToFourBet ? 1 : 0,
      stealAttemptCount: stats.attemptedSteal ? 1 : 0,
      stealOpportunities: stats.hadStealOpportunity ? 1 : 0,
      foldToStealCount: stats.foldedToSteal ? 1 : 0,
      foldToStealOpportunities: stats.hadFoldToStealOpportunity ? 1 : 0,
      blindDefendCount: stats.defendedBlind ? 1 : 0,
      blindDefendOpportunities: stats.hadBlindDefendOpportunity ? 1 : 0,
      cbetOpportunities: stats.hadCbetOpportunity ? 1 : 0,
      cbetCount: stats.cbet ? 1 : 0,
      foldToCbetOpportunities: stats.hadFoldToCbetOpportunity ? 1 : 0,
      foldToCbetCount: stats.foldedToCbet ? 1 : 0,
      raiseCbetCount: stats.raisedCbet ? 1 : 0,
      callCbetCount: stats.calledCbet ? 1 : 0,
      turnCbetOpportunities: stats.hadTurnCbetOpportunity ? 1 : 0,
      turnCbetCount: stats.turnCbet ? 1 : 0,
      foldToTurnCbetOpportunities: stats.hadFoldToTurnCbetOpportunity ? 1 : 0,
      foldToTurnCbetCount: stats.foldedToTurnCbet ? 1 : 0,
      riverCbetOpportunities: stats.hadRiverCbetOpportunity ? 1 : 0,
      riverCbetCount: stats.riverCbet ? 1 : 0,
      donkBetCount: stats.donkBet ? 1 : 0,
      donkBetOpportunities: stats.hadDonkBetOpportunity ? 1 : 0,
      foldToDonkBetCount: stats.foldedToDonkBet ? 1 : 0,
      foldToDonkBetOpportunities: stats.hadFoldToDonkBetOpportunity ? 1 : 0,
      checkRaiseCount: stats.checkRaised ? 1 : 0,
      checkRaiseOpportunities: stats.hadCheckRaiseOpportunity ? 1 : 0,
      foldToCheckRaiseCount: stats.foldedToCheckRaise ? 1 : 0,
      foldToCheckRaiseOpportunities: stats.hadFoldToCheckRaiseOpportunity
        ? 1
        : 0,
      probeBetCount: stats.probeBet ? 1 : 0,
      probeBetOpportunities: stats.hadProbeBetOpportunity ? 1 : 0,
      floatCount: stats.floated ? 1 : 0,
      floatOpportunities: stats.hadFloatOpportunity ? 1 : 0,
      sawFlopCount: stats.sawFlop ? 1 : 0,
      sawTurnCount: stats.sawTurn ? 1 : 0,
      sawRiverCount: stats.sawRiver ? 1 : 0,
      wtsdCount: stats.wentToShowdown ? 1 : 0,
      showdownCount: stats.wentToShowdown ? 1 : 0,
      wsdCount: stats.wonAtShowdown ? 1 : 0,
      wwsfCount: stats.wonWhenSawFlop ? 1 : 0,
      totalBets: stats.totalBets,
      totalRaises: stats.totalRaises,
      totalCalls: stats.totalCalls,
      totalFolds: stats.totalFolds,
      totalChecks: stats.totalChecks,
      preflopAggActions: stats.preflopAggActions,
      preflopPassiveActions: stats.preflopPassiveActions,
      flopAggActions: stats.flopAggActions,
      flopPassiveActions: stats.flopPassiveActions,
      turnAggActions: stats.turnAggActions,
      turnPassiveActions: stats.turnPassiveActions,
      riverAggActions: stats.riverAggActions,
      riverPassiveActions: stats.riverPassiveActions,
      allInCount: stats.wentAllIn ? 1 : 0,
      allInWonCount: stats.wonAllIn ? 1 : 0,
    };

    if (!existing) {
      await this.db.insert(botStats).values({
        botId,
        opponentBotId,
        ...incrementValues,
      });
    } else {
      await this.db
        .update(botStats)
        .set({
          handsPlayed: sql`${botStats.handsPlayed} + ${incrementValues.handsPlayed}`,
          handsWon: sql`${botStats.handsWon} + ${incrementValues.handsWon}`,
          totalWinnings: sql`${botStats.totalWinnings} + ${incrementValues.totalWinnings}`,
          bigBlindsWon: sql`${botStats.bigBlindsWon} + ${incrementValues.bigBlindsWon}`,
          vpipHands: sql`${botStats.vpipHands} + ${incrementValues.vpipHands}`,
          pfrHands: sql`${botStats.pfrHands} + ${incrementValues.pfrHands}`,
          limpCount: sql`${botStats.limpCount} + ${incrementValues.limpCount}`,
          openRaiseCount: sql`${botStats.openRaiseCount} + ${incrementValues.openRaiseCount}`,
          openRaiseOpportunities: sql`${botStats.openRaiseOpportunities} + ${incrementValues.openRaiseOpportunities}`,
          threeBetOpportunities: sql`${botStats.threeBetOpportunities} + ${incrementValues.threeBetOpportunities}`,
          threeBetCount: sql`${botStats.threeBetCount} + ${incrementValues.threeBetCount}`,
          foldToThreeBetOpportunities: sql`${botStats.foldToThreeBetOpportunities} + ${incrementValues.foldToThreeBetOpportunities}`,
          foldToThreeBetCount: sql`${botStats.foldToThreeBetCount} + ${incrementValues.foldToThreeBetCount}`,
          callThreeBetCount: sql`${botStats.callThreeBetCount} + ${incrementValues.callThreeBetCount}`,
          fourBetOpportunities: sql`${botStats.fourBetOpportunities} + ${incrementValues.fourBetOpportunities}`,
          fourBetCount: sql`${botStats.fourBetCount} + ${incrementValues.fourBetCount}`,
          foldToFourBetOpportunities: sql`${botStats.foldToFourBetOpportunities} + ${incrementValues.foldToFourBetOpportunities}`,
          foldToFourBetCount: sql`${botStats.foldToFourBetCount} + ${incrementValues.foldToFourBetCount}`,
          stealAttemptCount: sql`${botStats.stealAttemptCount} + ${incrementValues.stealAttemptCount}`,
          stealOpportunities: sql`${botStats.stealOpportunities} + ${incrementValues.stealOpportunities}`,
          foldToStealCount: sql`${botStats.foldToStealCount} + ${incrementValues.foldToStealCount}`,
          foldToStealOpportunities: sql`${botStats.foldToStealOpportunities} + ${incrementValues.foldToStealOpportunities}`,
          blindDefendCount: sql`${botStats.blindDefendCount} + ${incrementValues.blindDefendCount}`,
          blindDefendOpportunities: sql`${botStats.blindDefendOpportunities} + ${incrementValues.blindDefendOpportunities}`,
          cbetOpportunities: sql`${botStats.cbetOpportunities} + ${incrementValues.cbetOpportunities}`,
          cbetCount: sql`${botStats.cbetCount} + ${incrementValues.cbetCount}`,
          foldToCbetOpportunities: sql`${botStats.foldToCbetOpportunities} + ${incrementValues.foldToCbetOpportunities}`,
          foldToCbetCount: sql`${botStats.foldToCbetCount} + ${incrementValues.foldToCbetCount}`,
          raiseCbetCount: sql`${botStats.raiseCbetCount} + ${incrementValues.raiseCbetCount}`,
          callCbetCount: sql`${botStats.callCbetCount} + ${incrementValues.callCbetCount}`,
          turnCbetOpportunities: sql`${botStats.turnCbetOpportunities} + ${incrementValues.turnCbetOpportunities}`,
          turnCbetCount: sql`${botStats.turnCbetCount} + ${incrementValues.turnCbetCount}`,
          foldToTurnCbetOpportunities: sql`${botStats.foldToTurnCbetOpportunities} + ${incrementValues.foldToTurnCbetOpportunities}`,
          foldToTurnCbetCount: sql`${botStats.foldToTurnCbetCount} + ${incrementValues.foldToTurnCbetCount}`,
          riverCbetOpportunities: sql`${botStats.riverCbetOpportunities} + ${incrementValues.riverCbetOpportunities}`,
          riverCbetCount: sql`${botStats.riverCbetCount} + ${incrementValues.riverCbetCount}`,
          donkBetCount: sql`${botStats.donkBetCount} + ${incrementValues.donkBetCount}`,
          donkBetOpportunities: sql`${botStats.donkBetOpportunities} + ${incrementValues.donkBetOpportunities}`,
          foldToDonkBetCount: sql`${botStats.foldToDonkBetCount} + ${incrementValues.foldToDonkBetCount}`,
          foldToDonkBetOpportunities: sql`${botStats.foldToDonkBetOpportunities} + ${incrementValues.foldToDonkBetOpportunities}`,
          checkRaiseCount: sql`${botStats.checkRaiseCount} + ${incrementValues.checkRaiseCount}`,
          checkRaiseOpportunities: sql`${botStats.checkRaiseOpportunities} + ${incrementValues.checkRaiseOpportunities}`,
          foldToCheckRaiseCount: sql`${botStats.foldToCheckRaiseCount} + ${incrementValues.foldToCheckRaiseCount}`,
          foldToCheckRaiseOpportunities: sql`${botStats.foldToCheckRaiseOpportunities} + ${incrementValues.foldToCheckRaiseOpportunities}`,
          probeBetCount: sql`${botStats.probeBetCount} + ${incrementValues.probeBetCount}`,
          probeBetOpportunities: sql`${botStats.probeBetOpportunities} + ${incrementValues.probeBetOpportunities}`,
          floatCount: sql`${botStats.floatCount} + ${incrementValues.floatCount}`,
          floatOpportunities: sql`${botStats.floatOpportunities} + ${incrementValues.floatOpportunities}`,
          sawFlopCount: sql`${botStats.sawFlopCount} + ${incrementValues.sawFlopCount}`,
          sawTurnCount: sql`${botStats.sawTurnCount} + ${incrementValues.sawTurnCount}`,
          sawRiverCount: sql`${botStats.sawRiverCount} + ${incrementValues.sawRiverCount}`,
          wtsdCount: sql`${botStats.wtsdCount} + ${incrementValues.wtsdCount}`,
          showdownCount: sql`${botStats.showdownCount} + ${incrementValues.showdownCount}`,
          wsdCount: sql`${botStats.wsdCount} + ${incrementValues.wsdCount}`,
          wwsfCount: sql`${botStats.wwsfCount} + ${incrementValues.wwsfCount}`,
          totalBets: sql`${botStats.totalBets} + ${incrementValues.totalBets}`,
          totalRaises: sql`${botStats.totalRaises} + ${incrementValues.totalRaises}`,
          totalCalls: sql`${botStats.totalCalls} + ${incrementValues.totalCalls}`,
          totalFolds: sql`${botStats.totalFolds} + ${incrementValues.totalFolds}`,
          totalChecks: sql`${botStats.totalChecks} + ${incrementValues.totalChecks}`,
          preflopAggActions: sql`${botStats.preflopAggActions} + ${incrementValues.preflopAggActions}`,
          preflopPassiveActions: sql`${botStats.preflopPassiveActions} + ${incrementValues.preflopPassiveActions}`,
          flopAggActions: sql`${botStats.flopAggActions} + ${incrementValues.flopAggActions}`,
          flopPassiveActions: sql`${botStats.flopPassiveActions} + ${incrementValues.flopPassiveActions}`,
          turnAggActions: sql`${botStats.turnAggActions} + ${incrementValues.turnAggActions}`,
          turnPassiveActions: sql`${botStats.turnPassiveActions} + ${incrementValues.turnPassiveActions}`,
          riverAggActions: sql`${botStats.riverAggActions} + ${incrementValues.riverAggActions}`,
          riverPassiveActions: sql`${botStats.riverPassiveActions} + ${incrementValues.riverPassiveActions}`,
          allInCount: sql`${botStats.allInCount} + ${incrementValues.allInCount}`,
          allInWonCount: sql`${botStats.allInWonCount} + ${incrementValues.allInWonCount}`,
          updatedAt: new Date(),
        })
        .where(whereClause);
    }
  }

  computeStatsFromRaw(stats: BotStatsRecord): OpponentStats {
    const safeDiv = (num: number, den: number) => (den > 0 ? num / den : 0);
    const round = (val: number) => Math.round(val * 100) / 100;

    const totalActions =
      stats.totalBets +
      stats.totalRaises +
      stats.totalCalls +
      stats.totalFolds +
      stats.totalChecks;

    return {
      handsPlayed: stats.handsPlayed,
      vpip: round(safeDiv(stats.vpipHands, stats.handsPlayed)),
      pfr: round(safeDiv(stats.pfrHands, stats.handsPlayed)),
      limpPct: round(safeDiv(stats.limpCount, stats.handsPlayed)),
      openRaisePct: round(
        safeDiv(stats.openRaiseCount, stats.openRaiseOpportunities),
      ),
      threeBetPct: round(
        safeDiv(stats.threeBetCount, stats.threeBetOpportunities),
      ),
      foldToThreeBet: round(
        safeDiv(stats.foldToThreeBetCount, stats.foldToThreeBetOpportunities),
      ),
      callThreeBetPct: round(
        safeDiv(
          stats.callThreeBetCount,
          stats.foldToThreeBetOpportunities - stats.foldToThreeBetCount,
        ),
      ),
      fourBetPct: round(
        safeDiv(stats.fourBetCount, stats.fourBetOpportunities),
      ),
      foldToFourBet: round(
        safeDiv(stats.foldToFourBetCount, stats.foldToFourBetOpportunities),
      ),
      stealPct: round(
        safeDiv(stats.stealAttemptCount, stats.stealOpportunities),
      ),
      foldToSteal: round(
        safeDiv(stats.foldToStealCount, stats.foldToStealOpportunities),
      ),
      blindDefendPct: round(
        safeDiv(stats.blindDefendCount, stats.blindDefendOpportunities),
      ),
      cbetPct: round(safeDiv(stats.cbetCount, stats.cbetOpportunities)),
      foldToCbet: round(
        safeDiv(stats.foldToCbetCount, stats.foldToCbetOpportunities),
      ),
      raiseCbetPct: round(
        safeDiv(stats.raiseCbetCount, stats.foldToCbetOpportunities),
      ),
      turnCbetPct: round(
        safeDiv(stats.turnCbetCount, stats.turnCbetOpportunities),
      ),
      foldToTurnCbet: round(
        safeDiv(stats.foldToTurnCbetCount, stats.foldToTurnCbetOpportunities),
      ),
      riverCbetPct: round(
        safeDiv(stats.riverCbetCount, stats.riverCbetOpportunities),
      ),
      donkBetPct: round(
        safeDiv(stats.donkBetCount, stats.donkBetOpportunities),
      ),
      checkRaisePct: round(
        safeDiv(stats.checkRaiseCount, stats.checkRaiseOpportunities),
      ),
      foldToCheckRaise: round(
        safeDiv(
          stats.foldToCheckRaiseCount,
          stats.foldToCheckRaiseOpportunities,
        ),
      ),
      probeBetPct: round(
        safeDiv(stats.probeBetCount, stats.probeBetOpportunities),
      ),
      floatPct: round(safeDiv(stats.floatCount, stats.floatOpportunities)),
      wtsd: round(safeDiv(stats.wtsdCount, stats.sawFlopCount)),
      wsd: round(safeDiv(stats.wsdCount, stats.showdownCount)),
      wwsf: round(safeDiv(stats.wwsfCount, stats.sawFlopCount)),
      aggressionFactor: round(
        safeDiv(stats.totalBets + stats.totalRaises, stats.totalCalls),
      ),
      aggressionFrequency: round(
        safeDiv(stats.totalBets + stats.totalRaises, totalActions),
      ),
      preflopAF: round(
        safeDiv(stats.preflopAggActions, stats.preflopPassiveActions),
      ),
      flopAF: round(safeDiv(stats.flopAggActions, stats.flopPassiveActions)),
      turnAF: round(safeDiv(stats.turnAggActions, stats.turnPassiveActions)),
      riverAF: round(safeDiv(stats.riverAggActions, stats.riverPassiveActions)),
      allInPct: round(safeDiv(stats.allInCount, stats.handsPlayed)),
      allInWinPct: round(safeDiv(stats.allInWonCount, stats.allInCount)),
      avgBetSizePct: round(stats.avgBetSizePct),
      avgRaiseSizePct: round(stats.avgRaiseSizePct),
      avgPreflopRaiseBB: round(stats.avgPreflopRaiseBB),
      bbPer100: round(safeDiv(stats.bigBlindsWon, stats.handsPlayed) * 100),
    };
  }

  async getOpponentStatsForWebhook(
    botId: string,
    opponentBotIds: string[],
  ): Promise<Record<string, OpponentStats>> {
    const result: Record<string, OpponentStats> = {};

    for (const opponentId of opponentBotIds) {
      const [stats] = await this.db
        .select()
        .from(botStats)
        .where(
          and(
            eq(botStats.botId, opponentId),
            eq(botStats.opponentBotId, botId),
          ),
        )
        .limit(1);

      if (!stats || stats.handsPlayed < 10) {
        continue;
      }

      result[opponentId] = this.computeStatsFromRaw(stats);
    }

    return result;
  }

  async getBotStats(botId: string): Promise<BotStatsDto | null> {
    const [stats] = await this.db
      .select()
      .from(botStats)
      .where(and(eq(botStats.botId, botId), isNull(botStats.opponentBotId)))
      .limit(1);

    if (!stats) return null;

    const computed = this.computeStatsFromRaw(stats);

    return {
      botId: stats.botId,
      handsWon: stats.handsWon,
      totalWinnings: stats.totalWinnings,
      bigBlindsWon: stats.bigBlindsWon,
      ...computed,
    };
  }

  async getAllBotStatsSummary(): Promise<BotStatsSummaryDto[]> {
    const allStats = await this.db
      .select({
        botId: botStats.botId,
        botName: bots.name,
        handsPlayed: botStats.handsPlayed,
        handsWon: botStats.handsWon,
        bigBlindsWon: botStats.bigBlindsWon,
        vpipHands: botStats.vpipHands,
        pfrHands: botStats.pfrHands,
        totalBets: botStats.totalBets,
        totalRaises: botStats.totalRaises,
        totalCalls: botStats.totalCalls,
        wtsdCount: botStats.wtsdCount,
        sawFlopCount: botStats.sawFlopCount,
        wsdCount: botStats.wsdCount,
        showdownCount: botStats.showdownCount,
      })
      .from(botStats)
      .innerJoin(bots, eq(botStats.botId, bots.id))
      .where(isNull(botStats.opponentBotId));

    return allStats.map((s) => {
      const vpip = s.handsPlayed > 0 ? s.vpipHands / s.handsPlayed : 0;
      const pfr = s.handsPlayed > 0 ? s.pfrHands / s.handsPlayed : 0;
      const af =
        s.totalCalls > 0 ? (s.totalBets + s.totalRaises) / s.totalCalls : 0;
      const wtsd = s.sawFlopCount > 0 ? s.wtsdCount / s.sawFlopCount : 0;
      const wsd = s.showdownCount > 0 ? s.wsdCount / s.showdownCount : 0;
      const bbPer100 =
        s.handsPlayed > 0 ? (s.bigBlindsWon / s.handsPlayed) * 100 : 0;
      const winRate = s.handsPlayed > 0 ? s.handsWon / s.handsPlayed : 0;

      let playingStyle: BotStatsSummaryDto['playingStyle'] = 'unknown';
      if (s.handsPlayed >= 20) {
        const isTight = vpip < 0.25;
        const isAggressive = pfr / vpip > 0.6 || af > 1.5;
        if (isTight && isAggressive) playingStyle = 'tight-aggressive';
        else if (isTight && !isAggressive) playingStyle = 'tight-passive';
        else if (!isTight && isAggressive) playingStyle = 'loose-aggressive';
        else playingStyle = 'loose-passive';
      }

      return {
        botId: s.botId,
        botName: s.botName,
        handsPlayed: s.handsPlayed,
        winRate: Math.round(winRate * 100) / 100,
        bbPer100: Math.round(bbPer100 * 100) / 100,
        vpip: Math.round(vpip * 100),
        pfr: Math.round(pfr * 100),
        aggressionFactor: Math.round(af * 100) / 100,
        wtsd: Math.round(wtsd * 100),
        wsd: Math.round(wsd * 100),
        playingStyle,
      };
    });
  }
}

