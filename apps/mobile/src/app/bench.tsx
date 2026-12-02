import { SkiaGate, skiaLazy } from '@/components/SkiaGate';

const BenchScreen = skiaLazy(() =>
  import('@/features/skia-screens').then((m) => ({ default: m.BenchScreen })),
);

export default function Bench() {
  return (
    <SkiaGate>
      <BenchScreen />
    </SkiaGate>
  );
}
