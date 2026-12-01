import { type AnyGame, dailyPoints, topPercent } from '@ranked/games';
import type { RankStore } from './rank-store';

/**
 * Each sorted-set value packs the score and the time of day it was set, so
 * that equal scores list the earliest first. 2^27 ms covers a full day.
 * Scores stay below 2^26, so the packed value is an exact integer in a double.
 */
const TIME_SLOTS = 2 ** 27;
const MS_PER_DAY = 86_400_000;
const MAX_SCORE = 2 ** 26 - 1;
const TTL_SECONDS = 60 * 24 * 3600;

export interface RankSummary {
  readonly position: number;
  readonly total: number;
  readonly topPercent: number;
  readonly points: number;
}

export interface RankedScore {
  readonly position: number;
  readonly playerId: string;
  readonly score: number;
}

export function packValue(game: AnyGame, score: number, at: Date): number {
  if (!Number.isInteger(score) || score < 0 || score > MAX_SCORE) {
    throw new RangeError(`Score out of range: ${score}`);
  }
  const msOfDay = at.getTime() % MS_PER_DAY;
  const timeSlot = game.scoreOrder === 'asc' ? msOfDay : TIME_SLOTS - 1 - msOfDay;
  return score * TIME_SLOTS + timeSlot;
}

export function unpackScore(value: number): number {
  return Math.floor(value / TIME_SLOTS);
}

export class Leaderboards {
  constructor(private readonly store: RankStore) {}

  key(game: AnyGame, day: string): string {
    return `lb:${game.id}:v${game.version}:${day}`;
  }

  /** Records a player's ranked score once. A second call for the same day is ignored. */
  record(game: AnyGame, day: string, playerId: string, score: number, at: Date): Promise<boolean> {
    return this.store.addOnce(
      this.key(game, day),
      playerId,
      packValue(game, score, at),
      TTL_SECONDS,
    );
  }

  /** Position counts strictly better scores, so ties share a position. */
  async rankOf(game: AnyGame, day: string, score: number): Promise<RankSummary> {
    const key = this.key(game, day);
    const better =
      game.scoreOrder === 'asc'
        ? await this.store.count(key, '-inf', { exclusive: score * TIME_SLOTS })
        : await this.store.count(key, (score + 1) * TIME_SLOTS, '+inf');
    const total = Math.max(await this.store.size(key), better + 1);
    const position = better + 1;
    return {
      position,
      total,
      topPercent: topPercent(position, total),
      points: dailyPoints(position, total),
    };
  }

  async total(game: AnyGame, day: string): Promise<number> {
    return this.store.size(this.key(game, day));
  }

  /** Best scores of the day, ties sharing a position (1, 2, 2, 4). */
  async top(game: AnyGame, day: string, limit: number): Promise<RankedScore[]> {
    const entries = await this.store.range(
      this.key(game, day),
      0,
      limit - 1,
      game.scoreOrder === 'desc',
    );
    const ranked: RankedScore[] = [];
    entries.forEach((entry, index) => {
      const score = unpackScore(entry.value);
      const previous = ranked[index - 1];
      const position = previous && previous.score === score ? previous.position : index + 1;
      ranked.push({ position, playerId: entry.member, score });
    });
    return ranked;
  }

  /** Today's scores of a set of players, such as friends or a group. */
  async scoresOf(
    game: AnyGame,
    day: string,
    playerIds: readonly string[],
  ): Promise<Map<string, number>> {
    const values = await this.store.valuesOf(this.key(game, day), playerIds);
    const scores = new Map<string, number>();
    values.forEach((value, i) => {
      const id = playerIds[i];
      if (value !== null && id !== undefined) scores.set(id, unpackScore(value));
    });
    return scores;
  }
}
