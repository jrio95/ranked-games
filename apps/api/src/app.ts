import { zValidator } from '@hono/zod-validator';
import {
  type ApiErrorDto,
  type CreatePlayerResponseDto,
  type DailyGameDto,
  type DailyResponseDto,
  ERROR_CODES,
  GameIdSchema,
  LeaderboardQuery,
  type LeaderboardResponseDto,
  type PlayerDto,
  StartSessionBody,
  type StartSessionResponseDto,
  SubmitSessionBody,
  type SubmitSessionResponseDto,
  UpdateMeBody,
} from '@ranked/contracts';
import {
  type AnyGame,
  dayKey,
  GAME_IDS,
  GAMES,
  type GameInput,
  getGame,
  msUntilNextDay,
  replay,
} from '@ranked/games';
import { type Context, Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { type RequestIdVariables, requestId } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { z } from 'zod';
import { dailySeed } from './lib/seed';
import {
  guestHandle,
  hashToken,
  newToken,
  type PlayerRecord,
  type PlayerStore,
} from './services/accounts';
import type { Leaderboards } from './services/leaderboards';
import type { RateLimiter } from './services/rate-limit';
import type { SessionRecord, SessionStore } from './services/sessions';

/** How long after a game's longest possible duration the app may still submit it. */
export const SUBMIT_WINDOW_MS = 10 * 60_000;
/** Input times may run this far ahead of the server's clock (device clocks drift). */
export const CLOCK_SLACK_MS = 5_000;
const NEW_PLAYERS_PER_HOUR = 20;

export interface AppDeps {
  readonly leaderboards: Leaderboards;
  readonly players: PlayerStore;
  readonly sessions: SessionStore;
  readonly limiter: RateLimiter;
  /** Secret behind the daily seeds. Without it nobody can compute tomorrow's games. */
  readonly seedSecret: string;
  readonly health: {
    readonly db: () => Promise<boolean>;
    readonly redis: () => Promise<boolean>;
  };
  readonly now?: () => Date;
  readonly corsOrigins?: readonly string[];
  readonly version?: string;
  readonly log?: (line: Record<string, unknown>) => void;
}

type AppEnv = { Variables: RequestIdVariables & { player: PlayerRecord | null } };

/** A failure the app can act on, sent as `{ error: { code, message } }`. */
class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const errorBody = (code: string, message: string): ApiErrorDto => ({ error: { code, message } });

/** zValidator that answers with the API's error shape instead of raw Zod output. */
const validate = <T extends z.ZodType>(target: 'param' | 'query' | 'json', schema: T) =>
  zValidator(target, schema, (result, c) => {
    if (!result.success) {
      const message = result.error.issues
        .map((i) => `${i.path.join('.') || target}: ${i.message}`)
        .join('; ');
      return c.json(errorBody(ERROR_CODES.invalidRequest, message), 400);
    }
  });

const tooLarge = (c: Context) => c.json(errorBody('payload_too_large', 'Request too large'), 413);

/** The signed-in player. Only call it after `requirePlayer`. */
function me(c: Context<AppEnv>): PlayerRecord {
  const player = c.get('player');
  if (!player) throw new ApiError(401, ERROR_CODES.unauthorized, 'Missing or invalid token');
  return player;
}

export function createApp(deps: AppDeps) {
  const now = deps.now ?? (() => new Date());
  const log = deps.log ?? ((line: Record<string, unknown>) => console.log(JSON.stringify(line)));
  const app = new Hono<AppEnv>();

  app.use('*', requestId());
  app.use('*', async (c, next) => {
    const started = performance.now();
    await next();
    log({
      level: 'info',
      msg: 'request',
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      ms: Math.round(performance.now() - started),
      requestId: c.get('requestId'),
    });
  });
  app.use('*', secureHeaders());
  app.use(
    '/v1/*',
    cors({
      origin: [...(deps.corsOrigins ?? [])],
      allowMethods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
      maxAge: 600,
    }),
  );
  // A full game of Esquiva is about 150 KB of inputs. Everything else is tiny.
  const smallBody = bodyLimit({ maxSize: 16 * 1024, onError: tooLarge });
  const gameBody = bodyLimit({ maxSize: 512 * 1024, onError: tooLarge });
  app.use('/v1/*', (c, next) => (c.req.path.endsWith('/submit') ? gameBody : smallBody)(c, next));
  // Identifies the player when the request carries a token. Routes decide if one is required.
  app.use('/v1/*', async (c, next) => {
    const header = c.req.header('authorization');
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
    c.set('player', token ? await deps.players.byTokenHash(hashToken(token)) : null);
    await next();
  });

  const requirePlayer: MiddlewareHandler<AppEnv> = async (c, next) => {
    me(c);
    await next();
  };

  app.onError((err, c) => {
    if (err instanceof ApiError) return c.json(errorBody(err.code, err.message), err.status);
    if (err instanceof HTTPException) {
      return c.json(errorBody(`http_${err.status}`, err.message), err.status);
    }
    log({ level: 'error', msg: err.message, stack: err.stack, requestId: c.get('requestId') });
    return c.json(errorBody('internal', 'Internal error'), 500);
  });

  app.notFound((c) => c.json(errorBody(ERROR_CODES.notFound, 'Not found'), 404));

  /**
   * Scores a session from its inputs and closes it. Ranked scores go on the
   * day's leaderboard. Returns null when another request closed it first.
   */
  async function reject(
    session: SessionRecord,
    reason: string,
    inputs: readonly GameInput[],
    client: unknown,
    at: Date,
  ): Promise<{ rejected: string } | null> {
    const closed = await deps.sessions.close(session.id, {
      status: 'rejected',
      score: null,
      flags: [reason],
      inputs,
      client,
      submittedAt: at,
    });
    return closed ? { rejected: reason } : null;
  }

  async function settle(
    session: SessionRecord,
    game: AnyGame,
    inputs: readonly GameInput[],
    client: unknown,
    at: Date,
    flags: readonly string[] = [],
  ): Promise<SubmitSessionResponseDto | { rejected: string } | null> {
    const out = replay(game, session.seed, inputs);
    if (!out.ok) return reject(session, `replay:${out.error}`, inputs, client, at);
    const { score, breakdown } = out.result;
    const closed = await deps.sessions.close(session.id, {
      status: 'submitted',
      score,
      flags: [...flags, ...out.result.flags],
      inputs,
      client,
      submittedAt: at,
    });
    if (!closed) return null;
    if (session.mode !== 'ranked') return { score, breakdown: [...breakdown], rank: null };
    await deps.leaderboards.record(game, session.day, session.playerId, score, at);
    const rank = await deps.leaderboards.rankOf(game, session.day, score);
    return { score, breakdown: [...breakdown], rank };
  }

  /**
   * A ranked game nobody submitted in time counts as played with no input,
   * as the engine plays it out. Quitting a bad game never beats finishing it.
   */
  async function settleIfAbandoned(session: SessionRecord, at: Date): Promise<SessionRecord> {
    const game = getGame(session.gameId);
    if (session.status !== 'started' || !game || game.version !== session.gameVersion) {
      return session;
    }
    const deadline = session.startedAt.getTime() + game.limits.maxDurationMs + SUBMIT_WINDOW_MS;
    if (at.getTime() <= deadline) return session;
    await settle(session, game, [], null, at, ['abandoned']);
    return (await deps.sessions.get(session.id)) ?? session;
  }

  const routes = app
    .get('/health', async (c) => {
      const [db, redis] = await Promise.all([deps.health.db(), deps.health.redis()]);
      const ok = db && redis;
      return c.json(
        { status: ok ? 'ok' : 'degraded', version: deps.version ?? 'dev', checks: { db, redis } },
        ok ? 200 : 503,
      );
    })
    .get('/v1/games', (c) =>
      c.json({
        games: Object.values(GAMES).map((g) => ({
          id: g.id,
          version: g.version,
          scoreOrder: g.scoreOrder,
          scoreUnit: g.scoreUnit,
        })),
      }),
    )
    .post('/v1/players', async (c) => {
      const ip =
        c.req.header('x-real-ip') ?? c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
      if (!(await deps.limiter.hit(`players:${ip ?? 'unknown'}`, NEW_PLAYERS_PER_HOUR, 3600))) {
        throw new ApiError(
          429,
          ERROR_CODES.tooManyRequests,
          'Too many new players from this network. Try again later.',
        );
      }
      const token = newToken();
      for (let attempt = 0; attempt < 4; attempt++) {
        const player = await deps.players.create(guestHandle(attempt), hashToken(token));
        if (player) return c.json({ player, token } satisfies CreatePlayerResponseDto, 201);
      }
      throw new Error('No free guest handle after 4 attempts');
    })
    .get('/v1/me', requirePlayer, (c) => c.json(me(c) satisfies PlayerDto))
    .patch('/v1/me', requirePlayer, validate('json', UpdateMeBody), async (c) => {
      const renamed = await deps.players.rename(me(c).id, c.req.valid('json').handle);
      if (!renamed) throw new ApiError(409, ERROR_CODES.handleTaken, 'That name is taken');
      return c.json(renamed satisfies PlayerDto);
    })
    .get('/v1/daily', requirePlayer, async (c) => {
      const player = me(c);
      const at = now();
      const day = dayKey(at);
      const sessions = await Promise.all(
        (await deps.sessions.rankedOn(player.id, day)).map((s) => settleIfAbandoned(s, at)),
      );
      const games = await Promise.all(
        GAME_IDS.map(async (gameId): Promise<DailyGameDto> => {
          const session = sessions.find((s) => s.gameId === gameId);
          if (!session) return { gameId, status: 'new', score: null, rank: null };
          if (session.status === 'started')
            return { gameId, status: 'started', score: null, rank: null };
          if (session.score === null) return { gameId, status: 'done', score: null, rank: null };
          const rank = await deps.leaderboards.rankOf(GAMES[gameId], day, session.score);
          return { gameId, status: 'done', score: session.score, rank };
        }),
      );
      const body: DailyResponseDto = {
        day,
        resetsAt: new Date(at.getTime() + msUntilNextDay(at)).toISOString(),
        games,
        points: games.reduce((sum, g) => sum + (g.rank?.points ?? 0), 0),
      };
      return c.json(body);
    })
    .post('/v1/sessions', requirePlayer, validate('json', StartSessionBody), async (c) => {
      const player = me(c);
      const { gameId, mode } = c.req.valid('json');
      const game = GAMES[gameId];
      const at = now();
      const day = dayKey(at);
      const seed =
        mode === 'ranked'
          ? dailySeed(deps.seedSecret, game.id, game.version, day)
          : `practice:${crypto.randomUUID()}`;
      const session = await deps.sessions.start({
        playerId: player.id,
        gameId,
        gameVersion: game.version,
        mode,
        day,
        seed,
        startedAt: at,
      });
      if (!session) {
        throw new ApiError(409, ERROR_CODES.alreadyPlayed, 'You already played this game today');
      }
      const body: StartSessionResponseDto = {
        sessionId: session.id,
        gameId,
        gameVersion: game.version,
        day,
        mode,
        seed,
      };
      return c.json(body, 201);
    })
    .post(
      '/v1/sessions/:id/submit',
      requirePlayer,
      validate('param', z.object({ id: z.uuid() })),
      validate('json', SubmitSessionBody),
      async (c) => {
        const player = me(c);
        const { inputs, client } = c.req.valid('json');
        const at = now();
        const found = await deps.sessions.get(c.req.valid('param').id);
        if (!found || found.playerId !== player.id) {
          throw new ApiError(404, ERROR_CODES.notFound, 'No such game');
        }
        const session = await settleIfAbandoned(found, at);
        const game = getGame(session.gameId);
        if (session.status !== 'started' || !game || game.version !== session.gameVersion) {
          throw new ApiError(409, ERROR_CODES.sessionClosed, 'This game is already closed');
        }
        // Inputs cannot be dated after the moment they reached the server.
        const elapsed = at.getTime() - session.startedAt.getTime();
        const latest = inputs.reduce((max, input) => Math.max(max, input.t), 0);
        const outcome =
          latest > elapsed + CLOCK_SLACK_MS
            ? await reject(session, 'clock-ahead', inputs, client, at)
            : await settle(session, game, inputs, client, at);
        if (outcome === null) {
          throw new ApiError(409, ERROR_CODES.sessionClosed, 'This game is already closed');
        }
        if ('rejected' in outcome) {
          log({
            level: 'warn',
            msg: 'rejected game',
            reason: outcome.rejected,
            session: session.id,
          });
          throw new ApiError(
            422,
            ERROR_CODES.rejected,
            `The game could not be verified (${outcome.rejected})`,
          );
        }
        return c.json(outcome satisfies SubmitSessionResponseDto);
      },
    )
    .get(
      '/v1/leaderboards/:gameId',
      validate('param', z.object({ gameId: GameIdSchema })),
      validate('query', LeaderboardQuery),
      async (c) => {
        const { gameId } = c.req.valid('param');
        const { day = dayKey(now()), scope, limit } = c.req.valid('query');
        if (scope !== 'global') {
          throw new HTTPException(501, {
            message: `The ${scope} leaderboard is not available yet`,
          });
        }
        const game = GAMES[gameId];
        const player = c.get('player');
        const [top, total, mine] = await Promise.all([
          deps.leaderboards.top(game, day, limit),
          deps.leaderboards.total(game, day),
          player ? deps.leaderboards.scoresOf(game, day, [player.id]) : new Map<string, number>(),
        ]);
        const myScore = player ? mine.get(player.id) : undefined;
        const myRank =
          player && myScore !== undefined
            ? await deps.leaderboards.rankOf(game, day, myScore)
            : null;
        const handles = await deps.players.handles(top.map((e) => e.playerId));
        const body: LeaderboardResponseDto = {
          gameId,
          day,
          scope,
          total,
          entries: top.map((e) => ({ ...e, handle: handles.get(e.playerId) ?? 'jugador' })),
          me:
            player && myRank && myScore !== undefined
              ? {
                  position: myRank.position,
                  playerId: player.id,
                  handle: player.handle,
                  score: myScore,
                }
              : null,
        };
        return c.json(body);
      },
    );

  return routes;
}

/** Route types for a typed client (`hc<AppType>` from `hono/client`). */
export type AppType = ReturnType<typeof createApp>;
