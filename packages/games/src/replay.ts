import type { AnyGame, GameResult } from './types';

export type ReplayError =
  | 'too-many-inputs'
  | 'bad-input'
  | 'unsorted'
  | 'too-late'
  | 'unfinished'
  | 'score-out-of-range';

export type ReplayOutcome =
  | { readonly ok: true; readonly result: GameResult }
  | { readonly ok: false; readonly error: ReplayError; readonly index?: number };

/**
 * Re-plays a game from its seed and the player's input log, as the server does
 * for every ranked game. Inputs are untrusted: each one is checked before use.
 * A game the player abandoned runs its clock to the end, so missing inputs
 * score as misses instead of failing.
 */
export function replay(game: AnyGame, seed: string, inputs: readonly unknown[]): ReplayOutcome {
  const { limits } = game;
  if (inputs.length > limits.maxInputs) return { ok: false, error: 'too-many-inputs' };

  let state = game.init(seed);
  let lastT = 0;
  for (const [index, raw] of inputs.entries()) {
    if (typeof raw !== 'object' || raw === null) return { ok: false, error: 'bad-input', index };
    const { t, a } = raw as { t?: unknown; a?: unknown };
    if (typeof t !== 'number' || !Number.isInteger(t) || t < 0) {
      return { ok: false, error: 'bad-input', index };
    }
    if (t < lastT) return { ok: false, error: 'unsorted', index };
    if (t > limits.maxDurationMs) return { ok: false, error: 'too-late', index };
    const action = game.parseAction(a);
    if (action === null) return { ok: false, error: 'bad-input', index };
    state = game.apply(state, { t, a: action });
    lastT = t;
  }

  state = game.advance(state, limits.maxDurationMs);
  if (!game.isFinished(state)) return { ok: false, error: 'unfinished' };

  const result = game.result(state);
  if (
    !Number.isInteger(result.score) ||
    result.score < limits.minScore ||
    result.score > limits.maxScore
  ) {
    return { ok: false, error: 'score-out-of-range' };
  }
  return { ok: true, result };
}
