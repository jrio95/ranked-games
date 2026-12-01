import { GAME_IDS } from '@ranked/games';
import { z } from 'zod';

/**
 * API contracts shared by the app and the server. The server validates every
 * request with these schemas; the app uses the inferred types.
 */

export const GameIdSchema = z.enum(GAME_IDS);
export const DayKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
export const ModeSchema = z.enum(['ranked', 'practice']);

/** One input as sent by the app. The game validates the action itself. */
export const GameInputSchema = z.object({
  t: z.number().int().nonnegative(),
  a: z.unknown(),
});

export const StartSessionBody = z.object({
  gameId: GameIdSchema,
  mode: ModeSchema.default('ranked'),
});

export const StartSessionResponse = z.object({
  sessionId: z.uuid(),
  gameId: GameIdSchema,
  gameVersion: z.number().int().positive(),
  day: DayKeySchema,
  mode: ModeSchema,
  /** Seed for this attempt. Ranked attempts share the daily seed. */
  seed: z.string().min(1),
});

export const SubmitSessionBody = z.object({
  inputs: z.array(GameInputSchema).max(2000),
});

export const SubmitSessionResponse = z.object({
  score: z.number().int(),
  breakdown: z.array(z.number().int()),
  /** Null for practice games, which are not ranked. */
  rank: z
    .object({
      position: z.number().int().positive(),
      total: z.number().int().positive(),
      topPercent: z.number().int().min(1).max(100),
      points: z.number().int().min(0).max(1000),
    })
    .nullable(),
});

export const LeaderboardScopeSchema = z.enum(['global', 'friends', 'country']);

export const LeaderboardQuery = z.object({
  day: DayKeySchema.optional(),
  scope: LeaderboardScopeSchema.default('global'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const LeaderboardEntry = z.object({
  position: z.number().int().positive(),
  playerId: z.string(),
  handle: z.string(),
  score: z.number().int(),
});

export const LeaderboardResponse = z.object({
  gameId: GameIdSchema,
  day: DayKeySchema,
  scope: LeaderboardScopeSchema,
  total: z.number().int().nonnegative(),
  entries: z.array(LeaderboardEntry),
  me: LeaderboardEntry.nullable(),
});

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

export type GameIdDto = z.infer<typeof GameIdSchema>;
export type StartSessionBodyDto = z.input<typeof StartSessionBody>;
export type StartSessionResponseDto = z.infer<typeof StartSessionResponse>;
export type SubmitSessionBodyDto = z.infer<typeof SubmitSessionBody>;
export type SubmitSessionResponseDto = z.infer<typeof SubmitSessionResponse>;
export type LeaderboardQueryDto = z.input<typeof LeaderboardQuery>;
export type LeaderboardEntryDto = z.infer<typeof LeaderboardEntry>;
export type LeaderboardResponseDto = z.infer<typeof LeaderboardResponse>;
export type ApiErrorDto = z.infer<typeof ApiErrorSchema>;
