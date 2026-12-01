/** Daily challenges reset for everyone at 00:00 UTC. */
export function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Milliseconds until the next daily reset. */
export function msUntilNextDay(date: Date): number {
  const next = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
  return next - date.getTime();
}
