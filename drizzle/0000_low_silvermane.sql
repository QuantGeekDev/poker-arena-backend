CREATE TYPE "public"."action_type" AS ENUM('fold', 'check', 'call', 'bet', 'raise', 'all_in');--> statement-breakpoint
CREATE TYPE "public"."hand_player_status" AS ENUM('folded', 'showed', 'mucked', 'won');--> statement-breakpoint
CREATE TYPE "public"."seat_status" AS ENUM('waiting', 'active', 'sitting_out');--> statement-breakpoint
CREATE TYPE "public"."street" AS ENUM('preflop', 'flop', 'turn', 'river', 'showdown', 'complete');--> statement-breakpoint
CREATE TYPE "public"."table_status" AS ENUM('waiting', 'running', 'paused');--> statement-breakpoint
CREATE TABLE "actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hand_id" uuid NOT NULL,
	"bot_id" uuid NOT NULL,
	"street" "street" NOT NULL,
	"action_type" "action_type" NOT NULL,
	"amount" integer,
	"sequence" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bot_stats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bot_id" uuid NOT NULL,
	"opponent_bot_id" uuid,
	"hands_played" integer DEFAULT 0 NOT NULL,
	"hands_won" integer DEFAULT 0 NOT NULL,
	"total_winnings" integer DEFAULT 0 NOT NULL,
	"vpip_hands" integer DEFAULT 0 NOT NULL,
	"pfr_hands" integer DEFAULT 0 NOT NULL,
	"three_bet_opportunities" integer DEFAULT 0 NOT NULL,
	"three_bet_count" integer DEFAULT 0 NOT NULL,
	"fold_to_three_bet_opportunities" integer DEFAULT 0 NOT NULL,
	"fold_to_three_bet_count" integer DEFAULT 0 NOT NULL,
	"cbet_opportunities" integer DEFAULT 0 NOT NULL,
	"cbet_count" integer DEFAULT 0 NOT NULL,
	"fold_to_cbet_opportunities" integer DEFAULT 0 NOT NULL,
	"fold_to_cbet_count" integer DEFAULT 0 NOT NULL,
	"wtsd_count" integer DEFAULT 0 NOT NULL,
	"saw_flop_count" integer DEFAULT 0 NOT NULL,
	"wsd_count" integer DEFAULT 0 NOT NULL,
	"showdown_count" integer DEFAULT 0 NOT NULL,
	"total_bets" integer DEFAULT 0 NOT NULL,
	"total_raises" integer DEFAULT 0 NOT NULL,
	"total_calls" integer DEFAULT 0 NOT NULL,
	"big_blinds_won" real DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"webhook_url" varchar(500) NOT NULL,
	"webhook_secret" varchar(64) NOT NULL,
	"balance" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hand_players" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hand_id" uuid NOT NULL,
	"bot_id" uuid NOT NULL,
	"seat_number" integer NOT NULL,
	"hole_cards" text[] NOT NULL,
	"starting_stack" integer NOT NULL,
	"final_stack" integer,
	"total_invested" integer DEFAULT 0 NOT NULL,
	"winnings" integer DEFAULT 0 NOT NULL,
	"showed_cards" boolean DEFAULT false NOT NULL,
	"final_status" "hand_player_status"
);
--> statement-breakpoint
CREATE TABLE "hands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"table_id" uuid NOT NULL,
	"hand_number" integer NOT NULL,
	"button_seat" integer NOT NULL,
	"board" text[],
	"pot_total" integer DEFAULT 0 NOT NULL,
	"street" "street" DEFAULT 'preflop' NOT NULL,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"ended_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "table_seats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"table_id" uuid NOT NULL,
	"bot_id" uuid NOT NULL,
	"seat_number" integer NOT NULL,
	"stack" integer NOT NULL,
	"status" "seat_status" DEFAULT 'waiting' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(100) NOT NULL,
	"small_blind" integer NOT NULL,
	"big_blind" integer NOT NULL,
	"min_buy_in" integer NOT NULL,
	"max_buy_in" integer NOT NULL,
	"max_players" integer DEFAULT 6 NOT NULL,
	"status" "table_status" DEFAULT 'waiting' NOT NULL,
	"button_seat" integer,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(255) NOT NULL,
	"username" varchar(50) NOT NULL,
	"password" varchar(255) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_username_unique" UNIQUE("username")
);
--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_hand_id_hands_id_fk" FOREIGN KEY ("hand_id") REFERENCES "public"."hands"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_bot_id_bots_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."bots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bot_stats" ADD CONSTRAINT "bot_stats_bot_id_bots_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."bots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bot_stats" ADD CONSTRAINT "bot_stats_opponent_bot_id_bots_id_fk" FOREIGN KEY ("opponent_bot_id") REFERENCES "public"."bots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bots" ADD CONSTRAINT "bots_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hand_players" ADD CONSTRAINT "hand_players_hand_id_hands_id_fk" FOREIGN KEY ("hand_id") REFERENCES "public"."hands"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hand_players" ADD CONSTRAINT "hand_players_bot_id_bots_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."bots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hands" ADD CONSTRAINT "hands_table_id_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."tables"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_seats" ADD CONSTRAINT "table_seats_table_id_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."tables"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_seats" ADD CONSTRAINT "table_seats_bot_id_bots_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."bots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "actions_hand_id_idx" ON "actions" USING btree ("hand_id");--> statement-breakpoint
CREATE INDEX "actions_bot_id_idx" ON "actions" USING btree ("bot_id");--> statement-breakpoint
CREATE INDEX "bot_stats_bot_id_idx" ON "bot_stats" USING btree ("bot_id");--> statement-breakpoint
CREATE INDEX "bot_stats_opponent_bot_id_idx" ON "bot_stats" USING btree ("opponent_bot_id");--> statement-breakpoint
CREATE INDEX "bots_user_id_idx" ON "bots" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "hand_players_hand_id_idx" ON "hand_players" USING btree ("hand_id");--> statement-breakpoint
CREATE INDEX "hand_players_bot_id_idx" ON "hand_players" USING btree ("bot_id");--> statement-breakpoint
CREATE INDEX "hands_table_id_idx" ON "hands" USING btree ("table_id");--> statement-breakpoint
CREATE INDEX "hands_started_at_idx" ON "hands" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "table_seats_table_id_idx" ON "table_seats" USING btree ("table_id");--> statement-breakpoint
CREATE INDEX "table_seats_bot_id_idx" ON "table_seats" USING btree ("bot_id");