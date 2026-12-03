ALTER TABLE "players" ADD COLUMN "token_hash" text NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "players_token_hash_idx" ON "players" USING btree ("token_hash");