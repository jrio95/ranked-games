import { GAME_IDS } from '@ranked/games';
import { z } from 'zod';

/**
 * API contracts shared by the app and the server. The server validates every
 * request with these schemas; the app uses the inferred types.
 */

export const GameIdSchema = z.enum(GAME_IDS);
export const DayKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
export const ModeSchema = z.enum(['ranked', 'practice']);

/** Public name: 3 to 16 letters, digits or underscores. Accents and ñ are fine. */
export const HandleSchema = z
  .string()
  .trim()
  .regex(/^[\p{L}\p{N}_]{3,16}$/u, 'Use 3 to 16 letters, digits or underscores');

export const Player = z.object({
  id: z.uuid(),
  handle: z.string(),
});

/** A guest account. The token is shown once and identifies the device from then on. */
export const CreatePlayerResponse = z.object({
  player: Player,
  token: z.string().min(32),
});

export const UpdateMeBody = z.object({ handle: HandleSchema });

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

export const ClientInfo = z.object({
  platform: z.enum(['ios', 'android', 'web']),
  appVersion: z.string().max(32),
});

export const SubmitSessionBody = z.object({
  /** Esquiva keeps one input per 8 ms tick: 7,501 at most. */
  inputs: z.array(GameInputSchema).max(8000),
  client: ClientInfo.optional(),
});

export const Rank = z.object({
  position: z.number().int().positive(),
  total: z.number().int().positive(),
  topPercent: z.number().int().min(1).max(100),
  points: z.number().int().min(0).max(1000),
});

export const SubmitSessionResponse = z.object({
  score: z.number().int(),
  breakdown: z.array(z.number().int()),
  /** Null for practice games, which are not ranked. */
  rank: Rank.nullable(),
});

/** Today's challenge for one player. */
export const DailyGame = z.object({
  gameId: GameIdSchema,
  /** new: not tried yet. started: the attempt is in play or was abandoned. done: scored. */
  status: z.enum(['new', 'started', 'done']),
  score: z.number().int().nullable(),
  /** Live position among everyone who played today. */
  rank: Rank.nullable(),
});

export const DailyResponse = z.object({
  day: DayKeySchema,
  /** Next reset, ISO 8601. */
  resetsAt: z.iso.datetime(),
  games: z.array(DailyGame),
  /** Sum of today's points, 0 to 1,000 per game. */
  points: z.number().int().nonnegative(),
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
  /** The caller's own entry, when they sent their token and played that day. */
  me: LeaderboardEntry.nullable(),
});

/** Error codes the app reacts to. Others are generic failures. */
export const ERROR_CODES = {
  invalidRequest: 'invalid_request',
  unauthorized: 'unauthorized',
  notFound: 'not_found',
  handleTaken: 'handle_taken',
  alreadyPlayed: 'already_played',
  sessionClosed: 'session_closed',
  rejected: 'rejected',
  tooManyRequests: 'too_many_requests',
} as const;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

export type GameIdDto = z.infer<typeof GameIdSchema>;
export type PlayerDto = z.infer<typeof Player>;
export type CreatePlayerResponseDto = z.infer<typeof CreatePlayerResponse>;
export type UpdateMeBodyDto = z.input<typeof UpdateMeBody>;
export type StartSessionBodyDto = z.input<typeof StartSessionBody>;
export type StartSessionResponseDto = z.infer<typeof StartSessionResponse>;
export type ClientInfoDto = z.infer<typeof ClientInfo>;
export type SubmitSessionBodyDto = z.infer<typeof SubmitSessionBody>;
export type SubmitSessionResponseDto = z.infer<typeof SubmitSessionResponse>;
export type RankDto = z.infer<typeof Rank>;
export type DailyGameDto = z.infer<typeof DailyGame>;
export type DailyResponseDto = z.infer<typeof DailyResponse>;
export type LeaderboardQueryDto = z.input<typeof LeaderboardQuery>;
export type LeaderboardEntryDto = z.infer<typeof LeaderboardEntry>;
export type LeaderboardResponseDto = z.infer<typeof LeaderboardResponse>;
export type ApiErrorDto = z.infer<typeof ApiErrorSchema>;
