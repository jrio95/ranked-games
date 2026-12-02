import { reactionGame } from '@ranked/games';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb } from '../src/db/client';
import { gameSessions, players } from '../src/db/schema';
import { DbPlayerStore } from '../src/services/accounts';
import { Leaderboards } from '../src/services/leaderboards';
import { RedisRankStore } from '../src/services/redis-rank-store';
import { DbSessionStore } from '../src/services/sessions';

/**
 * Runs against real Redis and Postgres when TEST_REDIS_URL and
 * TEST_DATABASE_URL are set (CI provides both). Skipped otherwise.
 * The Postgres suite rebuilds the schema, so it only accepts a database
 * whose name ends in _test. The Redis suite only touches its own key.
 */
const redisUrl = process.env.TEST_REDIS_URL;
const databaseUrl = process.env.TEST_DATABASE_URL;
/** A day no real leaderboard uses. */
const DAY = '2000-01-01';

if (databaseUrl && !new URL(databaseUrl).pathname.endsWith('_test')) {
  throw new Error(
    'TEST_DATABASE_URL must name a database ending in _test: the tests drop its schema.',
  );
}

describe.skipIf(!redisUrl)('RedisRankStore on real Redis', () => {
  let redis: Redis;
  let boards: Leaderboards;

  beforeAll(async () => {
    redis = new Redis(redisUrl as string);
    boards = new Leaderboards(new RedisRankStore(redis));
    await redis.del(boards.key(reactionGame, DAY));
  });

  afterAll(async () => {
    await redis.del(boards.key(reactionGame, DAY));
    await redis.quit();
  });

  it('matches the in-memory rules for order, ties and percentiles', async () => {
    const t = (time: string) => new Date(`${DAY}T${time}Z`);
    expect(await boards.record(reactionGame, DAY, 'bea', 300, t('08:00:00'))).toBe(true);
    expect(await boards.record(reactionGame, DAY, 'bea', 100, t('08:01:00'))).toBe(false);
    await boards.record(reactionGame, DAY, 'carl', 250, t('10:00:00'));
    await boards.record(reactionGame, DAY, 'dani', 250, t('09:00:00'));
    await boards.record(reactionGame, DAY, 'eva', 400, t('07:00:00'));

    expect(await boards.top(reactionGame, DAY, 3)).toEqual([
      { position: 1, playerId: 'dani', score: 250 },
      { position: 1, playerId: 'carl', score: 250 },
      { position: 3, playerId: 'bea', score: 300 },
    ]);
    expect(await boards.rankOf(reactionGame, DAY, 300)).toEqual({
      position: 3,
      total: 4,
      topPercent: 75,
      points: 333,
    });
    const scores = await boards.scoresOf(reactionGame, DAY, ['eva', 'nobody']);
    expect([...scores.entries()]).toEqual([['eva', 400]]);
    expect(await redis.ttl(boards.key(reactionGame, DAY))).toBeGreaterThan(0);
  });
});

describe.skipIf(!databaseUrl)('Postgres schema', () => {
  const database = databaseUrl ? createDb(databaseUrl) : undefined;

  beforeAll(async () => {
    if (!database) return;
    await database.db.execute(sql`drop schema if exists public cascade; create schema public;`);
    await database.db.execute(sql`drop schema if exists drizzle cascade;`);
    await migrate(database.db, {
      migrationsFolder: new URL('../drizzle', import.meta.url).pathname,
    });
  });

  afterAll(async () => {
    await database?.close();
  });

  it('allows one ranked attempt per player, game and day, and any practice', async () => {
    if (!database) return;
    const { db } = database;
    const [player] = await db
      .insert(players)
      .values({ handle: 'Ana', tokenHash: 'hash-ana' })
      .returning();
    if (!player) throw new Error('insert failed');
    const attempt = {
      playerId: player.id,
      gameId: 'reaction',
      gameVersion: 1,
      day: DAY,
      seed: 'seed',
    };

    await db.insert(gameSessions).values({ ...attempt, mode: 'ranked' });
    await expect(db.insert(gameSessions).values({ ...attempt, mode: 'ranked' })).rejects.toThrow();
    await db.insert(gameSessions).values({ ...attempt, mode: 'practice' });
    await db.insert(gameSessions).values({ ...attempt, mode: 'practice' });
  });

  it('keeps handles unique without regard to case', async () => {
    if (!database) return;
    await expect(
      database.db.insert(players).values({ handle: 'ANA', tokenHash: 'hash-other' }),
    ).rejects.toThrow();
  });

  it('stores guests by token hash and keeps names unique', async () => {
    if (!database) return;
    const store = new DbPlayerStore(database.db);
    const bea = await store.create('Bea', 'hash-bea');
    expect(bea).toMatchObject({ handle: 'Bea' });
    expect(await store.create('bea', 'hash-bea-2')).toBeNull();
    expect(await store.byTokenHash('hash-bea')).toEqual(bea);
    expect(await store.byTokenHash('hash-missing')).toBeNull();
    if (!bea) return;
    expect(await store.rename(bea.id, 'Ana')).toBeNull();
    expect(await store.rename(bea.id, 'Beatriz')).toEqual({ id: bea.id, handle: 'Beatriz' });
    expect([...(await store.handles([bea.id])).values()]).toEqual(['Beatriz']);
  });

  it('starts one ranked session a day and closes each session once', async () => {
    if (!database) return;
    const players = new DbPlayerStore(database.db);
    const sessions = new DbSessionStore(database.db);
    const carl = await players.create('Carl', 'hash-carl');
    if (!carl) throw new Error('create failed');
    const attempt = {
      playerId: carl.id,
      gameId: 'math',
      gameVersion: 1,
      mode: 'ranked' as const,
      day: DAY,
      seed: 'seed',
      startedAt: new Date(`${DAY}T10:00:00Z`),
    };
    const first = await sessions.start(attempt);
    expect(first).toMatchObject({ status: 'started', score: null, day: DAY });
    expect(await sessions.start(attempt)).toBeNull();
    if (!first) return;
    const outcome = {
      status: 'submitted' as const,
      score: 12,
      flags: [],
      inputs: [{ t: 1000, a: 5 }],
      client: { platform: 'android', appVersion: '0.1.0' },
      submittedAt: new Date(`${DAY}T10:01:05Z`),
    };
    expect(await sessions.close(first.id, outcome)).toBe(true);
    expect(await sessions.close(first.id, outcome)).toBe(false);
    expect(await sessions.get(first.id)).toMatchObject({ status: 'submitted', score: 12 });
    expect((await sessions.rankedOn(carl.id, DAY)).map((s) => s.gameId)).toEqual(['math']);
  });
});
