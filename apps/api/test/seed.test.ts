import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/env';
import { dailySeed } from '../src/lib/seed';

const SECRET = 'a-very-long-secret-used-only-in-tests-1234';

describe('dailySeed', () => {
  it('is stable for a game and day', () => {
    expect(dailySeed(SECRET, 'reaction', 1, '2026-12-01')).toBe(
      dailySeed(SECRET, 'reaction', 1, '2026-12-01'),
    );
  });

  it('changes with the day, the game version and the secret', () => {
    const base = dailySeed(SECRET, 'reaction', 1, '2026-12-01');
    expect(dailySeed(SECRET, 'reaction', 1, '2026-12-02')).not.toBe(base);
    expect(dailySeed(SECRET, 'reaction', 2, '2026-12-01')).not.toBe(base);
    expect(dailySeed(`${SECRET}x`, 'reaction', 1, '2026-12-01')).not.toBe(base);
    expect(base).toMatch(/^[\w-]{32}$/);
  });
});

describe('loadEnv', () => {
  const valid = {
    DATABASE_URL: 'postgres://u:p@localhost:5432/db',
    REDIS_URL: 'redis://localhost:6379',
    SEED_SECRET: SECRET,
    CORS_ORIGINS: 'https://a.example, https://b.example',
  };

  it('parses a valid environment', () => {
    const env = loadEnv(valid);
    expect(env.PORT).toBe(8787);
    expect(env.CORS_ORIGINS).toEqual(['https://a.example', 'https://b.example']);
  });

  it('fails fast with every problem listed', () => {
    expect(() => loadEnv({ ...valid, SEED_SECRET: 'short', DATABASE_URL: 'nope' })).toThrow(
      /DATABASE_URL[\s\S]*SEED_SECRET/,
    );
  });
});
