import type { Redis } from 'ioredis';

/** Fixed-window counter. `hit` returns false once `limit` is passed in the window. */
export interface RateLimiter {
  hit(key: string, limit: number, windowSeconds: number): Promise<boolean>;
}

export class RedisRateLimiter implements RateLimiter {
  constructor(private readonly redis: Redis) {}

  async hit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
    const name = `rl:${key}`;
    const [[incrError, count], [expireError]] = (await this.redis
      .multi()
      .incr(name)
      .expire(name, windowSeconds, 'NX')
      .exec()) as [[Error | null, number], [Error | null, number]];
    if (incrError) throw incrError;
    if (expireError) throw expireError;
    return count <= limit;
  }
}

export class MemoryRateLimiter implements RateLimiter {
  private readonly counts = new Map<string, number>();

  async hit(key: string, limit: number): Promise<boolean> {
    const count = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, count);
    return count <= limit;
  }
}
