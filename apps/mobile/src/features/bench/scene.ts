import { BlurStyle, type SkCanvas, Skia, type SkPaint } from '@shopify/react-native-skia';
import { colors } from '@/theme/tokens';

/** Objects drawn per level. Each one is 2 draw calls, plus a blurred glow every 10th. */
export const BENCH_LEVELS = [250, 500, 1000, 2000, 4000] as const;
export const BENCH_WARMUP_MS = 500;
export const BENCH_MEASURE_MS = 2500;
/** Draw calls in Esquiva's busiest frame: 22 obstacles × 8, 180 stars, the field and the ship. */
export const DODGE_PEAK_DRAWS = 384;

export interface BenchPaints {
  field: SkPaint;
  fill: SkPaint;
  glow: SkPaint;
}

export function createBenchPaints(): BenchPaints {
  const field = Skia.Paint();
  field.setColor(Skia.Color('#0E1322'));
  const fill = Skia.Paint();
  fill.setAntiAlias(true);
  const glow = Skia.Paint();
  glow.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 8, true));
  return { field, fill, glow };
}

const PALETTE = [Skia.Color('#F97316'), Skia.Color('#FB7185'), Skia.Color(colors.accent)];
const WHITE = Skia.Color('#FFFFFF');

function hash(n: number): number {
  'worklet';
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Draws `count` falling, swaying circles at time `t` (ms). Returns the draw calls made. */
export function drawBench(
  canvas: SkCanvas,
  p: BenchPaints,
  width: number,
  height: number,
  t: number,
  count: number,
): number {
  'worklet';
  canvas.drawRect(Skia.XYWHRect(0, 0, width, height), p.field);
  let draws = 1;
  for (let i = 0; i < count; i++) {
    const h = hash(i);
    const r = 5 + (h % 10);
    const speed = 0.05 + ((h >>> 4) % 100) / 1000;
    const span = height + 2 * r;
    const y = ((((h >>> 16) % 10000) / 10000) * span + t * speed) % span;
    const x = (((h >>> 8) % 10000) / 10000) * width + Math.sin(t * 0.002 + i) * 12;
    const color = PALETTE[i % 3] ?? WHITE;
    if (i % 10 === 0) {
      p.glow.setColor(color);
      p.glow.setAlphaf(0.6);
      canvas.drawCircle(x, y - r, r * 1.5, p.glow);
      draws += 1;
    }
    p.fill.setColor(color);
    p.fill.setAlphaf(1);
    canvas.drawCircle(x, y - r, r, p.fill);
    p.fill.setColor(WHITE);
    p.fill.setAlphaf(0.3);
    canvas.drawCircle(x - r * 0.3, y - r * 1.3, r * 0.35, p.fill);
    draws += 2;
  }
  return draws;
}
