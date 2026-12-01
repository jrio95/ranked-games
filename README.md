# Ranked Games

Minijuegos diarios de ~1 minuto. Una partida puntuable por juego y día. Ranking global y percentil ("top 18%").

## Stack

- Next.js (App Router) + Tailwind → Vercel
- Postgres → Railway
- Prisma ORM

## Arrancar en local

```bash
cp .env.example .env   # pon tu DATABASE_URL
npm install
npm run db:push        # crea las tablas
npm run dev
```

## Estructura

- `src/lib/games.ts` – registro de juegos (añade aquí nuevos).
- `src/lib/ranking.ts` – posición, percentil y ranking del día.
- `src/app/api/scores` – guarda la primera partida del día y devuelve el top %.
- `src/app/api/leaderboard` – ranking del día.
- `src/components/ReactionGame.tsx` – juego 1: Reflejos.

## Próximos pasos

- Más juegos (memoria numérica, cálculo rápido, Stroop).
- Ligas semanales con ascenso/descenso.
- Login (email/Google) y anti-trampas en servidor.
- Rachas y compartir resultado.
