import type { GameId } from '@ranked/games';

/** 1234 and 12.345: Spanish groups thousands from five digits on. */
export function formatInt(n: number): string {
  const digits = String(Math.abs(Math.trunc(n)));
  const grouped = digits.length < 5 ? digits : digits.replace(/\B(?=(\d{3})+$)/g, '.');
  return n < 0 ? `-${grouped}` : grouped;
}

/** Milliseconds as seconds to the tenth, rounded down: 23,4 s. */
export function formatSeconds(ms: number): string {
  return `${(Math.floor(ms / 100) / 10).toFixed(1).replace('.', ',')} s`;
}

function plural(n: number, one: string, many: string): string {
  return `${formatInt(n)} ${n === 1 ? one : many}`;
}

/** A score in each game's own unit. */
export function formatScore(gameId: GameId, score: number): string {
  switch (gameId) {
    case 'reaction':
      return `${formatInt(score)} ms`;
    case 'dodge':
      return formatSeconds(score);
    case 'math':
      return plural(score, 'punto', 'puntos');
    case 'digits':
      return plural(score, 'cifra', 'cifras');
  }
}

/** "1.º" for the leader, "Top 12 %" for everyone else: "Top 100 %" would undersell first place. */
export function formatRank(rank: {
  readonly position: number;
  readonly topPercent: number;
}): string {
  return rank.position === 1 ? '1.º' : `Top ${rank.topPercent} %`;
}
