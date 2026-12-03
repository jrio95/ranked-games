import { serve } from '@hono/node-server';
import { Redis } from 'ioredis';
import { createApp } from './app';
import { createDb } from './db/client';
import { loadEnv } from './env';
import { DbPlayerStore } from './services/accounts';
import { Leaderboards } from './services/leaderboards';
import { RedisRateLimiter } from './services/rate-limit';
import { RedisRankStore } from './services/redis-rank-store';
import { DbSessionStore } from './services/sessions';

const log = (line: Record<string, unknown>) => console.log(JSON.stringify(line));

const env = loadEnv();
const database = createDb(env.DATABASE_URL);
// family 0 resolves both IPv4 and IPv6, which Railway's private network needs.
const redis = new Redis(env.REDIS_URL, {
  family: 0,
  maxRetriesPerRequest: 2,
  enableAutoPipelining: true,
});
const rankStore = new RedisRankStore(redis);

const app = createApp({
  leaderboards: new Leaderboards(rankStore),
  players: new DbPlayerStore(database.db),
  sessions: new DbSessionStore(database.db),
  limiter: new RedisRateLimiter(redis),
  seedSecret: env.SEED_SECRET,
  health: { db: database.ping, redis: () => rankStore.ping() },
  corsOrigins: env.CORS_ORIGINS,
  version: env.version,
  log,
});

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) =>
  log({ level: 'info', msg: 'listening', port: info.port, version: env.version }),
);

async function shutdown(signal: string): Promise<void> {
  log({ level: 'info', msg: 'shutting down', signal });
  server.close();
  await Promise.allSettled([redis.quit(), database.close()]);
  process.exit(0);
}

process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
