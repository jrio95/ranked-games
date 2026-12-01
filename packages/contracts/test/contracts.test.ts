import { describe, expect, it } from 'vitest';
import { LeaderboardQuery, StartSessionBody, SubmitSessionBody } from '../src/index';

describe('contracts', () => {
  it('defaults a session to ranked mode', () => {
    expect(StartSessionBody.parse({ gameId: 'reaction' })).toEqual({
      gameId: 'reaction',
      mode: 'ranked',
    });
  });

  it('rejects unknown games', () => {
    expect(StartSessionBody.safeParse({ gameId: 'chess' }).success).toBe(false);
  });

  it('rejects negative or fractional input times', () => {
    expect(SubmitSessionBody.safeParse({ inputs: [{ t: -1, a: 'tap' }] }).success).toBe(false);
    expect(SubmitSessionBody.safeParse({ inputs: [{ t: 1.5, a: 'tap' }] }).success).toBe(false);
  });

  it('reads leaderboard limits from query strings', () => {
    expect(LeaderboardQuery.parse({ limit: '10' })).toEqual({ scope: 'global', limit: 10 });
    expect(LeaderboardQuery.safeParse({ limit: '1000' }).success).toBe(false);
  });
});
