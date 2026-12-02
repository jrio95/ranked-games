import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { REACTION, type ReactionState, reactionGame, reactionPhaseAt } from '../src/games/reaction';
import { replay } from '../src/replay';

const SEED = '2026-12-01';

/** Plays a full game, tapping `reactionMs[i]` after each round's signal. */
function playWithReactions(seed: string, reactionMs: number[]) {
  let state: ReactionState = reactionGame.init(seed);
  const inputs: { t: number; a: 'tap' }[] = [];
  for (const ms of reactionMs) {
    const signal = state.roundStart + (state.delays[state.round] ?? 0);
    const input = { t: signal + ms, a: 'tap' as const };
    inputs.push(input);
    state = reactionGame.apply(state, input);
  }
  return { state, inputs };
}

describe('reaction game', () => {
  it('draws five waits inside the allowed range', () => {
    const { delays } = reactionGame.init(SEED);
    expect(delays).toHaveLength(REACTION.rounds);
    for (const d of delays) {
      expect(d).toBeGreaterThanOrEqual(REACTION.minDelayMs);
      expect(d).toBeLessThanOrEqual(REACTION.maxDelayMs);
    }
  });

  it('gives everyone the same waits on the same day', () => {
    expect(reactionGame.init(SEED).delays).toEqual(reactionGame.init(SEED).delays);
    expect(reactionGame.init(SEED).delays).not.toEqual(reactionGame.init('2026-12-02').delays);
  });

  it('scores the mean reaction time', () => {
    const { state } = playWithReactions(SEED, [250, 230, 270, 240, 260]);
    expect(reactionGame.isFinished(state)).toBe(true);
    expect(state.outcomes).toEqual(['hit', 'hit', 'hit', 'hit', 'hit']);
    expect(reactionGame.result(state).score).toBe(250);
  });

  it('penalises a tap before the signal', () => {
    const state = reactionGame.apply(reactionGame.init(SEED), { t: 500, a: 'tap' });
    expect(state.outcomes).toEqual(['early']);
    expect(state.results).toEqual([REACTION.maxReactionMs]);
  });

  it('treats a tap under 100 ms after the signal as anticipation', () => {
    const { state } = playWithReactions(SEED, [99]);
    expect(state.outcomes).toEqual(['early']);
    const ok = playWithReactions(SEED, [100]).state;
    expect(ok.outcomes).toEqual(['hit']);
  });

  it('counts a round with no tap as a miss', () => {
    const outcome = replay(reactionGame, SEED, []);
    expect(outcome).toEqual({
      ok: true,
      result: { score: 1000, flags: [], breakdown: [1000, 1000, 1000, 1000, 1000] },
    });
  });

  it('ignores taps between rounds', () => {
    const first = playWithReactions(SEED, [300]).state;
    const during = reactionGame.apply(first, { t: first.roundStart - 1, a: 'tap' });
    expect(during.ignoredTaps).toBe(1);
    expect(during.round).toBe(1);
  });

  it('flags superhuman and robotic play without rejecting it', () => {
    expect(
      reactionGame.result(playWithReactions(SEED, [120, 125, 118, 130, 122]).state).flags,
    ).toContain('superhuman');
    expect(
      reactionGame.result(playWithReactions(SEED, [200, 200, 201, 200, 200]).state).flags,
    ).toContain('too-regular');
    expect(
      reactionGame.result(playWithReactions(SEED, [210, 265, 240, 198, 300]).state).flags,
    ).toEqual([]);
  });

  it('tells the UI what to draw at each moment', () => {
    const state = reactionGame.init(SEED);
    const signal = state.delays[0] ?? 0;
    expect(reactionPhaseAt(state, 0)).toEqual({ kind: 'wait', round: 0 });
    expect(reactionPhaseAt(state, signal)).toEqual({ kind: 'go', round: 0, signalAt: signal });

    const tapped = reactionGame.apply(state, { t: signal + 250, a: 'tap' });
    expect(reactionPhaseAt(tapped, signal + 260)).toEqual({
      kind: 'result',
      round: 0,
      lastResult: 250,
      lastOutcome: 'hit',
      nextRoundAt: signal + 250 + REACTION.interstitialMs,
    });
    expect(reactionPhaseAt(tapped, reactionGame.limits.maxDurationMs)).toEqual({
      kind: 'finished',
    });
  });

  it('shows the last round before the game ends', () => {
    const { state, inputs } = playWithReactions(SEED, [250, 260, 270, 280, 290]);
    const lastTap = inputs.at(-1)?.t ?? 0;
    expect(reactionGame.isFinished(state)).toBe(true);
    expect(reactionPhaseAt(state, lastTap + 1)).toMatchObject({
      kind: 'result',
      round: REACTION.rounds - 1,
      lastResult: 290,
      nextRoundAt: lastTap + REACTION.interstitialMs,
    });
    expect(reactionPhaseAt(state, lastTap + REACTION.interstitialMs)).toEqual({ kind: 'finished' });
  });

  it('replays to the same score the device computed, for any taps', () => {
    fc.assert(
      fc.property(
        fc.string(),
        fc.array(fc.integer({ min: 0, max: reactionGame.limits.maxDurationMs }), { maxLength: 40 }),
        (seed, times) => {
          const inputs = [...times].sort((x, y) => x - y).map((t) => ({ t, a: 'tap' as const }));
          let device = reactionGame.init(seed);
          for (const input of inputs) device = reactionGame.apply(device, input);
          device = reactionGame.advance(device, reactionGame.limits.maxDurationMs);

          const server = replay(reactionGame, seed, inputs);
          expect(server.ok).toBe(true);
          if (server.ok) {
            expect(server.result).toEqual(reactionGame.result(device));
            expect(server.result.score).toBeGreaterThanOrEqual(reactionGame.limits.minScore);
            expect(server.result.score).toBeLessThanOrEqual(reactionGame.limits.maxScore);
          }
        },
      ),
    );
  });
});
