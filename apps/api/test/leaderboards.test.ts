import { type AnyGame, reactionGame } from '@ranked/games';
import { beforeEach, describe, expect, it } from 'vitest';
import { Leaderboards, packValue, unpackScore } from '../src/services/leaderboards';
import { MemoryRankStore } from '../src/services/rank-store';

const DAY = '2026-12-01';
const at = (time: string) => new Date(`${DAY}T${time}Z`);
const pointsGame: AnyGame = { ...reactionGame, scoreOrder: 'desc', scoreUnit: 'points' };

describe('Leaderboards', () => {
  let boards: Leaderboards;

  beforeEach(() => {
    boards = new Leaderboards(new MemoryRankStore());
  });

  it('keeps only the first ranked score of the day', async () => {
    expect(await boards.record(reactionGame, DAY, 'ana', 250, at('08:00:00'))).toBe(true);
    expect(await boards.record(reactionGame, DAY, 'ana', 180, at('09:00:00'))).toBe(false);
    expect(await boards.top(reactionGame, DAY, 10)).toEqual([
      { position: 1, playerId: 'ana', score: 250 },
    ]);
  });

  it('ranks lower times first, ties share a position and list the earliest first', async () => {
    await boards.record(reactionGame, DAY, 'bea', 300, at('08:00:00'));
    await boards.record(reactionGame, DAY, 'carl', 250, at('10:00:00'));
    await boards.record(reactionGame, DAY, 'dani', 250, at('09:00:00'));
    await boards.record(reactionGame, DAY, 'eva', 400, at('07:00:00'));

    expect(await boards.top(reactionGame, DAY, 10)).toEqual([
      { position: 1, playerId: 'dani', score: 250 },
      { position: 1, playerId: 'carl', score: 250 },
      { position: 3, playerId: 'bea', score: 300 },
      { position: 4, playerId: 'eva', score: 400 },
    ]);
    expect(await boards.rankOf(reactionGame, DAY, 300)).toEqual({
      position: 3,
      total: 4,
      topPercent: 75,
      points: 333,
    });
    expect(await boards.rankOf(reactionGame, DAY, 250)).toMatchObject({
      position: 1,
      topPercent: 25,
    });
  });

  it('ranks higher points first for points games', async () => {
    await boards.record(pointsGame, DAY, 'ana', 12, at('08:00:00'));
    await boards.record(pointsGame, DAY, 'bea', 30, at('09:00:00'));
    await boards.record(pointsGame, DAY, 'carl', 30, at('08:30:00'));
    expect(await boards.top(pointsGame, DAY, 2)).toEqual([
      { position: 1, playerId: 'carl', score: 30 },
      { position: 1, playerId: 'bea', score: 30 },
    ]);
    expect(await boards.rankOf(pointsGame, DAY, 12)).toMatchObject({
      position: 3,
      total: 3,
      points: 0,
    });
  });

  it('reads the scores of a group of friends', async () => {
    await boards.record(reactionGame, DAY, 'ana', 210, at('08:00:00'));
    await boards.record(reactionGame, DAY, 'bea', 330, at('08:00:00'));
    const scores = await boards.scoresOf(reactionGame, DAY, ['ana', 'bea', 'nobody']);
    expect([...scores.entries()]).toEqual([
      ['ana', 210],
      ['bea', 330],
    ]);
  });

  it('counts a score not yet recorded in the total', async () => {
    expect(await boards.rankOf(reactionGame, DAY, 250)).toEqual({
      position: 1,
      total: 1,
      topPercent: 100,
      points: 1000,
    });
  });

  it('packs score and time of day losslessly', () => {
    const value = packValue(reactionGame, 999, at('23:59:59'));
    expect(unpackScore(value)).toBe(999);
    expect(Number.isSafeInteger(value)).toBe(true);
    expect(() => packValue(reactionGame, -1, at('00:00:00'))).toThrow(RangeError);
    expect(() => packValue(reactionGame, 2 ** 26, at('00:00:00'))).toThrow(RangeError);
  });
});
