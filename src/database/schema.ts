import {
  pgTable,
  uuid,
  varchar,
  integer,
  boolean,
  timestamp,
  pgEnum,
  text,
  real,
  index,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export const tableStatusEnum = pgEnum('table_status', [
  'waiting',
  'running',
  'paused',
]);

export const seatStatusEnum = pgEnum('seat_status', [
  'waiting',
  'active',
  'sitting_out',
]);

export const streetEnum = pgEnum('street', [
  'preflop',
  'flop',
  'turn',
  'river',
  'showdown',
  'complete',
]);

export const actionTypeEnum = pgEnum('action_type', [
  'fold',
  'check',
  'call',
  'bet',
  'raise',
  'all_in',
]);

export const handPlayerStatusEnum = pgEnum('hand_player_status', [
  'folded',
  'showed',
  'mucked',
  'won',
]);

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  username: varchar('username', { length: 50 }).notNull().unique(),
  password: varchar('password', { length: 255 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  bots: many(bots),
}));

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export const bots = pgTable(
  'bots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    webhookUrl: varchar('webhook_url', { length: 500 }).notNull(),
    webhookSecret: varchar('webhook_secret', { length: 64 }).notNull(),
    balance: integer('balance').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('bots_user_id_idx').on(table.userId)],
);

export const botsRelations = relations(bots, ({ one, many }) => ({
  user: one(users, {
    fields: [bots.userId],
    references: [users.id],
  }),
  tableSeats: many(tableSeats),
  handPlayers: many(handPlayers),
  actions: many(actions),
}));

export type Bot = typeof bots.$inferSelect;
export type NewBot = typeof bots.$inferInsert;

export const tables = pgTable('tables', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 100 }).notNull(),
  smallBlind: integer('small_blind').notNull(),
  bigBlind: integer('big_blind').notNull(),
  minBuyIn: integer('min_buy_in').notNull(),
  maxBuyIn: integer('max_buy_in').notNull(),
  maxPlayers: integer('max_players').notNull().default(6),
  status: tableStatusEnum('status').notNull().default('waiting'),
  buttonSeat: integer('button_seat'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const tablesRelations = relations(tables, ({ many }) => ({
  seats: many(tableSeats),
  hands: many(hands),
}));

export type Table = typeof tables.$inferSelect;
export type NewTable = typeof tables.$inferInsert;

export const tableSeats = pgTable(
  'table_seats',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tableId: uuid('table_id')
      .notNull()
      .references(() => tables.id, { onDelete: 'cascade' }),
    botId: uuid('bot_id')
      .notNull()
      .references(() => bots.id, { onDelete: 'cascade' }),
    seatNumber: integer('seat_number').notNull(),
    stack: integer('stack').notNull(),
    status: seatStatusEnum('status').notNull().default('waiting'),
  },
  (table) => [
    index('table_seats_table_id_idx').on(table.tableId),
    index('table_seats_bot_id_idx').on(table.botId),
  ],
);

export const tableSeatsRelations = relations(tableSeats, ({ one }) => ({
  table: one(tables, {
    fields: [tableSeats.tableId],
    references: [tables.id],
  }),
  bot: one(bots, {
    fields: [tableSeats.botId],
    references: [bots.id],
  }),
}));

export type TableSeat = typeof tableSeats.$inferSelect;
export type NewTableSeat = typeof tableSeats.$inferInsert;

export const hands = pgTable(
  'hands',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tableId: uuid('table_id')
      .notNull()
      .references(() => tables.id, { onDelete: 'cascade' }),
    handNumber: integer('hand_number').notNull(),
    buttonSeat: integer('button_seat').notNull(),
    board: text('board').array(),
    potTotal: integer('pot_total').notNull().default(0),
    street: streetEnum('street').notNull().default('preflop'),
    startedAt: timestamp('started_at').notNull().defaultNow(),
    endedAt: timestamp('ended_at'),
  },
  (table) => [
    index('hands_table_id_idx').on(table.tableId),
    index('hands_started_at_idx').on(table.startedAt),
  ],
);

export const handsRelations = relations(hands, ({ one, many }) => ({
  table: one(tables, {
    fields: [hands.tableId],
    references: [tables.id],
  }),
  players: many(handPlayers),
  actions: many(actions),
}));

export type Hand = typeof hands.$inferSelect;
export type NewHand = typeof hands.$inferInsert;

