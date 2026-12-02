/**
 * The few sorted-set operations rankings need. Redis implements them in
 * production; the in-memory version backs unit tests.
 */
export type Bound = number | { readonly exclusive: number } | '-inf' | '+inf';

export interface RankEntry {
  readonly member: string;
  readonly value: number;
}

export interface RankStore {
  /** Adds `member` only if absent. Returns true when added. */
  addOnce(key: string, member: string, value: number, ttlSeconds: number): Promise<boolean>;
  count(key: string, min: Bound, max: Bound): Promise<number>;
  size(key: string): Promise<number>;
  /** Entries by rank, `start` and `stop` inclusive, lowest value first unless `reverse`. */
  range(key: string, start: number, stop: number, reverse: boolean): Promise<RankEntry[]>;
  valuesOf(key: string, members: readonly string[]): Promise<(number | null)[]>;
  ping(): Promise<boolean>;
}

const above = (value: number, bound: Bound): boolean => {
  if (bound === '-inf') return true;
  if (bound === '+inf') return false;
  return typeof bound === 'number' ? value >= bound : value > bound.exclusive;
};

const below = (value: number, bound: Bound): boolean => {
  if (bound === '+inf') return true;
  if (bound === '-inf') return false;
  return typeof bound === 'number' ? value <= bound : value < bound.exclusive;
};

/** In-memory RankStore with Redis semantics (ties ordered by member). */
export class MemoryRankStore implements RankStore {
  private readonly sets = new Map<string, Map<string, number>>();

  private sorted(key: string): RankEntry[] {
    const set = this.sets.get(key) ?? new Map<string, number>();
    return [...set.entries()]
      .map(([member, value]) => ({ member, value }))
      .sort((a, b) => a.value - b.value || (a.member < b.member ? -1 : 1));
  }

  async addOnce(key: string, member: string, value: number): Promise<boolean> {
    const set = this.sets.get(key) ?? new Map<string, number>();
    this.sets.set(key, set);
    if (set.has(member)) return false;
    set.set(member, value);
    return true;
  }

  async count(key: string, min: Bound, max: Bound): Promise<number> {
    return this.sorted(key).filter((e) => above(e.value, min) && below(e.value, max)).length;
  }

  async size(key: string): Promise<number> {
    return this.sets.get(key)?.size ?? 0;
  }

  async range(key: string, start: number, stop: number, reverse: boolean): Promise<RankEntry[]> {
    const entries = this.sorted(key);
    if (reverse) entries.reverse();
    return entries.slice(start, stop + 1);
  }

  async valuesOf(key: string, members: readonly string[]): Promise<(number | null)[]> {
    const set = this.sets.get(key);
    return members.map((m) => set?.get(m) ?? null);
  }

  async ping(): Promise<boolean> {
    return true;
  }
}
