This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
pnpm lint                   # lint with Biome, from the repo root (this repo does not use ESLint)
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Real-time games

- Run the game loop on the UI thread: `useFrameCallback` (Reanimated) for the clock and the rules, Gesture Handler worklets for input, and Skia `createPicture` inside `useDerivedValue` for drawing. React renders only the HUD and the screens around the game. `src/features/dodge/` is the reference.
- Game rules live in `@ranked/games` as `'worklet'` functions on a fixed tick, so the server replay gives the same score. Never decide an outcome from frame timing.
- Route Skia screens through `skiaLazy` and `SkiaGate` (`src/components/SkiaGate`), exported from `src/features/skia-screens.ts`. On the web this loads CanvasKit only when needed and keeps Skia out of the bundle every page downloads.
- Measure a new game with the stats shown after each game and with the in-app performance test (`/bench`).

## Game screens

- Each game has a stage component `({ seed, onEnd })` in `src/features/<game>/`, registered in `src/features/play/stages.tsx`. `PlayFlow` does the rest for every game: rules, countdown, the server session of a ranked game, sending the inputs, and the result.
- A stage starts its clock when it mounts and records each input as `{ t: Math.round(performance.now() - startedAt), a }`, in order, never after the game's `limits.maxDurationMs`. It calls `onEnd` once, with every input.
- The result screen reads the engine, not the stage: `ResultDetails.tsx` uses `playOut` from `@ranked/games` for per-game detail.
- Import `@ranked/contracts` with `import type` only. Values the app needs at run time live in `@ranked/contracts/rules`, so Zod stays out of the app bundle.
- `EXPO_PUBLIC_API_URL` is fixed at build time. Without it the app runs in practice mode.

## Android smoke test

- The Android APK workflow runs `scripts/android-smoke.sh` on an emulator before it publishes an APK. The script finds screens by their texts and accessibility labels (the home title, the game names, `Empezar`, the header titles) and opens screens through `rankedgames://` links. Update it when you change those.

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
