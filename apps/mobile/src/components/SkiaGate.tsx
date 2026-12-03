import {
  type ComponentType,
  type LazyExoticComponent,
  lazy,
  type ReactNode,
  Suspense,
} from 'react';
import { Loading } from './Loading';

// biome-ignore lint/suspicious/noExplicitAny: same bound as React's own lazy()
type AnyComponent = ComponentType<any>;

export type SkiaScreen<C extends AnyComponent> = LazyExoticComponent<C> & {
  /** Starts loading now, for example while the player reads the rules. */
  preload: () => void;
};

/**
 * A screen that draws with Skia, loaded on demand. On iOS and Android Skia is
 * part of the app binary, so this is a plain lazy component. The web version
 * downloads CanvasKit first.
 */
export function skiaLazy<C extends AnyComponent>(
  load: () => Promise<{ default: C }>,
): SkiaScreen<C> {
  let loading: Promise<{ default: C }> | null = null;
  const start = () => {
    loading ??= load();
    return loading;
  };
  return Object.assign(lazy(start), { preload: () => void start() });
}

export function SkiaGate({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}
