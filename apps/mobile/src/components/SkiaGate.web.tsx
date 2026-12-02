import { type ComponentType, lazy, type ReactNode, Suspense, useEffect, useState } from 'react';
import { Loading } from './Loading';

type Loader = () => Promise<{ default: ComponentType }>;

/**
 * On the web Skia runs on CanvasKit (WebAssembly, served from /canvaskit.wasm).
 * It loads only when a Skia screen opens, before that screen's code runs, so
 * the rest of the site never pays for it.
 */
export function skiaLazy(load: Loader) {
  return lazy(async () => {
    const { LoadSkiaWeb } = await import('@shopify/react-native-skia/lib/module/web');
    await LoadSkiaWeb({ locateFile: (file) => `/${file}` });
    return load();
  });
}

/** CanvasKit needs a browser: the static pre-render and the first paint show the spinner. */
export function SkiaGate({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return <Loading />;
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}
