import { type ComponentType, lazy, type ReactNode, Suspense } from 'react';
import { Loading } from './Loading';

type Loader = () => Promise<{ default: ComponentType }>;

/**
 * A screen that draws with Skia, loaded on demand. On iOS and Android Skia is
 * part of the app binary, so this is a plain lazy component. The web version
 * downloads CanvasKit first.
 */
export function skiaLazy(load: Loader) {
  return lazy(load);
}

export function SkiaGate({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}
