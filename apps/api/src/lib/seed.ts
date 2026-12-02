import { createHmac } from 'node:crypto';

/**
 * Seed of a daily challenge. Everyone plays the same game on the same day,
 * and nobody can compute tomorrow's game without the server secret.
 */
export function dailySeed(secret: string, gameId: string, version: number, day: string): string {
  return createHmac('sha256', secret)
    .update(`daily:${gameId}:v${version}:${day}`)
    .digest('base64url')
    .slice(0, 32);
}
