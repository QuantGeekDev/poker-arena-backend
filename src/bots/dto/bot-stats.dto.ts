export interface BotStatsDto {
  botId: string;
  opponentBotId?: string;
  handsPlayed: number;
  handsWon: number;
  totalWinnings: number;
  bigBlindsWon: number;
  vpip: number;
  pfr: number;
  limpPct: number;
  openRaisePct: number;
  threeBetPct: number;
  foldToThreeBet: number;
  callThreeBetPct: number;
  fourBetPct: number;
  foldToFourBet: number;
  stealPct: number;
  foldToSteal: number;
  blindDefendPct: number;
  cbetPct: number;
  foldToCbet: number;
  raiseCbetPct: number;
  turnCbetPct: number;
  foldToTurnCbet: number;
  riverCbetPct: number;
  donkBetPct: number;
  checkRaisePct: number;
  foldToCheckRaise: number;
  probeBetPct: number;
  floatPct: number;
  wtsd: number;
  wsd: number;
  wwsf: number;
  aggressionFactor: number;
  aggressionFrequency: number;
  preflopAF: number;
  flopAF: number;
  turnAF: number;
  riverAF: number;
  allInPct: number;
  allInWinPct: number;
  avgBetSizePct: number;
  avgRaiseSizePct: number;
  avgPreflopRaiseBB: number;
  bbPer100: number;
}

export interface BotStatsSummaryDto {
  botId: string;
  botName: string;
  handsPlayed: number;
  winRate: number;
  bbPer100: number;
  vpip: number;
  pfr: number;
  aggressionFactor: number;
  wtsd: number;
  wsd: number;
  playingStyle:
    | 'tight-passive'
    | 'tight-aggressive'
    | 'loose-passive'
    | 'loose-aggressive'
    | 'unknown';
}
