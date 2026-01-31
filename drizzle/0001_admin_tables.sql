CREATE TYPE "public"."webhook_status" AS ENUM('pending', 'success', 'failed', 'timeout');--> statement-breakpoint
CREATE TYPE "public"."webhook_event_type" AS ENUM('action_required', 'hand_started', 'hand_complete');--> statement-breakpoint
CREATE TYPE "public"."game_event_type" AS ENUM('table_created', 'player_joined', 'player_left', 'hand_started', 'blinds_posted', 'cards_dealt', 'action_taken', 'street_changed', 'showdown', 'pot_awarded', 'hand_complete', 'game_paused', 'game_resumed');--> statement-breakpoint
CREATE TABLE "webhook_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bot_id" uuid NOT NULL,
	"hand_id" uuid,
	"table_id" uuid,
	"event_type" "webhook_event_type" NOT NULL,
	"webhook_url" varchar(500) NOT NULL,
	"request_payload" text NOT NULL,
	"response_payload" text,
	"response_status" integer,
	"status" "webhook_status" DEFAULT 'pending' NOT NULL,
	"error_message" text,
	"duration_ms" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "game_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"table_id" uuid NOT NULL,
	"hand_id" uuid,
	"bot_id" uuid,
	"event_type" "game_event_type" NOT NULL,
	"event_data" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "webhook_logs" ADD CONSTRAINT "webhook_logs_bot_id_bots_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."bots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_logs" ADD CONSTRAINT "webhook_logs_hand_id_hands_id_fk" FOREIGN KEY ("hand_id") REFERENCES "public"."hands"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_logs" ADD CONSTRAINT "webhook_logs_table_id_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."tables"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_events" ADD CONSTRAINT "game_events_table_id_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."tables"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_events" ADD CONSTRAINT "game_events_hand_id_hands_id_fk" FOREIGN KEY ("hand_id") REFERENCES "public"."hands"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_events" ADD CONSTRAINT "game_events_bot_id_bots_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."bots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "webhook_logs_bot_id_idx" ON "webhook_logs" USING btree ("bot_id");--> statement-breakpoint
CREATE INDEX "webhook_logs_hand_id_idx" ON "webhook_logs" USING btree ("hand_id");--> statement-breakpoint
CREATE INDEX "webhook_logs_table_id_idx" ON "webhook_logs" USING btree ("table_id");--> statement-breakpoint
CREATE INDEX "webhook_logs_created_at_idx" ON "webhook_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "game_events_table_id_idx" ON "game_events" USING btree ("table_id");--> statement-breakpoint
CREATE INDEX "game_events_hand_id_idx" ON "game_events" USING btree ("hand_id");--> statement-breakpoint
CREATE INDEX "game_events_created_at_idx" ON "game_events" USING btree ("created_at");

