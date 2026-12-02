import { digitsGame } from './games/digits';
import { dodgeGame } from './games/dodge';
import { mathGame } from './games/math';
import { reactionGame } from './games/reaction';
import type { GameId } from './ids';
import type { AnyGame } from './types';

export const GAMES: Readonly<Record<GameId, AnyGame>> = {
  reaction: reactionGame,
  math: mathGame,
  digits: digitsGame,
  dodge: dodgeGame,
};

export function getGame(id: string): AnyGame | undefined {
  return Object.hasOwn(GAMES, id) ? GAMES[id as GameId] : undefined;
}
