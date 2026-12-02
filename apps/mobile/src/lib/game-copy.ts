import type { GameId } from '@ranked/games';

/** Player-facing copy per game. Rules live in @ranked/games; words live here. */
export const GAME_COPY: Record<GameId, { name: string; tagline: string; rules: string }> = {
  reaction: {
    name: 'Reflejos',
    tagline: 'Toca en cuanto cambie la pantalla.',
    rules:
      'Cinco rondas. Espera a que la pantalla se ilumine y toca lo antes posible. Si tocas antes, sumas 1 segundo.',
  },
};
