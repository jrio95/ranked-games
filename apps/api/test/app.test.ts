import type {
  CreatePlayerResponseDto,
  DailyResponseDto,
  LeaderboardResponseDto,
  StartSessionResponseDto,
  SubmitSessionResponseDto,
} from '@ranked/contracts';
import { mathGame, mathProblems, reactionGame } from '@ranked/games';
import { describe, expect, it } from 'vitest';
import { createApp, SUBMIT_WINDOW_MS } from '../src/app';
import { dailySeed } from '../src/lib/seed';
import { MemoryPlayerStore } from '../src/services/accounts';
import { Leaderboards } from '../src/services/leaderboards';
import { MemoryRankStore } from '../src/services/rank-store';
import { MemoryRateLimiter } from '../src/services/rate-limit';
import { MemorySessionStore } from '../src/services/sessions';

const DAY = '2026-12-01';
const SECRET = 'test-secret-'.padEnd(40, 'x');

function setup(opts: { redisUp?: boolean } = {}) {
  let clock = new Date(`${DAY}T12:00:00Z`);
  const leaderboards = new Leaderboards(new MemoryRankStore());
  const sessions = new MemorySessionStore();
  const app = createApp({
    leaderboards,
    players: new MemoryPlayerStore(),
    sessions,
    limiter: new MemoryRateLimiter(),
    seedSecret: SECRET,
    health: { db: async () => true, redis: async () => opts.redisUp ?? true },
    now: () => clock,
    corsOrigins: ['https://ranked.example'],
    version: 'test',
    log: () => {},
  });
  const tick = (ms: number) => {
    clock = new Date(clock.getTime() + ms);
  };
  return { app, leaderboards, sessions, tick };
}

type App = ReturnType<typeof setup>['app'];

const json = (method: string, body: unknown, headers: Record<string, string> = {}) => ({
  method,
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

async function join(app: App, ip = '203.0.113.7') {
  const res = await app.request('/v1/players', { method: 'POST', headers: { 'X-Real-IP': ip } });
  expect(res.status).toBe(201);
  const body = (await res.json()) as CreatePlayerResponseDto;
  return { ...body, auth: { Authorization: `Bearer ${body.token}` } };
}

async function start(app: App, auth: Record<string, string>, gameId = 'math', mode = 'ranked') {
  const res = await app.request('/v1/sessions', json('POST', { gameId, mode }, auth));
  return { res, body: (await res.json()) as StartSessionResponseDto };
}

/** Answers the first `right` problems right and the next `wrong` ones wrong, one a second. */
function mathInputs(seed: string, right: number, wrong = 0) {
  return mathProblems(seed)
    .slice(0, right + wrong)
    .map((p, i) => ({ t: 1000 * (i + 1), a: i < right ? p.answer : p.answer + 1 }));
}

describe('health and catalogue', () => {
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
        { id: 'math', version: 1, scoreOrder: 'desc', scoreUnit: 'points' },
        { id: 'digits', version: 1, scoreOrder: 'desc', scoreUnit: 'points' },
        { id: 'dodge', version: 1, scoreOrder: 'desc', scoreUnit: 'ms' },
      ],
    });
  });
});

describe('guest players', () => {
  it('creates a guest with a token that identifies it from then on', async () => {
    const { app } = setup();
    const ana = await join(app);
    expect(ana.player.handle).toMatch(/^Jugador\d{5}$/);
    expect(ana.token).toMatch(/^rg_/);
    const res = await app.request('/v1/me', { headers: ana.auth });
    expect(await res.json()).toEqual(ana.player);
  });

  it('refuses requests without a valid token', async () => {
    const { app } = setup();
    expect((await app.request('/v1/me')).status).toBe(401);
    const forged = await app.request('/v1/me', { headers: { Authorization: 'Bearer rg_nope' } });
    expect(forged.status).toBe(401);
    expect(await forged.json()).toMatchObject({ error: { code: 'unauthorized' } });
  });

  it('lets a player pick a free name', async () => {
    const { app } = setup();
    const ana = await join(app);
    const bea = await join(app);
    const renamed = await app.request('/v1/me', json('PATCH', { handle: 'Ana_ñ' }, ana.auth));
    expect(await renamed.json()).toEqual({ id: ana.player.id, handle: 'Ana_ñ' });
    const clash = await app.request('/v1/me', json('PATCH', { handle: 'ANA_Ñ' }, bea.auth));
    expect(clash.status).toBe(409);
    expect(await clash.json()).toMatchObject({ error: { code: 'handle_taken' } });
    const bad = await app.request('/v1/me', json('PATCH', { handle: 'a b' }, bea.auth));
    expect(bad.status).toBe(400);
  });

  it('limits new accounts per network', async () => {
    const { app } = setup();
    for (let i = 0; i < 20; i++) await join(app, '198.51.100.1');
    const res = await app.request('/v1/players', {
      method: 'POST',
      headers: { 'X-Real-IP': '198.51.100.1' },
    });
    expect(res.status).toBe(429);
    await join(app, '198.51.100.2');
  });
});

