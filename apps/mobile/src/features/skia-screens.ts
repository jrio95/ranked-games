/**
 * Every screen that draws with Skia, in one module. Routes load it with a
 * dynamic import, so the web build keeps Skia, Reanimated and the games in a
 * single on-demand chunk instead of the bundle every page downloads.
 */
export { default as BenchScreen } from './bench/BenchScreen';
export { default as DodgeGame } from './dodge/DodgeGame';
