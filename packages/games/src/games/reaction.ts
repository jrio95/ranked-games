import { createRng } from '../rng';
import type { GameDefinition, GameInput, GameResult } from '../types';

/**
 * Reflejos: five rounds. Each round waits a random time, then signals.
 * The player taps as soon as the signal shows. Score = mean of the five
 * round times in ms (lower is better). A tap before the signal, or under
 * 100 ms after it (anticipation), costs the penalty. No tap within 1 s is a miss.
 */
export const REACTION = {
  rounds: 5,
  minDelayMs: 1500,
  maxDelayMs: 4000,
  /** Faster than this is anticipation, not reaction. */
  minHumanMs: 100,
  /** No tap by then is a miss. Also the penalty for an early tap. */
  maxReactionMs: 1000,
  /** Pause that shows the round's time before the next round starts. */
  interstitialMs: 1200,
} as const;

export type ReactionAction = 'tap';
export type RoundOutcome = 'hit' | 'early' | 'miss';

export interface ReactionState {
  readonly delays: readonly number[];
  /** Round in play, from 0. Equals `REACTION.rounds` when the game is over. */
  readonly round: number;
  /** Clock time when the current round's wait began. */
  readonly roundStart: number;
  readonly results: readonly number[];
  readonly outcomes: readonly RoundOutcome[];
  /** Taps between rounds or after the end. Kept for anti-cheat statistics. */
  readonly ignoredTaps: number;
}

/** What the screen should show at clock time `t`. `round` counts from 0. */
export type ReactionPhase =
  | { readonly kind: 'wait'; readonly round: number }
  | { readonly kind: 'go'; readonly round: number; readonly signalAt: number }
  | {
      /** Pause after a round, the last one included, showing its time. */
      readonly kind: 'result';
      /** The round that just ended. */
      readonly round: number;
      readonly lastResult: number;
      readonly lastOutcome: RoundOutcome;
      /** When the next round starts, or the game ends after the last one. */
      readonly nextRoundAt: number;
    }
  | { readonly kind: 'finished' };

const signalAt = (s: ReactionState): number => s.roundStart + (s.delays[s.round] ?? 0);

const isOver = (s: ReactionState): boolean => s.round >= REACTION.rounds;

function endRound(
  s: ReactionState,
  endedAt: number,
  result: number,
  outcome: RoundOutcome,
): ReactionState {
  return {
    ...s,
    round: s.round + 1,
    roundStart: endedAt + REACTION.interstitialMs,
    results: [...s.results, result],
    outcomes: [...s.outcomes, outcome],
  };
}

function advance(s: ReactionState, t: number): ReactionState {
  let state = s;
  while (!isOver(state)) {
    const deadline = signalAt(state) + REACTION.maxReactionMs;
    if (t <= deadline) break;
    state = endRound(state, deadline, REACTION.maxReactionMs, 'miss');
  }
  return state;
}

function apply(s: ReactionState, input: GameInput<ReactionAction>): ReactionState {
  const state = advance(s, input.t);
  if (isOver(state) || input.t < state.roundStart) {
    return { ...state, ignoredTaps: state.ignoredTaps + 1 };
  }
  const reaction = input.t - signalAt(state);
  if (reaction < REACTION.minHumanMs) {
    return endRound(state, input.t, REACTION.maxReactionMs, 'early');
  }
  return endRound(state, input.t, reaction, 'hit');
}

function flagsFor(s: ReactionState): string[] {
  const hits = s.results.filter((_, i) => s.outcomes[i] === 'hit');
  if (hits.length < 3) return [];
  const flags: string[] = [];
  const mean = hits.reduce((sum, v) => sum + v, 0) / hits.length;
  // Elite human means over five trials sit well above 140 ms.
  if (mean < 140) flags.push('superhuman');
  // Humans vary by tens of ms between taps. Bots often do not.
  const variance = hits.reduce((sum, v) => sum + (v - mean) * (v - mean), 0) / hits.length;
  if (hits.length >= 4 && variance < 16) flags.push('too-regular');
  return flags;
}

function result(s: ReactionState): GameResult {
  const total = s.results.reduce((sum, v) => sum + v, 0);
  const score =
    s.results.length === 0 ? REACTION.maxReactionMs : Math.round(total / s.results.length);
  return { score, flags: flagsFor(s), breakdown: s.results };
}

export const reactionGame: GameDefinition<ReactionState, ReactionAction> = {
  id: 'reaction',
  version: 1,
  scoreOrder: 'asc',
  scoreUnit: 'ms',
  limits: {
    minScore: REACTION.minHumanMs,
    maxScore: REACTION.maxReactionMs,
    // Worst case is 5 x (4000 + 1000 + 1200) = 31 s. Every game ends before this.
    maxDurationMs: 35_000,
    maxInputs: 100,
  },
  init(seed) {
    const rng = createRng(`reaction:v1:${seed}`);
    return {
      delays: Array.from({ length: REACTION.rounds }, () =>
        rng.int(REACTION.minDelayMs, REACTION.maxDelayMs),
      ),
      round: 0,
      roundStart: 0,
      results: [],
      outcomes: [],
      ignoredTaps: 0,
    };
  },
  parseAction(raw) {
    return raw === 'tap' ? 'tap' : null;
  },
  apply,
  advance,
  isFinished: isOver,
  result,
};

/** Pure view helper for the UI: the phase to draw at clock time `t`. */
export function reactionPhaseAt(s: ReactionState, t: number): ReactionPhase {
  const state = advance(s, t);
  const last = state.results.length - 1;
  if (last >= 0 && t < state.roundStart) {
    return {
      kind: 'result',
      round: last,
      lastResult: state.results[last] ?? REACTION.maxReactionMs,
      lastOutcome: state.outcomes[last] ?? 'miss',
      nextRoundAt: state.roundStart,
    };
  }
  if (isOver(state)) return { kind: 'finished' };
  const at = signalAt(state);
  if (t < at) return { kind: 'wait', round: state.round };
  return { kind: 'go', round: state.round, signalAt: at };
}
