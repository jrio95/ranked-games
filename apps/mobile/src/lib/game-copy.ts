import type { GameId } from '@ranked/games';

/** Player-facing copy per game. Rules live in @ranked/games; words live here. */
export const GAME_COPY: Record<GameId, { name: string; tagline: string; rules: string }> = {
  reaction: {
    name: 'Reflejos',
    tagline: 'Toca en cuanto cambie la pantalla.',
    rules:
      'Cinco rondas. Espera a que la pantalla se ilumine y toca lo antes posible. Si tocas antes, sumas 1 segundo.',
  },
  math: {
    name: 'Cálculo rápido',
    tagline: 'Resuelve todas las cuentas que puedas en 60 segundos.',
    rules:
      'Tienes 60 segundos. La respuesta se envía sola al escribir todas sus cifras. Cada acierto suma 1 punto y cada fallo resta 1.',
  },
  digits: {
    name: 'Memoria numérica',
    tagline: 'Memoriza el número y escríbelo cuando desaparezca.',
    rules:
      'Verás un número un momento. Cuando desaparezca, escríbelo. Cada acierto añade una cifra. Al primer fallo, o si se acaba el tiempo, termina la partida.',
  },
  dodge: {
    name: 'Esquiva',
    tagline: 'Desliza el dedo y aguanta todo lo que puedas.',
    rules:
      'Mueve tu nave deslizando el dedo. Cada vez cae más y más rápido. Aguanta hasta 60 segundos sin que te den.',
  },
};