describe('ranked games', () => {
  it('plays the daily seed once, verifies the score and ranks it', async () => {
    const { app, tick } = setup();
    const ana = await join(app);
    const { res, body } = await start(app, ana.auth);
    expect(res.status).toBe(201);
    expect(body).toMatchObject({ gameId: 'math', gameVersion: 1, day: DAY, mode: 'ranked' });
    expect(body.seed).toBe(dailySeed(SECRET, 'math', 1, DAY));

    const again = await start(app, ana.auth);
    expect(again.res.status).toBe(409);
    expect(again.body).toMatchObject({ error: { code: 'already_played' } });

    tick(61_000);
    const inputs = mathInputs(body.seed, 5, 1);
    const submit = await app.request(
      `/v1/sessions/${body.sessionId}/submit`,
      json('POST', { inputs, client: { platform: 'android', appVersion: '0.1.0' } }, ana.auth),
    );
    expect(submit.status).toBe(200);
    expect((await submit.json()) as SubmitSessionResponseDto).toEqual({
      score: 4,
      breakdown: [5, 1],
      rank: { position: 1, total: 1, topPercent: 100, points: 1000 },
    });

    const twice = await app.request(
      `/v1/sessions/${body.sessionId}/submit`,
      json('POST', { inputs }, ana.auth),
    );
    expect(twice.status).toBe(409);
    expect(await twice.json()).toMatchObject({ error: { code: 'session_closed' } });
  });

  it('ranks everyone against the same seed and shows each player their place', async () => {
    const { app, tick } = setup();
    const ana = await join(app);
    const bea = await join(app);
    const a = await start(app, ana.auth);
    const b = await start(app, bea.auth);
    expect(a.body.seed).toBe(b.body.seed);
    tick(61_000);
    await app.request(
      `/v1/sessions/${a.body.sessionId}/submit`,
      json('POST', { inputs: mathInputs(a.body.seed, 3) }, ana.auth),
    );
    const late = await app.request(
      `/v1/sessions/${b.body.sessionId}/submit`,
      json('POST', { inputs: mathInputs(b.body.seed, 7) }, bea.auth),
    );
    expect(((await late.json()) as SubmitSessionResponseDto).rank).toEqual({
      position: 1,
      total: 2,
      topPercent: 50,
      points: 1000,
    });

    const board = (await (
      await app.request('/v1/leaderboards/math', { headers: ana.auth })
    ).json()) as LeaderboardResponseDto;
    expect(board.entries.map((e) => [e.handle, e.score])).toEqual([
      [bea.player.handle, 7],
      [ana.player.handle, 3],
    ]);
    expect(board.me).toEqual({
      position: 2,
      playerId: ana.player.id,
      handle: ana.player.handle,
      score: 3,
    });
  });

  it("sums the day's points and shows what is left to play", async () => {
    const { app, tick } = setup();
    const ana = await join(app);
    const empty = (await (
      await app.request('/v1/daily', { headers: ana.auth })
    ).json()) as DailyResponseDto;
    expect(empty).toMatchObject({ day: DAY, points: 0, resetsAt: '2026-12-02T00:00:00.000Z' });
    expect(empty.games.map((g) => g.status)).toEqual(['new', 'new', 'new', 'new']);

    const math = await start(app, ana.auth);
    await start(app, ana.auth, 'reaction');
    tick(61_000);
    await app.request(
      `/v1/sessions/${math.body.sessionId}/submit`,
      json('POST', { inputs: mathInputs(math.body.seed, 2) }, ana.auth),
    );
    const daily = (await (
      await app.request('/v1/daily', { headers: ana.auth })
    ).json()) as DailyResponseDto;
    expect(daily.points).toBe(1000);
    expect(daily.games).toEqual([
      { gameId: 'reaction', status: 'started', score: null, rank: null },
      {
        gameId: 'math',
        status: 'done',
        score: 2,
        rank: { position: 1, total: 1, topPercent: 100, points: 1000 },
      },
      { gameId: 'digits', status: 'new', score: null, rank: null },
      { gameId: 'dodge', status: 'new', score: null, rank: null },
    ]);
  });

  it('scores an abandoned game as played with no input once its time is up', async () => {
    const { app, tick, leaderboards } = setup();
    const ana = await join(app);
    const { body } = await start(app, ana.auth, 'reaction');
    tick(reactionGame.limits.maxDurationMs + SUBMIT_WINDOW_MS + 1);
    const daily = (await (
      await app.request('/v1/daily', { headers: ana.auth })
    ).json()) as DailyResponseDto;
    // Five misses at 1,000 ms each.
    expect(daily.games[0]).toMatchObject({ gameId: 'reaction', status: 'done', score: 1000 });
    expect(await leaderboards.total(reactionGame, DAY)).toBe(1);
    const late = await app.request(
      `/v1/sessions/${body.sessionId}/submit`,
      json('POST', { inputs: [{ t: 2000, a: 'tap' }] }, ana.auth),
    );
    expect(late.status).toBe(409);
  });

  it('rejects inputs dated after they could have happened, or out of order', async () => {
    const { app, tick, leaderboards } = setup();
    const ana = await join(app);
    const first = await start(app, ana.auth);
    tick(10_000);
    const ahead = await app.request(
      `/v1/sessions/${first.body.sessionId}/submit`,
      json('POST', { inputs: [{ t: 30_000, a: 5 }] }, ana.auth),
    );
    expect(ahead.status).toBe(422);
    expect(await ahead.json()).toMatchObject({ error: { code: 'rejected' } });

    const second = await start(app, ana.auth, 'reaction');
    tick(40_000);
    const unsorted = await app.request(
      `/v1/sessions/${second.body.sessionId}/submit`,
      json(
        'POST',
        {
          inputs: [
            { t: 3000, a: 'tap' },
            { t: 2000, a: 'tap' },
          ],
        },
        ana.auth,
      ),
    );
    expect(unsorted.status).toBe(422);
    expect(await leaderboards.total(mathGame, DAY)).toBe(0);
  });

  it("hides other players' games", async () => {
    const { app } = setup();
    const ana = await join(app);
    const bea = await join(app);
    const { body } = await start(app, ana.auth);
    const res = await app.request(
      `/v1/sessions/${body.sessionId}/submit`,
      json('POST', { inputs: [] }, bea.auth),
    );
    expect(res.status).toBe(404);
  });

  it('opens a new attempt with a new seed the next day', async () => {
    const { app, tick } = setup();
    const ana = await join(app);
    const today = await start(app, ana.auth);
    tick(24 * 3600_000);
    const tomorrow = await start(app, ana.auth);
    expect(tomorrow.res.status).toBe(201);
    expect(tomorrow.body.day).toBe('2026-12-02');
    expect(tomorrow.body.seed).not.toBe(today.body.seed);
  });

  it('allows unlimited practice, never ranked', async () => {
    const { app, tick } = setup();
    const ana = await join(app);
    const one = await start(app, ana.auth, 'math', 'practice');
    const two = await start(app, ana.auth, 'math', 'practice');
    expect(one.body.seed).toMatch(/^practice:/);
    expect(one.body.seed).not.toBe(two.body.seed);
    tick(61_000);
    const res = await app.request(
      `/v1/sessions/${one.body.sessionId}/submit`,
      json('POST', { inputs: mathInputs(one.body.seed, 2) }, ana.auth),
    );
    expect(await res.json()).toEqual({ score: 2, breakdown: [2, 0], rank: null });
  });

  it('refuses oversized bodies', async () => {
    const { app } = setup();
    const ana = await join(app);
    const res = await app.request(
      '/v1/me',
      json('PATCH', { handle: 'Ana', padding: 'x'.repeat(20_000) }, ana.auth),
    );
    expect(res.status).toBe(413);
  });
});

describe('leaderboards', () => {
  it("serves today's global leaderboard with handles", async () => {
    const { app, leaderboards } = setup();
    const ana = await join(app);
    await leaderboards.record(reactionGame, DAY, ana.player.id, 240, new Date(`${DAY}T08:00:00Z`));
    await leaderboards.record(reactionGame, DAY, 'gone', 260, new Date(`${DAY}T09:00:00Z`));

    const res = await app.request('/v1/leaderboards/reaction?limit=1');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      gameId: 'reaction',
      day: DAY,
      scope: 'global',
      total: 2,
      entries: [{ position: 1, playerId: ana.player.id, handle: ana.player.handle, score: 240 }],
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
});

describe('web', () => {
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
