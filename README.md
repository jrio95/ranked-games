# Ranked Games

Minijuegos diarios de un minuto con ranking. Un intento puntuable por juego y día, el mismo reto para todos, y tu posición en el ranking global, de amigos y de tu país.

Una sola base de código para iOS, Android y web.

## Estado

Fase 1, el MVP. Cuatro juegos: Reflejos, Cálculo rápido, Memoria numérica y Esquiva. Cada día hay un reto por juego con un solo intento, validado por el servidor, con tu top % y el ranking global del día. La cuenta de invitado se crea sola al abrir la app, y el modo práctica no tiene límite.

Siguiente fase: amigos y ligas.

## Stack

| Parte                   | Tecnología                                                                                      |
| ----------------------- | ----------------------------------------------------------------------------------------------- |
| App (iOS, Android, web) | Expo SDK 58 (React Native 0.88, React 19), Expo Router, Reanimated 4, Gesture Handler 3, Skia 2 |
| API                     | Hono sobre Node 24, Drizzle ORM, Postgres 18, Redis 8                                           |
| Código compartido       | `packages/games` (motor de juegos determinista) y `packages/contracts` (esquemas Zod de la API) |
| Herramientas            | TypeScript 6, pnpm workspaces, Turborepo, Biome, Vitest, fast-check                             |
| Despliegue              | API, Postgres y Redis en Railway. Web estática en Vercel. Builds nativos con EAS                |

## Estructura

```
apps/
  api/          API HTTP, base de datos y rankings
  mobile/       App Expo: iOS, Android y web
packages/
  games/        Reglas de cada juego. La app y el servidor usan el mismo código
  contracts/    Esquemas de peticiones y respuestas de la API
.railway/       Infraestructura de Railway como código
docker/         Arranque de la base de datos local
```

## Cómo se evita la trampa

1. Cada juego es una máquina de estados pura: misma semilla y mismos toques, mismo resultado.
2. La semilla del día sale de un HMAC con un secreto del servidor. Todos juegan el mismo reto, y nadie la conoce antes de empezar su intento.
3. La app envía la lista de toques con su tiempo. El servidor repite la partida con el mismo motor y calcula la puntuación él mismo. Rechaza toques fuera de orden, después del final o fechados más tarde que el momento en que llegan.
4. El intento se gasta al empezar la partida, no al terminarla. Una partida que no se envía en los 10 minutos siguientes a su duración máxima cuenta como jugada sin tocar nada: abandonar nunca sale mejor que terminar.
5. Cada partida guarda señales para revisar a mano, como tiempos de reacción imposibles o aciertos a un ritmo sobrehumano.

## Rendimiento de los juegos

Los juegos en tiempo real, como Esquiva, no pasan por React mientras se juega. El reloj y las reglas (Reanimated), el dedo (Gesture Handler) y el dibujo (Skia) corren en el hilo de la interfaz, fotograma a fotograma. React solo pinta el marcador y las pantallas de alrededor.

Las colisiones se deciden cada 8 ms con el motor compartido, no por fotograma. Un móvil a 60 Hz, otro a 120 Hz y el servidor obtienen la misma puntuación.

Para medir un dispositivo:

- Al terminar Esquiva, la app muestra los fotogramas por segundo, los tirones, el tiempo de CPU por fotograma y el retraso del toque.
- La prueba de rendimiento de la pantalla de inicio (`/bench`) dibuja cada vez más objetos y dice hasta dónde se mantiene fluido.

En la web, Skia usa CanvasKit (WebAssembly, unos 8 MB). Se descarga solo al abrir un juego que lo necesita. `scripts/copy-canvaskit.mjs` lo copia a `apps/mobile/public/` en cada `dev`, `web` y `build`.

## Empezar en local

Necesitas Node 24 (`.nvmrc`), Corepack y Docker.

```bash
corepack enable                          # instala la versión de pnpm del repo
pnpm install
docker compose up -d                     # Postgres y Redis locales
cp apps/api/.env.example apps/api/.env
cp apps/mobile/.env.example apps/mobile/.env
pnpm --filter @ranked/api db:migrate
pnpm dev                                 # API en :8787 y servidor de Expo
```

En el servidor de Expo pulsa `w` para la web, `i` para el simulador de iOS o `a` para Android. Para el móvil físico, usa una build de desarrollo (ver abajo) y pon en `EXPO_PUBLIC_API_URL` la IP de tu ordenador en la red local.

`EXPO_PUBLIC_API_URL` se fija al compilar la app. Sin ella, la app funciona en modo práctica: sin cuenta, sin reto del día y sin ranking.

## Comandos

| Comando                                 | Qué hace                                                              |
| --------------------------------------- | --------------------------------------------------------------------- |
| `pnpm dev`                              | API y app en modo desarrollo                                          |
| `pnpm check`                            | Biome, tipos y tests de todo el repo                                  |
| `pnpm format`                           | Formatea y aplica arreglos de Biome                                   |
| `pnpm build`                            | API empaquetada (`apps/api/dist`) y web estática (`apps/mobile/dist`) |
| `pnpm --filter @ranked/api db:generate` | Crea una migración a partir de `src/db/schema.ts`                     |

Los tests de integración usan Postgres y Redis reales cuando existen estas variables. Reconstruyen el esquema, así que solo aceptan una base de datos acabada en `_test` (Docker Compose ya crea `ranked_test`):

```bash
TEST_DATABASE_URL=postgres://ranked:ranked@localhost:5432/ranked_test \
TEST_REDIS_URL=redis://localhost:6379 \
pnpm test
```

## Despliegue

- **API**: Railway. `.railway/railway.ts` define Postgres, Redis y el servicio de la API (Dockerfile, migraciones antes de cada despliegue, comprobación en `/health`). `SEED_SECRET` y `CORS_ORIGINS` se guardan como variables en Railway.
- **Web**: proyecto de Vercel con `apps/mobile` como directorio raíz. La configuración está en `apps/mobile/vercel.json`.
- **iOS y Android**: EAS. La primera vez, `pnpm dlx eas-cli@latest init` dentro de `apps/mobile`. Después, `eas build --profile development` para una build de desarrollo, o `--profile production` para las tiendas.

## APK de Android para probar

El workflow **Android APK** compila un APK de release para instalar en el móvil (firmado con la clave de depuración de la plantilla de Expo: vale para probar, no para la Play Store).

- Se lanza a mano desde la pestaña Actions, o al poner la etiqueta `apk` en una pull request.
- Usa la variable de repositorio `EXPO_PUBLIC_API_URL` (o la que pases al lanzarlo a mano). Sin ninguna, el APK sale en modo práctica.
- Antes de publicarlo, una copia x86_64 pasa una prueba de humo en un emulador Android (`apps/mobile/scripts/android-smoke.sh`): abre la pantalla de inicio, juega unos segundos a cada juego y abre el ranking y el nombre. Falla si la app se cierra, si hay un error de JavaScript o si una pantalla no aparece. Las capturas quedan en el artefacto `smoke-test`.
- Si pasa, el APK sustituye al de la pre-release `android-preview`, con un enlace fijo para instalarlo desde el móvil: <https://github.com/jrio95/ranked-games/releases/download/android-preview/ranked-games.apk>
- También queda como artefacto de la ejecución durante 14 días. Solo incluye arm64, la arquitectura de todos los móviles Android de los últimos años.

## CI

Cada pull request pasa Biome, tipos y tests con Postgres y Redis, exporta la web y comprueba que la imagen de la API arranca, migra y responde en `/health`.
