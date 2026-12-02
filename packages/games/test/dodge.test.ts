import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createDodgeSim,
  DODGE,
  DODGE_STRIDE,
  dodgeGame,
  dodgeHitAt,
  dodgeRun,
  dodgeSchedule,
  dodgeScore,
  obstacleX,
  obstacleY,
} from '../src/games/dodge';
import { replay } from '../src/replay';

const SEED = '2026-12-02';

describe('dodge schedule', () => {
  it('is the same for everyone on the same day', () => {
    expect(dodgeSchedule(SEED)).toEqual(dodgeSchedule(SEED));
    expect(dodgeSchedule(SEED).data).not.toEqual(dodgeSchedule('2026-12-03').data);
  });

  it('spawns in order, inside the field, faster and denser over time', () => {
    const s = dodgeSchedule(SEED);
    expect(s.count).toBeGreaterThan(200);
    expect(s.count).toBeLessThan(500);
    let last = 0;
    for (let i = 0; i < s.count; i++) {
      const [spawnAt = 0, x = 0, r = 0, vy = 0] = s.data.slice(i * DODGE_STRIDE);
      expect(spawnAt).toBeGreaterThanOrEqual(last);
      expect(r).toBeGreaterThanOrEqual(DODGE.minR);
      expect(r).toBeLessThanOrEqual(DODGE.maxR);
      expect(x - r).toBeGreaterThanOrEqual(0);
      expect(x + r).toBeLessThanOrEqual(DODGE.width);
      expect(vy).toBeGreaterThan(0);
      last = spawnAt;
    }
    const firstSecond = s.data.filter((_, k) => k % DODGE_STRIDE === 0 && (_ as number) < 10_000);
    const lastSecond = s.data.filter((_, k) => k % DODGE_STRIDE === 0 && (_ as number) >= 50_000);
    expect(lastSecond.length).toBeGreaterThan(firstSecond.length * 3);
  });

  it('keeps drifting obstacles between the walls', () => {
    const s = dodgeSchedule(SEED);
    for (let i = 0; i < s.count; i++) {
      const r = s.data[i * DODGE_STRIDE + 2] ?? 0;
      for (const dt of [0, 1000, 2500, 4000]) {
        const x = obstacleX(s, i, (s.data[i * DODGE_STRIDE] ?? 0) + dt);
        expect(x).toBeGreaterThanOrEqual(r);
        expect(x).toBeLessThanOrEqual(DODGE.width - r);
      }
    }
  });
});

describe('dodge collisions', () => {
  it('hits a player under an obstacle and spares one far away', () => {
    const s = dodgeSchedule(SEED);
    const i = 0;
    const spawnAt = s.data[i * DODGE_STRIDE] ?? 0;
    const vy = s.data[i * DODGE_STRIDE + 3] ?? 1;
    const r = s.data[i * DODGE_STRIDE + 2] ?? 0;
    // Tick when the obstacle's centre reaches the player's row.
    const arrival = spawnAt + (DODGE.playerY + r) / vy;
    const tick = Math.ceil(arrival / DODGE.tickMs) * DODGE.tickMs;
    const x = obstacleX(s, i, tick);
    expect(Math.abs(obstacleY(s, i, tick) - DODGE.playerY)).toBeLessThan(DODGE.tickMs * vy + 1);
    expect(dodgeHitAt(s, x, tick)).toBe(true);
    const far = x < DODGE.width / 2 ? DODGE.width - DODGE.playerR : DODGE.playerR;
    expect(Math.abs(far - x)).toBeGreaterThan(r + DODGE.playerR);
  });

  it('ends a game that never moves, on a tick', () => {
    const out = replay(dodgeGame, SEED, []);
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.result.score).toBeLessThan(DODGE.durationMs);
      expect(out.result.score % DODGE.tickMs).toBe(0);
    }
  });

  it('rejects positions outside the field', () => {
    expect(dodgeGame.parseAction(-1)).toBeNull();
    expect(dodgeGame.parseAction(DODGE.width + 1)).toBeNull();
    expect(dodgeGame.parseAction(10.5)).toBeNull();
    expect(dodgeGame.parseAction('500')).toBeNull();
    expect(dodgeGame.parseAction(500)).toBe(500);
  });
});

describe('dodge on the device and on the server', () => {
  it('scores the same frame by frame as in one replay, for any inputs and frame rate', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 12 }),
        fc.array(
          fc.record({
            t: fc.integer({ min: 0, max: DODGE.durationMs }),
            x: fc.integer({ min: 0, max: DODGE.width }),
          }),
          { maxLength: 300 },
        ),
        fc.integer({ min: 4, max: 40 }),
        (seed, raw, frameMs) => {
          const inputs = [...raw].sort((a, b) => a.t - b.t);
          const s = dodgeSchedule(seed);

          // Device: inputs appear as time passes and the frame loop runs ticks.
          const sim = createDodgeSim();
          const ts: number[] = [];
          const xs: number[] = [];
          let next = 0;
          for (let frame = 0; frame <= DODGE.durationMs + frameMs; frame += frameMs) {
            while (next < inputs.length && (inputs[next]?.t ?? 0) <= frame) {
              ts.push(inputs[next]?.t ?? 0);
              xs.push(inputs[next]?.x ?? 0);
              next += 1;
            }
            dodgeRun(s, sim, ts, xs, frame);
            if (sim.hitAt >= 0) break;
          }

          const server = replay(
            dodgeGame,
            seed,
            inputs.map(({ t, x }) => ({ t, a: x })),
          );
          expect(server.ok).toBe(true);
          if (server.ok) expect(server.result.score).toBe(dodgeScore(sim));
        },
      ),
      { numRuns: 60 },
    );
  });
});