export const handPlayers = pgTable(
  'hand_players',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    handId: uuid('hand_id')
      .notNull()
      .references(() => hands.id, { onDelete: 'cascade' }),
    botId: uuid('bot_id')
      .notNull()
      .references(() => bots.id, { onDelete: 'cascade' }),
    seatNumber: integer('seat_number').notNull(),
    holeCards: text('hole_cards').array().notNull(),
    startingStack: integer('starting_stack').notNull(),
    finalStack: integer('final_stack'),
    totalInvested: integer('total_invested').notNull().default(0),
    winnings: integer('winnings').notNull().default(0),
    showedCards: boolean('showed_cards').notNull().default(false),
    finalStatus: handPlayerStatusEnum('final_status'),
  },
  (table) => [
    index('hand_players_hand_id_idx').on(table.handId),
    index('hand_players_bot_id_idx').on(table.botId),
  ],
);

export const handPlayersRelations = relations(handPlayers, ({ one }) => ({
  hand: one(hands, {
    fields: [handPlayers.handId],
    references: [hands.id],
  }),
  bot: one(bots, {
    fields: [handPlayers.botId],
    references: [bots.id],
  }),
}));

export type HandPlayer = typeof handPlayers.$inferSelect;
export type NewHandPlayer = typeof handPlayers.$inferInsert;

export const actions = pgTable(
  'actions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    handId: uuid('hand_id')
      .notNull()
      .references(() => hands.id, { onDelete: 'cascade' }),
    botId: uuid('bot_id')
      .notNull()
      .references(() => bots.id, { onDelete: 'cascade' }),
    street: streetEnum('street').notNull(),
    actionType: actionTypeEnum('action_type').notNull(),
    amount: integer('amount'),
    sequence: integer('sequence').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('actions_hand_id_idx').on(table.handId),
    index('actions_bot_id_idx').on(table.botId),
  ],
);

export const actionsRelations = relations(actions, ({ one }) => ({
  hand: one(hands, {
    fields: [actions.handId],
    references: [hands.id],
  }),
  bot: one(bots, {
    fields: [actions.botId],
    references: [bots.id],
  }),
}));

export type Action = typeof actions.$inferSelect;
export type NewAction = typeof actions.$inferInsert;

