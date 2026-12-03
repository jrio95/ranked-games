import { describe, expect, it } from 'vitest';
import { reactionGame } from '../src/games/reaction';
import { getGame } from '../src/registry';
import { playOut, replay } from '../src/replay';

describe('replay', () => {
  it('rejects malformed inputs', () => {
    expect(replay(reactionGame, 's', [null])).toEqual({ ok: false, error: 'bad-input', index: 0 });
    expect(replay(reactionGame, 's', [{ t: -1, a: 'tap' }])).toMatchObject({ error: 'bad-input' });
    expect(replay(reactionGame, 's', [{ t: 1.5, a: 'tap' }])).toMatchObject({ error: 'bad-input' });
    expect(replay(reactionGame, 's', [{ t: 10, a: 'swipe' }])).toMatchObject({
      error: 'bad-input',
    });
  });

  it('rejects inputs out of order', () => {
    const inputs = [
      { t: 2000, a: 'tap' },
      { t: 1000, a: 'tap' },
    ];
    expect(replay(reactionGame, 's', inputs)).toEqual({ ok: false, error: 'unsorted', index: 1 });
  });

  it('rejects inputs after the game clock ends', () => {
    const inputs = [{ t: reactionGame.limits.maxDurationMs + 1, a: 'tap' }];
    expect(replay(reactionGame, 's', inputs)).toMatchObject({ error: 'too-late' });
  });

  it('rejects floods of inputs', () => {
    const inputs = Array.from({ length: reactionGame.limits.maxInputs + 1 }, (_, t) => ({
      t,
      a: 'tap',
    }));
    expect(replay(reactionGame, 's', inputs)).toEqual({ ok: false, error: 'too-many-inputs' });
  });

  it('finds games by id and nothing else', () => {
    expect(getGame('reaction')).toBe(reactionGame);
    expect(getGame('toString')).toBeUndefined();
    expect(getGame('nope')).toBeUndefined();
  });

  it('plays a game out to the same final state the score comes from', () => {
    const inputs = [
      { t: 2500, a: 'tap' },
      { t: 9000, a: 'swipe' },
      { t: 9100, a: 'tap' },
    ];
    const state = playOut(reactionGame, 'seed', inputs);
    expect(reactionGame.isFinished(state)).toBe(true);
    const valid = inputs.filter((input) => input.a === 'tap');
    const replayed = replay(reactionGame, 'seed', valid);
    expect(replayed.ok && replayed.result).toEqual(reactionGame.result(state));
  });
});
