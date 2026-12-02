import type { Redis } from 'ioredis';
import type { Bound, RankEntry, RankStore } from './rank-store';

const toArg = (bound: Bound): string => {
  if (bound === '-inf' || bound === '+inf') return bound;
  return typeof bound === 'number' ? String(bound) : `(${bound.exclusive}`;
};

/** RankStore on Redis sorted sets: rank and percentile in O(log n). */
export class RedisRankStore implements RankStore {
  constructor(private readonly redis: Redis) {}

  async addOnce(key: string, member: string, value: number, ttlSeconds: number): Promise<boolean> {
    const [[addError, added], [expireError]] = (await this.redis
      .multi()
      .zadd(key, 'NX', value, member)
      .expire(key, ttlSeconds)
      .exec()) as [[Error | null, number], [Error | null, number]];
    if (addError) throw addError;
    if (expireError) throw expireError;
    return added === 1;
  }

  count(key: string, min: Bound, max: Bound): Promise<number> {
    return this.redis.zcount(key, toArg(min), toArg(max));
  }

  size(key: string): Promise<number> {
    return this.redis.zcard(key);
  }

  async range(key: string, start: number, stop: number, reverse: boolean): Promise<RankEntry[]> {
    const flat = reverse
      ? await this.redis.zrange(key, start, stop, 'REV', 'WITHSCORES')
      : await this.redis.zrange(key, start, stop, 'WITHSCORES');
    const entries: RankEntry[] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) {
      entries.push({ member: flat[i] as string, value: Number(flat[i + 1]) });
    }
    return entries;
  }

  async valuesOf(key: string, members: readonly string[]): Promise<(number | null)[]> {
    if (members.length === 0) return [];
    const values = await this.redis.zmscore(key, ...members);
    return values.map((v) => (v === null ? null : Number(v)));
  }

  async ping(): Promise<boolean> {
    try {
      return (await this.redis.ping()) === 'PONG';
    } catch {
      return false;
    }
  }
}