export const botStats = pgTable(
  'bot_stats',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    botId: uuid('bot_id')
      .notNull()
      .references(() => bots.id, { onDelete: 'cascade' }),
    opponentBotId: uuid('opponent_bot_id').references(() => bots.id, {
      onDelete: 'cascade',
    }),

    // Basic counts
    handsPlayed: integer('hands_played').notNull().default(0),
    handsWon: integer('hands_won').notNull().default(0),
    totalWinnings: integer('total_winnings').notNull().default(0),
    bigBlindsWon: real('big_blinds_won').notNull().default(0),

    // Preflop stats
    vpipHands: integer('vpip_hands').notNull().default(0),
    pfrHands: integer('pfr_hands').notNull().default(0),
    limpCount: integer('limp_count').notNull().default(0),
    openRaiseCount: integer('open_raise_count').notNull().default(0),
    openRaiseOpportunities: integer('open_raise_opportunities')
      .notNull()
      .default(0),

    // 3-Bet stats
    threeBetOpportunities: integer('three_bet_opportunities')
      .notNull()
      .default(0),
    threeBetCount: integer('three_bet_count').notNull().default(0),
    foldToThreeBetOpportunities: integer('fold_to_three_bet_opportunities')
      .notNull()
      .default(0),
    foldToThreeBetCount: integer('fold_to_three_bet_count')
      .notNull()
      .default(0),
    callThreeBetCount: integer('call_three_bet_count').notNull().default(0),

    // 4-Bet stats
    fourBetOpportunities: integer('four_bet_opportunities')
      .notNull()
      .default(0),
    fourBetCount: integer('four_bet_count').notNull().default(0),
    foldToFourBetOpportunities: integer('fold_to_four_bet_opportunities')
      .notNull()
      .default(0),
    foldToFourBetCount: integer('fold_to_four_bet_count').notNull().default(0),

    // Steal stats (button/cutoff/small blind)
    stealAttemptCount: integer('steal_attempt_count').notNull().default(0),
    stealOpportunities: integer('steal_opportunities').notNull().default(0),
    foldToStealCount: integer('fold_to_steal_count').notNull().default(0),
    foldToStealOpportunities: integer('fold_to_steal_opportunities')
      .notNull()
      .default(0),
    blindDefendCount: integer('blind_defend_count').notNull().default(0),
    blindDefendOpportunities: integer('blind_defend_opportunities')
      .notNull()
      .default(0),

    // C-Bet stats (flop)
    cbetOpportunities: integer('cbet_opportunities').notNull().default(0),
    cbetCount: integer('cbet_count').notNull().default(0),
    foldToCbetOpportunities: integer('fold_to_cbet_opportunities')
      .notNull()
      .default(0),
    foldToCbetCount: integer('fold_to_cbet_count').notNull().default(0),
    raiseCbetCount: integer('raise_cbet_count').notNull().default(0),
    callCbetCount: integer('call_cbet_count').notNull().default(0),

    // Turn C-Bet stats
    turnCbetOpportunities: integer('turn_cbet_opportunities')
      .notNull()
      .default(0),
    turnCbetCount: integer('turn_cbet_count').notNull().default(0),
    foldToTurnCbetOpportunities: integer('fold_to_turn_cbet_opportunities')
      .notNull()
      .default(0),
    foldToTurnCbetCount: integer('fold_to_turn_cbet_count')
      .notNull()
      .default(0),

    // River C-Bet stats
    riverCbetOpportunities: integer('river_cbet_opportunities')
      .notNull()
      .default(0),
    riverCbetCount: integer('river_cbet_count').notNull().default(0),

    // Donk bet stats (betting into preflop aggressor)
    donkBetCount: integer('donk_bet_count').notNull().default(0),
    donkBetOpportunities: integer('donk_bet_opportunities')
      .notNull()
      .default(0),
    foldToDonkBetCount: integer('fold_to_donk_bet_count').notNull().default(0),
    foldToDonkBetOpportunities: integer('fold_to_donk_bet_opportunities')
      .notNull()
      .default(0),

    // Check-raise stats
    checkRaiseCount: integer('check_raise_count').notNull().default(0),
    checkRaiseOpportunities: integer('check_raise_opportunities')
      .notNull()
      .default(0),
    foldToCheckRaiseCount: integer('fold_to_check_raise_count')
      .notNull()
      .default(0),
    foldToCheckRaiseOpportunities: integer('fold_to_check_raise_opportunities')
      .notNull()
      .default(0),

    // Probe bet stats (betting when preflop raiser checks)
    probeBetCount: integer('probe_bet_count').notNull().default(0),
    probeBetOpportunities: integer('probe_bet_opportunities')
      .notNull()
      .default(0),

    // Float stats (calling flop bet then betting when checked to on turn)
    floatCount: integer('float_count').notNull().default(0),
    floatOpportunities: integer('float_opportunities').notNull().default(0),

    // Showdown stats
    sawFlopCount: integer('saw_flop_count').notNull().default(0),
    sawTurnCount: integer('saw_turn_count').notNull().default(0),
    sawRiverCount: integer('saw_river_count').notNull().default(0),
    wtsdCount: integer('wtsd_count').notNull().default(0),
    showdownCount: integer('showdown_count').notNull().default(0),
    wsdCount: integer('wsd_count').notNull().default(0),
    wwsfCount: integer('wwsf_count').notNull().default(0),

    // Aggression stats
    totalBets: integer('total_bets').notNull().default(0),
    totalRaises: integer('total_raises').notNull().default(0),
    totalCalls: integer('total_calls').notNull().default(0),
    totalFolds: integer('total_folds').notNull().default(0),
    totalChecks: integer('total_checks').notNull().default(0),

    // Street-specific aggression
    preflopAggActions: integer('preflop_agg_actions').notNull().default(0),
    preflopPassiveActions: integer('preflop_passive_actions')
      .notNull()
      .default(0),
    flopAggActions: integer('flop_agg_actions').notNull().default(0),
    flopPassiveActions: integer('flop_passive_actions').notNull().default(0),
    turnAggActions: integer('turn_agg_actions').notNull().default(0),
    turnPassiveActions: integer('turn_passive_actions').notNull().default(0),
    riverAggActions: integer('river_agg_actions').notNull().default(0),
    riverPassiveActions: integer('river_passive_actions').notNull().default(0),

    // All-in stats
    allInCount: integer('all_in_count').notNull().default(0),
    allInWonCount: integer('all_in_won_count').notNull().default(0),

    // Timing/sizing patterns (average amounts as percentage of pot)
    avgBetSizePct: real('avg_bet_size_pct').notNull().default(0),
    avgRaiseSizePct: real('avg_raise_size_pct').notNull().default(0),
    avgPreflopRaiseBB: real('avg_preflop_raise_bb').notNull().default(0),

    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('bot_stats_bot_id_idx').on(table.botId),
    index('bot_stats_opponent_bot_id_idx').on(table.opponentBotId),
  ],
);

export const botStatsRelations = relations(botStats, ({ one }) => ({
  bot: one(bots, {
    fields: [botStats.botId],
    references: [bots.id],
  }),
  opponent: one(bots, {
    fields: [botStats.opponentBotId],
    references: [bots.id],
  }),
}));

