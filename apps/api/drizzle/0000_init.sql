CREATE TABLE "game_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"game_id" text NOT NULL,
	"game_version" integer NOT NULL,
	"mode" text NOT NULL,
	"day" date NOT NULL,
	"seed" text NOT NULL,
	"status" text DEFAULT 'started' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone,
	"score" integer,
	"flags" text[] DEFAULT '{}'::text[] NOT NULL,
	"inputs" jsonb,
	"client" jsonb,
	CONSTRAINT "game_sessions_score_nonnegative" CHECK ("game_sessions"."score" is null or "game_sessions"."score" >= 0)
);
--> statement-breakpoint
CREATE TABLE "players" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"handle" text NOT NULL,
	"display_name" text,
	"country" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "players_country_format" CHECK ("players"."country" is null or "players"."country" ~ '^[A-Z]{2}$')
);
--> statement-breakpoint
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "game_sessions_one_ranked_per_day_idx" ON "game_sessions" USING btree ("player_id","game_id","day") WHERE "game_sessions"."mode" = 'ranked';--> statement-breakpoint
CREATE INDEX "game_sessions_daily_scores_idx" ON "game_sessions" USING btree ("game_id","game_version","day","score") WHERE "game_sessions"."mode" = 'ranked' and "game_sessions"."status" = 'submitted';--> statement-breakpoint
CREATE INDEX "game_sessions_player_idx" ON "game_sessions" USING btree ("player_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "players_handle_lower_idx" ON "players" USING btree (lower("handle"));