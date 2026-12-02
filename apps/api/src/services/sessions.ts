import { and, eq } from 'drizzle-orm';
import type { Database } from '../db/client';
import { gameSessions } from '../db/schema';

export type SessionMode = 'ranked' | 'practice';
export type SessionStatus = 'started' | 'submitted' | 'rejected';

export interface SessionRecord {
  readonly id: string;
  readonly playerId: string;
  readonly gameId: string;
  readonly gameVersion: number;
  readonly mode: SessionMode;
  /** UTC day of the daily challenge. */
  readonly day: string;
  readonly seed: string;
  readonly status: SessionStatus;
  readonly startedAt: Date;
  readonly score: number | null;
}

export interface NewSession {
  readonly playerId: string;
  readonly gameId: string;
  readonly gameVersion: number;
  readonly mode: SessionMode;
  readonly day: string;
  readonly seed: string;
  readonly startedAt: Date;
}

export interface SessionOutcome {
  readonly status: 'submitted' | 'rejected';
  readonly score: number | null;
  readonly flags: readonly string[];
  readonly inputs: unknown;
  readonly client: unknown;
  readonly submittedAt: Date;
}

export interface SessionStore {
  /** Null when the player already has a ranked attempt at that game that day. */
  start(session: NewSession): Promise<SessionRecord | null>;
  get(id: string): Promise<SessionRecord | null>;
  /** The player's ranked attempts on a day, one per game at most. */
  rankedOn(playerId: string, day: string): Promise<SessionRecord[]>;
  /** Closes a started session. False when another request closed it first. */
  close(id: string, outcome: SessionOutcome): Promise<boolean>;
}

const columns = {
  id: gameSessions.id,
  playerId: gameSessions.playerId,
  gameId: gameSessions.gameId,
  gameVersion: gameSessions.gameVersion,
  mode: gameSessions.mode,
  day: gameSessions.day,
  seed: gameSessions.seed,
  status: gameSessions.status,
  startedAt: gameSessions.startedAt,
  score: gameSessions.score,
};

export class DbSessionStore implements SessionStore {
  constructor(private readonly db: Database) {}

  async start(session: NewSession): Promise<SessionRecord | null> {
    // The partial unique index allows one ranked attempt per player, game and day.
    const rows = await this.db
      .insert(gameSessions)
      .values(session)
      .onConflictDoNothing()
      .returning(columns);
    return rows[0] ?? null;
  }

  async get(id: string): Promise<SessionRecord | null> {
    const rows = await this.db
      .select(columns)
      .from(gameSessions)
      .where(eq(gameSessions.id, id))
      .limit(1);
    return rows[0] ?? null;
  }

  rankedOn(playerId: string, day: string): Promise<SessionRecord[]> {
    return this.db
      .select(columns)
      .from(gameSessions)
      .where(
        and(
          eq(gameSessions.playerId, playerId),
          eq(gameSessions.day, day),
          eq(gameSessions.mode, 'ranked'),
        ),
      );
  }

  async close(id: string, outcome: SessionOutcome): Promise<boolean> {
    const rows = await this.db
      .update(gameSessions)
      .set({
        status: outcome.status,
        score: outcome.score,
        flags: [...outcome.flags],
        inputs: outcome.inputs,
        client: outcome.client,
        submittedAt: outcome.submittedAt,
      })
      .where(and(eq(gameSessions.id, id), eq(gameSessions.status, 'started')))
      .returning({ id: gameSessions.id });
    return rows.length === 1;
  }
}

/** In-memory SessionStore with the same rules, for unit tests. */
export class MemorySessionStore implements SessionStore {
  readonly rows = new Map<string, SessionRecord & { flags?: readonly string[] }>();

  async start(session: NewSession): Promise<SessionRecord | null> {
    const clash = [...this.rows.values()].some(
      (s) =>
        session.mode === 'ranked' &&
        s.mode === 'ranked' &&
        s.playerId === session.playerId &&
        s.gameId === session.gameId &&
        s.day === session.day,
    );
    if (clash) return null;
    const row: SessionRecord = {
      ...session,
      id: crypto.randomUUID(),
      status: 'started',
      score: null,
    };
    this.rows.set(row.id, row);
    return row;
  }

  async get(id: string): Promise<SessionRecord | null> {
    return this.rows.get(id) ?? null;
  }

  async rankedOn(playerId: string, day: string): Promise<SessionRecord[]> {
    return [...this.rows.values()].filter(
      (s) => s.playerId === playerId && s.day === day && s.mode === 'ranked',
    );
  }

  async close(id: string, outcome: SessionOutcome): Promise<boolean> {
    const row = this.rows.get(id);
    if (row?.status !== 'started') return false;
    this.rows.set(id, {
      ...row,
      status: outcome.status,
      score: outcome.score,
      flags: outcome.flags,
    });
    return true;
  }
}
