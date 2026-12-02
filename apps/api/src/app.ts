import { zValidator } from '@hono/zod-validator';
import {
  type ApiErrorDto,
  GameIdSchema,
  LeaderboardQuery,
  type LeaderboardResponseDto,
} from '@ranked/contracts';
import { dayKey, GAMES } from '@ranked/games';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { type RequestIdVariables, requestId } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';
import { z } from 'zod';
import type { Leaderboards } from './services/leaderboards';
import type { PlayerDirectory } from './services/players';

export interface AppDeps {
  readonly leaderboards: Leaderboards;
  readonly players: PlayerDirectory;
  readonly health: {
    readonly db: () => Promise<boolean>;
    readonly redis: () => Promise<boolean>;
  };
  readonly now?: () => Date;
  readonly corsOrigins?: readonly string[];
  readonly version?: string;
  readonly log?: (line: Record<string, unknown>) => void;
}

const errorBody = (code: string, message: string): ApiErrorDto => ({ error: { code, message } });

/** zValidator that answers with the API's error shape instead of raw Zod output. */
const validate = <T extends z.ZodType>(target: 'param' | 'query' | 'json', schema: T) =>
  zValidator(target, schema, (result, c) => {
    if (!result.success) {
      const message = result.error.issues
        .map((i) => `${i.path.join('.') || target}: ${i.message}`)
        .join('; ');
      return c.json(errorBody('invalid_request', message), 400);
    }
  });

export function createApp(deps: AppDeps) {
  const now = deps.now ?? (() => new Date());
  const log = deps.log ?? ((line: Record<string, unknown>) => console.log(JSON.stringify(line)));
  const app = new Hono<{ Variables: RequestIdVariables }>();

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
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
      maxAge: 600,
    }),
  );

  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json(errorBody(`http_${err.status}`, err.message), err.status);
    }
    log({ level: 'error', msg: err.message, stack: err.stack, requestId: c.get('requestId') });
    return c.json(errorBody('internal', 'Internal error'), 500);
  });

  app.notFound((c) => c.json(errorBody('not_found', 'Not found'), 404));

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
        const [top, total] = await Promise.all([
          deps.leaderboards.top(game, day, limit),
          deps.leaderboards.total(game, day),
        ]);
        const handles = await deps.players.handles(top.map((e) => e.playerId));
        const body: LeaderboardResponseDto = {
          gameId,
          day,
          scope,
          total,
          entries: top.map((e) => ({ ...e, handle: handles.get(e.playerId) ?? 'jugador' })),
          me: null,
        };
        return c.json(body);
      },
    );

  return routes;
}

/** Route types for a typed client (`hc<AppType>` from `hono/client`). */
export type AppType = ReturnType<typeof createApp>;
