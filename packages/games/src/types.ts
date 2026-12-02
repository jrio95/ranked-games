import type { GameId } from './ids';

/** `asc`: lower scores rank first (times). `desc`: higher scores rank first (points). */
export type ScoreOrder = 'asc' | 'desc';

/**
 * One player action. `t` is whole milliseconds since the game clock started,
 * read from a monotonic clock on the device.
 */
export interface GameInput<A = unknown> {
  readonly t: number;
  readonly a: A;
}

export interface GameResult {
  /** Final score, an integer inside the game's limits. */
  readonly score: number;
  /** Signals for anti-cheat review. Empty when nothing looks odd. */
  readonly flags: readonly string[];
  /** Per-round or per-item values shown on the result screen. */
  readonly breakdown: readonly number[];
}

export interface GameLimits {
  readonly minScore: number;
  readonly maxScore: number;
  /** No input may arrive later than this. The game is always over by then. */
  readonly maxDurationMs: number;
  readonly maxInputs: number;
}

/**
 * A game is a pure, deterministic state machine. The same seed and the same
 * inputs give the same result on every phone, in every browser and on the
 * server, which replays each ranked game to validate its score.
 *
 * Rules for implementations:
 * - Randomness only from `createRng(seed)`. Never `Math.random` or `Date`.
 * - Only `+ - * /`, `Math.floor/ceil/round/min/max/abs` on numbers. Functions
 *   such as `Math.sin` or `Math.exp` may differ in the last bit between engines.
 * - Never mutate a state: return a new one.
 */
export interface GameDefinition<S, A> {
  readonly id: GameId;
  /** Bump when rules change. Scores from different versions never mix. */
  readonly version: number;
  readonly scoreOrder: ScoreOrder;
  readonly scoreUnit: 'ms' | 'points';
  readonly limits: GameLimits;
  init(seed: string): S;
  /** Validates an untrusted action payload. Returns null when invalid. */
  parseAction(raw: unknown): A | null;
  /** Applies one input. Inputs arrive in non-decreasing `t`. */
  apply(state: S, input: GameInput<A>): S;
  /** Moves the clock to `t` without input, resolving timeouts. */
  advance(state: S, t: number): S;
  isFinished(state: S): boolean;
  result(state: S): GameResult;
}

/** Any game, for registries and generic code such as `replay`. */
export type AnyGame = GameDefinition<unknown, unknown>;