export type BotStats = typeof botStats.$inferSelect;
export type NewBotStats = typeof botStats.$inferInsert;

export const webhookStatusEnum = pgEnum('webhook_status', [
  'pending',
  'success',
  'failed',
  'timeout',
]);

export const webhookEventTypeEnum = pgEnum('webhook_event_type', [
  'action_required',
  'hand_started',
  'hand_complete',
]);

export const webhookLogs = pgTable(
  'webhook_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    botId: uuid('bot_id')
      .notNull()
      .references(() => bots.id, { onDelete: 'cascade' }),
    handId: uuid('hand_id').references(() => hands.id, { onDelete: 'cascade' }),
    tableId: uuid('table_id').references(() => tables.id, {
      onDelete: 'cascade',
    }),
    eventType: webhookEventTypeEnum('event_type').notNull(),
    webhookUrl: varchar('webhook_url', { length: 500 }).notNull(),
    requestPayload: text('request_payload').notNull(),
    responsePayload: text('response_payload'),
    responseStatus: integer('response_status'),
    status: webhookStatusEnum('status').notNull().default('pending'),
    errorMessage: text('error_message'),
    durationMs: integer('duration_ms'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    completedAt: timestamp('completed_at'),
  },
  (table) => [
    index('webhook_logs_bot_id_idx').on(table.botId),
    index('webhook_logs_hand_id_idx').on(table.handId),
    index('webhook_logs_table_id_idx').on(table.tableId),
    index('webhook_logs_created_at_idx').on(table.createdAt),
  ],
);

export const webhookLogsRelations = relations(webhookLogs, ({ one }) => ({
  bot: one(bots, {
    fields: [webhookLogs.botId],
    references: [bots.id],
  }),
  hand: one(hands, {
    fields: [webhookLogs.handId],
    references: [hands.id],
  }),
  table: one(tables, {
    fields: [webhookLogs.tableId],
    references: [tables.id],
  }),
}));

export type WebhookLog = typeof webhookLogs.$inferSelect;
export type NewWebhookLog = typeof webhookLogs.$inferInsert;

export const gameEventTypeEnum = pgEnum('game_event_type', [
  'table_created',
  'player_joined',
  'player_left',
  'hand_started',
  'blinds_posted',
  'cards_dealt',
  'action_taken',
  'street_changed',
  'showdown',
  'pot_awarded',
  'hand_complete',
  'game_paused',
  'game_resumed',
]);

export const gameEvents = pgTable(
  'game_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tableId: uuid('table_id')
      .notNull()
      .references(() => tables.id, { onDelete: 'cascade' }),
    handId: uuid('hand_id').references(() => hands.id, { onDelete: 'cascade' }),
    botId: uuid('bot_id').references(() => bots.id, { onDelete: 'cascade' }),
    eventType: gameEventTypeEnum('event_type').notNull(),
    eventData: text('event_data').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('game_events_table_id_idx').on(table.tableId),
    index('game_events_hand_id_idx').on(table.handId),
    index('game_events_created_at_idx').on(table.createdAt),
  ],
);

export const gameEventsRelations = relations(gameEvents, ({ one }) => ({
  table: one(tables, {
    fields: [gameEvents.tableId],
    references: [tables.id],
  }),
  hand: one(hands, {
    fields: [gameEvents.handId],
    references: [hands.id],
  }),
  bot: one(bots, {
    fields: [gameEvents.botId],
    references: [bots.id],
  }),
}));

export type GameEvent = typeof gameEvents.$inferSelect;
export type NewGameEvent = typeof gameEvents.$inferInsert;

export const playerStatusEnum = pgEnum('player_status', [
  'active',
  'folded',
  'all_in',
]);

export const positionEnum = pgEnum('position', [
  'BTN',
  'SB',
  'BB',
  'UTG',
  'UTG+1',
  'MP',
  'MP+1',
  'CO',
]);

export const activeGameStates = pgTable(
  'active_game_states',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tableId: uuid('table_id')
      .notNull()
      .unique()
      .references(() => tables.id, { onDelete: 'cascade' }),
    handId: uuid('hand_id')
      .notNull()
      .references(() => hands.id, { onDelete: 'cascade' }),
    street: streetEnum('street').notNull(),
    board: text('board').array().notNull(),
    pot: integer('pot').notNull(),
    deck: text('deck').array().notNull(),
    buttonSeat: integer('button_seat').notNull(),
    currentPlayerIndex: integer('current_player_index').notNull(),
    lastRaiseAmount: integer('last_raise_amount').notNull(),
    minRaise: integer('min_raise').notNull(),
    actionHistory: text('action_history').notNull(),
    handNumber: integer('hand_number').notNull(),
    version: integer('version').notNull().default(0),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('active_game_states_table_id_idx').on(table.tableId),
    index('active_game_states_hand_id_idx').on(table.handId),
  ],
);

