import {
  type ComponentType,
  type LazyExoticComponent,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useState,
} from 'react';
import { Loading } from './Loading';

// biome-ignore lint/suspicious/noExplicitAny: same bound as React's own lazy()
type AnyComponent = ComponentType<any>;

export type SkiaScreen<C extends AnyComponent> = LazyExoticComponent<C> & {
  /** Starts loading now, for example while the player reads the rules. */
  preload: () => void;
};

/**
 * On the web Skia runs on CanvasKit (WebAssembly, served from /canvaskit.wasm).
 * It loads only when a Skia screen opens, before that screen's code runs, so
 * the rest of the site never pays for it.
 */
export function skiaLazy<C extends AnyComponent>(
  load: () => Promise<{ default: C }>,
): SkiaScreen<C> {
  let loading: Promise<{ default: C }> | null = null;
  const start = () => {
    loading ??= (async () => {
      const { LoadSkiaWeb } = await import('@shopify/react-native-skia/lib/module/web');
      await LoadSkiaWeb({ locateFile: (file) => `/${file}` });
      return load();
    })();
    return loading;
  };
  return Object.assign(lazy(start), { preload: () => void start() });
}

/** CanvasKit needs a browser: the static pre-render and the first paint show the spinner. */
export function SkiaGate({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return <Loading />;
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}
