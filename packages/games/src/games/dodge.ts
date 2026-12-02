import { createRng } from '../rng';
import type { GameDefinition, GameInput, GameResult } from '../types';

/**
 * Esquiva: obstacles fall for up to 60 s, faster and denser over time. The
 * player slides along the bottom with a finger. Score = milliseconds survived.
 *
 * Collisions are decided on a fixed tick (every 8 ms), never per frame, so a
 * 60 Hz phone, a 120 Hz phone and the server replay reach the same result.
 * The player's position at tick T is the last input with `t <= T`.
 *
 * The functions marked 'worklet' also run on the app's UI thread, inside the
 * frame loop. Elsewhere the directive is an inert string.
 */
export const DODGE = {
  width: 1000,
  height: 1800,
  playerY: 1560,
  playerR: 30,
  durationMs: 60_000,
  tickMs: 8,
  firstSpawnMs: 900,
  startGapMs: 420,
  endGapMs: 60,
  startSpeed: 0.42,
  endSpeed: 1.32,
  minR: 16,
  maxR: 44,
  /** Share of the combined radius that must overlap. Below 1 forgives grazes. */
  forgiveness: 0.82,
} as const;

/** Spawn plan, sorted by spawn time. One entry is 5 numbers: spawnAt, x, r, vy, vx. */
export interface DodgeSchedule {
  readonly count: number;
  readonly data: readonly number[];
  /** Longest time any obstacle stays on the field, in ms. */
  readonly maxLifeMs: number;
}

export const DODGE_STRIDE = 5;

/** Live simulation cursor, mutated in place by `dodgeRun`. */
export interface DodgeSim {
  /** Next tick time to evaluate. */
  nextTick: number;
  /** Inputs consumed so far. */
  inputIndex: number;
  /** Player x in field units. */
  px: number;
  /** Tick time of the hit, or -1 while alive. */
  hitAt: number;
}

export function dodgeSchedule(seed: string): DodgeSchedule {
  const rng = createRng(`dodge:v1:${seed}`);
  const d = DODGE;
  const data: number[] = [];
  let maxLifeMs = 0;
  let t: number = d.firstSpawnMs;
  while (t <= d.durationMs) {
    const p = t / d.durationMs;
    const r = rng.int(d.minR, d.maxR);
    const x = rng.int(r, d.width - r);
    const speed = d.startSpeed + (d.endSpeed - d.startSpeed) * p;
    const vy = speed * (0.85 + 0.3 * rng.next());
    const vx = rng.next() < 0.3 ? (rng.next() - 0.5) * 0.36 : 0;
    data.push(t, x, r, vy, vx);
    maxLifeMs = Math.max(maxLifeMs, Math.ceil((d.height + 2 * r) / vy));
    const gap = d.startGapMs - (d.startGapMs - d.endGapMs) * p;
    t += Math.max(d.endGapMs, Math.round(gap * (0.6 + 0.8 * rng.next())));
  }
  return { count: data.length / DODGE_STRIDE, data, maxLifeMs };
}

/** Bounces `v` between `lo` and `hi`, like a ball between two walls. */
function reflect(v: number, lo: number, hi: number): number {
  'worklet';
  const span = hi - lo;
  const period = 2 * span;
  const m = (((v - lo) % period) + period) % period;
  return m <= span ? lo + m : hi - (m - span);
}

export function obstacleX(s: DodgeSchedule, i: number, t: number): number {
  'worklet';
  const o = i * DODGE_STRIDE;
  const spawnAt = s.data[o] ?? 0;
  const r = s.data[o + 2] ?? 0;
  return reflect((s.data[o + 1] ?? 0) + (t - spawnAt) * (s.data[o + 4] ?? 0), r, DODGE.width - r);
}

export function obstacleY(s: DodgeSchedule, i: number, t: number): number {
  'worklet';
  const o = i * DODGE_STRIDE;
  return -(s.data[o + 2] ?? 0) + (t - (s.data[o] ?? 0)) * (s.data[o + 3] ?? 0);
}