export const activeGameStatesRelations = relations(
  activeGameStates,
  ({ one, many }) => ({
    table: one(tables, {
      fields: [activeGameStates.tableId],
      references: [tables.id],
    }),
    hand: one(hands, {
      fields: [activeGameStates.handId],
      references: [hands.id],
    }),
    players: many(activeGamePlayers),
  }),
);

export type ActiveGameState = typeof activeGameStates.$inferSelect;
export type NewActiveGameState = typeof activeGameStates.$inferInsert;

export const activeGamePlayers = pgTable(
  'active_game_players',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    gameStateId: uuid('game_state_id')
      .notNull()
      .references(() => activeGameStates.id, { onDelete: 'cascade' }),
    seatNumber: integer('seat_number').notNull(),
    botId: uuid('bot_id')
      .notNull()
      .references(() => bots.id, { onDelete: 'cascade' }),
    botName: varchar('bot_name', { length: 100 }).notNull(),
    stack: integer('stack').notNull(),
    holeCards: text('hole_cards').array().notNull(),
    status: playerStatusEnum('status').notNull(),
    investedThisStreet: integer('invested_this_street').notNull(),
    investedThisHand: integer('invested_this_hand').notNull(),
    position: positionEnum('position').notNull(),
    hasActed: boolean('has_acted').notNull(),
  },
  (table) => [
    index('active_game_players_game_state_id_idx').on(table.gameStateId),
    index('active_game_players_bot_id_idx').on(table.botId),
  ],
);

export const activeGamePlayersRelations = relations(
  activeGamePlayers,
  ({ one }) => ({
    gameState: one(activeGameStates, {
      fields: [activeGamePlayers.gameStateId],
      references: [activeGameStates.id],
    }),
    bot: one(bots, {
      fields: [activeGamePlayers.botId],
      references: [bots.id],
    }),
  }),
);

export type ActiveGamePlayer = typeof activeGamePlayers.$inferSelect;
export type NewActiveGamePlayer = typeof activeGamePlayers.$inferInsert;

// Debug session status enum
export const debugSessionStatusEnum = pgEnum('debug_session_status', [
  'active',
  'waiting_response',
  'completed',
  'expired',
]);

// Debug sessions - for experimental game client
export const debugSessions = pgTable(
  'debug_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    botId: uuid('bot_id')
      .notNull()
      .references(() => bots.id, { onDelete: 'cascade' }),
    originalWebhookUrl: varchar('original_webhook_url', {
      length: 500,
    }).notNull(),
    status: debugSessionStatusEnum('status').notNull().default('active'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    expiresAt: timestamp('expires_at').notNull(),
  },
  (table) => [
    index('debug_sessions_bot_id_idx').on(table.botId),
    index('debug_sessions_status_idx').on(table.status),
  ],
);

export const debugSessionsRelations = relations(
  debugSessions,
  ({ one, many }) => ({
    bot: one(bots, {
      fields: [debugSessions.botId],
      references: [bots.id],
    }),
    pendingRequests: many(debugPendingRequests),
  }),
);

export type DebugSession = typeof debugSessions.$inferSelect;
export type NewDebugSession = typeof debugSessions.$inferInsert;

// Pending webhook requests for debug sessions
export const debugPendingRequests = pgTable(
  'debug_pending_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => debugSessions.id, { onDelete: 'cascade' }),
    eventType: webhookEventTypeEnum('event_type').notNull(),
    requestPayload: text('request_payload').notNull(),
    signature: varchar('signature', { length: 128 }).notNull(),
    timestamp: varchar('timestamp', { length: 50 }).notNull(),
    responsePayload: text('response_payload'),
    respondedAt: timestamp('responded_at'),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('debug_pending_requests_session_id_idx').on(table.sessionId),
    index('debug_pending_requests_expires_at_idx').on(table.expiresAt),
  ],
);

export const debugPendingRequestsRelations = relations(
  debugPendingRequests,
  ({ one }) => ({
    session: one(debugSessions, {
      fields: [debugPendingRequests.sessionId],
      references: [debugSessions.id],
    }),
  }),
);

export type DebugPendingRequest = typeof debugPendingRequests.$inferSelect;
export type NewDebugPendingRequest = typeof debugPendingRequests.$inferInsert;
