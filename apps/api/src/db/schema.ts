import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const players = pgTable(
  'players',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Public @handle, unique without regard to case. */
    handle: text('handle').notNull(),
    displayName: text('display_name'),
    /** ISO 3166-1 alpha-2, optional. */
    country: text('country'),
    /** SHA-256 of the device's secret token. The token itself is never stored. */
    tokenHash: text('token_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('players_handle_lower_idx').on(sql`lower(${t.handle})`),
    uniqueIndex('players_token_hash_idx').on(t.tokenHash),
    check('players_country_format', sql`${t.country} is null or ${t.country} ~ '^[A-Z]{2}$'`),
  ],
);

/**
 * One attempt at one game. A ranked attempt is created when the game starts,
 * so quitting halfway never gives a second chance.
 */
export const gameSessions = pgTable(
  'game_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    playerId: uuid('player_id')
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    gameId: text('game_id').notNull(),
    gameVersion: integer('game_version').notNull(),
    mode: text('mode', { enum: ['ranked', 'practice'] }).notNull(),
    /** UTC day of the daily challenge. */
    day: date('day', { mode: 'string' }).notNull(),
    seed: text('seed').notNull(),
    status: text('status', { enum: ['started', 'submitted', 'rejected'] })
      .notNull()
      .default('started'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    score: integer('score'),
    flags: text('flags').array().notNull().default(sql`'{}'::text[]`),
    /** The raw input log, kept for audits and replays. */
    inputs: jsonb('inputs'),
    /** Platform, app version and device class reported by the app. */
    client: jsonb('client'),
  },
  (t) => [
    uniqueIndex('game_sessions_one_ranked_per_day_idx')
      .on(t.playerId, t.gameId, t.day)
      .where(sql`${t.mode} = 'ranked'`),
    index('game_sessions_daily_scores_idx')
      .on(t.gameId, t.gameVersion, t.day, t.score)
      .where(sql`${t.mode} = 'ranked' and ${t.status} = 'submitted'`),
    index('game_sessions_player_idx').on(t.playerId, t.startedAt),
    check('game_sessions_score_nonnegative', sql`${t.score} is null or ${t.score} >= 0`),
  ],
);

export type Player = typeof players.$inferSelect;
export type GameSession = typeof gameSessions.$inferSelect;
