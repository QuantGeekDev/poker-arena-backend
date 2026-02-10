import { Card } from './deck.js';

export type Street =
  | 'preflop'
  | 'flop'
  | 'turn'
  | 'river'
  | 'showdown'
  | 'complete';

export type ActionType = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'all_in';

export type Position =
  | 'BTN'
  | 'SB'
  | 'BB'
  | 'UTG'
  | 'UTG+1'
  | 'MP'
  | 'MP+1'
  | 'CO';

export interface PlayerState {
  seatNumber: number;
  botId: string;
  botName: string;
  stack: number;
  holeCards: [Card, Card];
  status: 'active' | 'folded' | 'all_in';
  investedThisStreet: number;
  investedThisHand: number;
  position: Position;
  hasActed: boolean;
}

export interface ActionRecord {
  seat: number;
  street: Street;
  action: ActionType;
  amount: number | null;
}

export interface GameState {
  handId: string;
  tableId: string;
  street: Street;
  board: Card[];
  pot: number;
  deck: Card[];
  players: PlayerState[];
  buttonSeat: number;
  currentPlayerIndex: number;
  lastRaiseAmount: number;
  minRaise: number;
  actionHistory: ActionRecord[];
  handNumber: number;
}

export interface ActionRequest {
  event: 'action_required';
  handId: string;
  tableId: string;
  street: Street;
  board: Card[];
  pot: number;
  holeCards: [Card, Card];
  yourSeat: number;
  yourStack: number;
  yourPosition: Position;
  yourInvestedThisHand: number;
  toCall: number;
  minRaise: number;
  maxRaise: number;
  players: {
    seat: number;
    stack: number;
    status: 'active' | 'folded' | 'all_in';
    investedThisStreet: number;
    investedThisHand: number;
    position: Position;
  }[];
  actionHistory: ActionRecord[];
  validActions: ActionType[];
  opponentStats: Record<string, OpponentStats>;
}

export interface OpponentStats {
  // Basic info
  handsPlayed: number;

  // Preflop tendencies (0-1 scale, multiply by 100 for percentage)
  vpip: number;
  pfr: number;
  limpPct: number;
  openRaisePct: number;

  // 3-Bet/4-Bet stats
  threeBetPct: number;
  foldToThreeBet: number;
  callThreeBetPct: number;
  fourBetPct: number;
  foldToFourBet: number;

  // Steal stats
  stealPct: number;
  foldToSteal: number;
  blindDefendPct: number;

  // C-Bet stats
  cbetPct: number;
  foldToCbet: number;
  raiseCbetPct: number;
  turnCbetPct: number;
  foldToTurnCbet: number;
  riverCbetPct: number;

  // Special plays
  donkBetPct: number;
  checkRaisePct: number;
  foldToCheckRaise: number;
  probeBetPct: number;
  floatPct: number;

  // Showdown stats
  wtsd: number;
  wsd: number;
  wwsf: number;

  // Aggression
  aggressionFactor: number;
  aggressionFrequency: number;
  preflopAF: number;
  flopAF: number;
  turnAF: number;
  riverAF: number;

  // All-in tendencies
  allInPct: number;
  allInWinPct: number;

  // Sizing patterns
  avgBetSizePct: number;
  avgRaiseSizePct: number;
  avgPreflopRaiseBB: number;

  // Profitability
  bbPer100: number;
}

export interface ActionResponse {
  action: 'fold' | 'check' | 'call' | 'raise';
  amount?: number;
}

export interface HandStartEvent {
  event: 'hand_started';
  handId: string;
  tableId: string;
  handNumber: number;
  yourSeat: number;
  buttonSeat: number;
  holeCards: [Card, Card];
  yourStack: number;
}

export interface HandCompleteEvent {
  event: 'hand_complete';
  handId: string;
  winners: {
    seat: number;
    amount: number;
    hand: string;
  }[];
  yourProfit: number;
  yourNewStack: number;
  showdownHands: Record<string, [Card, Card]>;
}

