import { inArray } from 'drizzle-orm';
import type { Database } from '../db/client';
import { players } from '../db/schema';

/** Looks up public player data for leaderboards. */
export interface PlayerDirectory {
  handles(ids: readonly string[]): Promise<Map<string, string>>;
}

export class DbPlayerDirectory implements PlayerDirectory {
  constructor(private readonly db: Database) {}

  async handles(ids: readonly string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db
      .select({ id: players.id, handle: players.handle })
      .from(players)
      .where(inArray(players.id, [...ids]));
    return new Map(rows.map((r) => [r.id, r.handle]));
  }
}
