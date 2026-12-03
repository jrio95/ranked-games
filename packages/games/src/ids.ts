/** Every game the platform knows. Add new ids here first. */
export const GAME_IDS = ['reaction', 'math', 'digits', 'dodge'] as const;

export type GameId = (typeof GAME_IDS)[number];

export function isGameId(value: unknown): value is GameId {
  return typeof value === 'string' && (GAME_IDS as readonly string[]).includes(value);
}
