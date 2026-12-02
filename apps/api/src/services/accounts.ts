import { createHash, randomBytes, randomInt } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import type { Database } from '../db/client';
import { players } from '../db/schema';

export interface PlayerRecord {
  readonly id: string;
  readonly handle: string;
}

/** A device's secret. Shown once to the app, stored only as a hash. */
export function newToken(): string {
  return `rg_${randomBytes(32).toString('base64url')}`;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** "Jugador48213". Each retry after a clash adds a digit. */
export function guestHandle(attempt = 0): string {
  const digits = 5 + attempt;
  return `Jugador${randomInt(10 ** (digits - 1), 10 ** digits)}`;
}

export interface PlayerStore {
  /** Null when the handle is already taken. */
  create(handle: string, tokenHash: string): Promise<PlayerRecord | null>;
  byTokenHash(tokenHash: string): Promise<PlayerRecord | null>;
  /** Null when someone else already uses the handle. */
  rename(id: string, handle: string): Promise<PlayerRecord | null>;
  handles(ids: readonly string[]): Promise<Map<string, string>>;
}

/** Postgres reports a unique violation as SQLSTATE 23505, sometimes wrapped by Drizzle. */
function isUniqueViolation(error: unknown): boolean {
  let e: unknown = error;
  for (let depth = 0; depth < 5 && typeof e === 'object' && e !== null; depth++) {
    if ((e as { code?: unknown }).code === '23505') return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

const columns = { id: players.id, handle: players.handle };

export class DbPlayerStore implements PlayerStore {
  constructor(private readonly db: Database) {}

  async create(handle: string, tokenHash: string): Promise<PlayerRecord | null> {
    const rows = await this.db
      .insert(players)
      .values({ handle, tokenHash })
      .onConflictDoNothing()
      .returning(columns);
    return rows[0] ?? null;
  }

  async byTokenHash(tokenHash: string): Promise<PlayerRecord | null> {
    const rows = await this.db
      .select(columns)
      .from(players)
      .where(eq(players.tokenHash, tokenHash))
      .limit(1);
    return rows[0] ?? null;
  }

  async rename(id: string, handle: string): Promise<PlayerRecord | null> {
    try {
      const rows = await this.db
        .update(players)
        .set({ handle })
        .where(eq(players.id, id))
        .returning(columns);
      return rows[0] ?? null;
    } catch (error) {
      if (isUniqueViolation(error)) return null;
      throw error;
    }
  }

  async handles(ids: readonly string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db
      .select(columns)
      .from(players)
      .where(inArray(players.id, [...ids]));
    return new Map(rows.map((r) => [r.id, r.handle]));
  }
}

/** In-memory PlayerStore with the same rules, for unit tests. */
export class MemoryPlayerStore implements PlayerStore {
  private readonly rows = new Map<string, PlayerRecord & { tokenHash: string }>();

  private taken(handle: string, except?: string): boolean {
    const lower = handle.toLowerCase();
    return [...this.rows.values()].some((p) => p.handle.toLowerCase() === lower && p.id !== except);
  }

  async create(handle: string, tokenHash: string): Promise<PlayerRecord | null> {
    if (this.taken(handle)) return null;
    const id = crypto.randomUUID();
    this.rows.set(id, { id, handle, tokenHash });
    return { id, handle };
  }

  async byTokenHash(tokenHash: string): Promise<PlayerRecord | null> {
    const row = [...this.rows.values()].find((p) => p.tokenHash === tokenHash);
    return row ? { id: row.id, handle: row.handle } : null;
  }

  async rename(id: string, handle: string): Promise<PlayerRecord | null> {
    const row = this.rows.get(id);
    if (!row || this.taken(handle, id)) return null;
    this.rows.set(id, { ...row, handle });
    return { id, handle };
  }

  async handles(ids: readonly string[]): Promise<Map<string, string>> {
    const found = new Map<string, string>();
    for (const id of ids) {
      const row = this.rows.get(id);
      if (row) found.set(id, row.handle);
    }
    return found;
  }
}