/** First index whose obstacle could still be on the field at `t`. */
export function firstVisible(s: DodgeSchedule, t: number): number {
  'worklet';
  const from = t - s.maxLifeMs;
  let lo = 0;
  let hi = s.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((s.data[mid * DODGE_STRIDE] ?? 0) < from) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** True when the player at `px` touches an obstacle at tick time `t`. */
export function dodgeHitAt(s: DodgeSchedule, px: number, t: number): boolean {
  'worklet';
  const reach = DODGE.playerR;
  for (let i = firstVisible(s, t); i < s.count; i++) {
    const o = i * DODGE_STRIDE;
    if ((s.data[o] ?? 0) > t) break;
    const r = s.data[o + 2] ?? 0;
    const dy = obstacleY(s, i, t) - DODGE.playerY;
    if (dy > r + reach || dy < -(r + reach)) continue;
    const dx = obstacleX(s, i, t) - px;
    const limit = DODGE.forgiveness * (r + reach);
    if (dx * dx + dy * dy < limit * limit) return true;
  }
  return false;
}

export function createDodgeSim(): DodgeSim {
  'worklet';
  return { nextTick: 0, inputIndex: 0, px: DODGE.width / 2, hitAt: -1 };
}

/**
 * Evaluates every tick up to `t` against the input log, as the server replay
 * does. Mutates `sim`. The app calls it each frame on the UI thread.
 */
export function dodgeRun(
  s: DodgeSchedule,
  sim: DodgeSim,
  inputT: readonly number[],
  inputX: readonly number[],
  t: number,
): void {
  'worklet';
  const end = Math.min(t, DODGE.durationMs);
  while (sim.hitAt < 0 && sim.nextTick <= end) {
    const tick = sim.nextTick;
    while (sim.inputIndex < inputT.length && (inputT[sim.inputIndex] ?? 0) <= tick) {
      sim.px = inputX[sim.inputIndex] ?? sim.px;
      sim.inputIndex += 1;
    }
    if (dodgeHitAt(s, sim.px, tick)) sim.hitAt = tick;
    sim.nextTick = tick + DODGE.tickMs;
  }
}

export function dodgeIsOver(sim: DodgeSim): boolean {
  'worklet';
  return sim.hitAt >= 0 || sim.nextTick > DODGE.durationMs;
}

/** Milliseconds survived: the hit tick, or the full duration. */
export function dodgeScore(sim: DodgeSim): number {
  'worklet';
  return sim.hitAt >= 0 ? sim.hitAt : DODGE.durationMs;
}

export type DodgeAction = number;

export interface DodgeState {
  readonly schedule: DodgeSchedule;
  readonly sim: Readonly<DodgeSim>;
  readonly inputs: number;
}

function advance(state: DodgeState, t: number): DodgeState {
  if (dodgeIsOver(state.sim) || state.sim.nextTick > t) return state;
  const sim = { ...state.sim };
  dodgeRun(state.schedule, sim, [], [], t);
  return { ...state, sim };
}

function apply(state: DodgeState, input: GameInput<DodgeAction>): DodgeState {
  const before = advance(state, input.t - 1);
  if (dodgeIsOver(before.sim)) return before;
  return { ...before, sim: { ...before.sim, px: input.a }, inputs: before.inputs + 1 };
}

function result(state: DodgeState): GameResult {
  const score = dodgeScore(state.sim);
  return { score, flags: [], breakdown: [score] };
}

export const dodgeGame: GameDefinition<DodgeState, DodgeAction> = {
  id: 'dodge',
  version: 1,
  scoreOrder: 'desc',
  scoreUnit: 'ms',
  limits: {
    minScore: 0,
    maxScore: DODGE.durationMs,
    maxDurationMs: DODGE.durationMs,
    // At most one input per tick matters: the last one before it.
    maxInputs: DODGE.durationMs / DODGE.tickMs + 1,
  },
  init(seed) {
    return { schedule: dodgeSchedule(seed), sim: createDodgeSim(), inputs: 0 };
  },
  parseAction(raw) {
    return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= DODGE.width
      ? raw
      : null;
  },
  apply,
  advance,
  isFinished: (state) => dodgeIsOver(state.sim),
  result,
};
