import { reactionGame } from '@ranked/games';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { Leaderboards } from '../src/services/leaderboards';
import { MemoryRankStore } from '../src/services/rank-store';

const DAY = '2026-12-01';

function setup(opts: { redisUp?: boolean } = {}) {
  const leaderboards = new Leaderboards(new MemoryRankStore());
  const app = createApp({
    leaderboards,
    players: {
      handles: async (ids) => new Map(ids.map((id) => [id, `@${id}`])),
    },
    health: { db: async () => true, redis: async () => opts.redisUp ?? true },
    now: () => new Date(`${DAY}T12:00:00Z`),
    corsOrigins: ['https://ranked.example'],
    version: 'test',
    log: () => {},
  });
  return { app, leaderboards };
}

describe('API', () => {
  it('reports healthy when every dependency answers', async () => {
    const res = await setup().app.request('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      status: 'ok',
      version: 'test',
      checks: { db: true, redis: true },
    });
  });

  it('reports degraded with 503 when a dependency is down', async () => {
    const res = await setup({ redisUp: false }).app.request('/health');
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ status: 'degraded', checks: { redis: false } });
  });

  it('lists the games', async () => {
    const res = await setup().app.request('/v1/games');
    expect(await res.json()).toEqual({
      games: [
        { id: 'reaction', version: 1, scoreOrder: 'asc', scoreUnit: 'ms' },
        { id: 'dodge', version: 1, scoreOrder: 'desc', scoreUnit: 'ms' },
      ],
    });
  });

  it("serves today's global leaderboard with handles", async () => {
    const { app, leaderboards } = setup();
    await leaderboards.record(reactionGame, DAY, 'ana', 240, new Date(`${DAY}T08:00:00Z`));
    await leaderboards.record(reactionGame, DAY, 'bea', 260, new Date(`${DAY}T09:00:00Z`));

    const res = await app.request('/v1/leaderboards/reaction?limit=1');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      gameId: 'reaction',
      day: DAY,
      scope: 'global',
      total: 2,
      entries: [{ position: 1, playerId: 'ana', handle: '@ana', score: 240 }],
      me: null,
    });
  });

  it('answers bad requests with a clear error', async () => {
    const res = await setup().app.request('/v1/leaderboards/chess');
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: 'invalid_request' } });

    const bad = await setup().app.request('/v1/leaderboards/reaction?day=yesterday');
    expect(bad.status).toBe(400);
  });

  it('says plainly when a scope is not built yet', async () => {
    const res = await setup().app.request('/v1/leaderboards/reaction?scope=friends');
    expect(res.status).toBe(501);
    expect(await res.json()).toMatchObject({ error: { code: 'http_501' } });
  });

  it('allows the web app origin and no other', async () => {
    const { app } = setup();
    const allowed = await app.request('/v1/games', {
      headers: { Origin: 'https://ranked.example' },
    });
    expect(allowed.headers.get('access-control-allow-origin')).toBe('https://ranked.example');
    const denied = await app.request('/v1/games', { headers: { Origin: 'https://evil.example' } });
    expect(denied.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('returns JSON for unknown routes', async () => {
    const res = await setup().app.request('/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: 'not_found', message: 'Not found' } });
  });
});
