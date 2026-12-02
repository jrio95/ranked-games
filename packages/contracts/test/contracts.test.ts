import { describe, expect, it } from 'vitest';
import { HandleSchema, LeaderboardQuery, StartSessionBody, SubmitSessionBody } from '../src/index';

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

  it('accepts handles with accents and rejects spaces or symbols', () => {
    expect(HandleSchema.parse(' Señor_Ñu ')).toBe('Señor_Ñu');
    expect(HandleSchema.safeParse('ab').success).toBe(false);
    expect(HandleSchema.safeParse('con espacio').success).toBe(false);
    expect(HandleSchema.safeParse('a'.repeat(17)).success).toBe(false);
    expect(HandleSchema.safeParse('<script>').success).toBe(false);
  });

  it('fits a full game of Esquiva, one input per tick', () => {
    const inputs = Array.from({ length: 7501 }, (_, t) => ({ t: t * 8, a: 500 }));
    expect(SubmitSessionBody.safeParse({ inputs }).success).toBe(true);
    expect(SubmitSessionBody.safeParse({ inputs: [...inputs, ...inputs] }).success).toBe(false);
  });
});
