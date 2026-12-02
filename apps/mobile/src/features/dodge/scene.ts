import { DODGE, DODGE_STRIDE, type DodgeSchedule, firstVisible, obstacleX } from '@ranked/games';
import {
  BlurStyle,
  ClipOp,
  PaintStyle,
  type SkCanvas,
  Skia,
  type SkPaint,
} from '@shopify/react-native-skia';
import { colors } from '@/theme/tokens';

/** Paints are created once and recoloured per draw, so a frame allocates almost nothing. */
export interface DodgePaints {
  field: SkPaint;
  star: SkPaint;
  glow: SkPaint;
  fill: SkPaint;
  ring: SkPaint;
}

export function createDodgePaints(): DodgePaints {
  const field = Skia.Paint();
  field.setColor(Skia.Color('#0E1322'));
  const star = Skia.Paint();
  star.setColor(Skia.Color('#FFFFFF'));
  const glow = Skia.Paint();
  glow.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 10, true));
  const fill = Skia.Paint();
  fill.setAntiAlias(true);
  const ring = Skia.Paint();
  ring.setStyle(PaintStyle.Stroke);
  ring.setStrokeWidth(6);
  ring.setAntiAlias(true);
  return { field, star, glow, fill, ring };
}

export interface Viewport {
  width: number;
  height: number;
  /** Field units to points. */
  scale: number;
  ox: number;
  oy: number;
}

const OBSTACLE = Skia.Color('#F97316');
const OBSTACLE_HOT = Skia.Color('#FB7185');
const PLAYER = Skia.Color(colors.accent);
const WHITE = Skia.Color('#FFFFFF');
const STARS_PER_LAYER = 60;
const STAR_SPEED = [0.02, 0.045, 0.09];
const STAR_SIZE = [1.6, 2.4, 3.4];
const STAR_ALPHA = [0.3, 0.5, 0.8];
const TRAIL = 5;
const EXHAUST = 24;
const SPARKS = 90;

/** Small integer hash for stable per-index randomness in visuals only. */
function hash(n: number): number {
  'worklet';
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Draws one frame. `t` is the game clock in ms, `px` the player's x in field
 * units, `hitAt` the tick of the crash or -1. The world freezes at the crash
 * while the explosion plays.
 */
export function drawDodge(
  canvas: SkCanvas,
  p: DodgePaints,
  s: DodgeSchedule,
  view: Viewport,
  t: number,
  px: number,
  hitAt: number,
): number {
  'worklet';
  const world = hitAt >= 0 ? hitAt : t;
  let draws = 0;

  canvas.save();
  canvas.translate(view.ox, view.oy);
  canvas.scale(view.scale, view.scale);
  canvas.drawRect(Skia.XYWHRect(0, 0, DODGE.width, DODGE.height), p.field);
  canvas.clipRect(Skia.XYWHRect(0, 0, DODGE.width, DODGE.height), ClipOp.Intersect, true);
  draws += 1;

  // Star field in three parallax layers.
  for (let layer = 0; layer < 3; layer++) {
    p.star.setAlphaf(STAR_ALPHA[layer] ?? 0.5);
    const speed = STAR_SPEED[layer] ?? 0.05;
    const size = STAR_SIZE[layer] ?? 2;
    for (let k = 0; k < STARS_PER_LAYER; k++) {
      const h = hash(layer * 1000 + k);
      const x = h % DODGE.width;
      const y = ((h >>> 11) % DODGE.height) + world * speed;
      canvas.drawCircle(x, y % DODGE.height, size, p.star);
      draws += 1;
    }
  }

  // Falling obstacles with a trail, a glow and a highlight.
  for (let i = firstVisible(s, world); i < s.count; i++) {
    const o = i * DODGE_STRIDE;
    const spawnAt = s.data[o] ?? 0;
    if (spawnAt > world) break;
    const r = s.data[o + 2] ?? 0;
    const vy = s.data[o + 3] ?? 0;
    const y = -r + (world - spawnAt) * vy;
    if (y - r > DODGE.height) continue;
    const x = obstacleX(s, i, world);
    const near = Math.abs(y - DODGE.playerY) < 220;
    for (let k = TRAIL; k >= 1; k--) {
      p.fill.setColor(OBSTACLE);
      p.fill.setAlphaf(0.16 * (1 - k / (TRAIL + 1)));
      canvas.drawCircle(x, y - k * vy * 16, r * (1 - k * 0.12), p.fill);
    }
    p.glow.setColor(near ? OBSTACLE_HOT : OBSTACLE);
    p.glow.setAlphaf(0.55);
    canvas.drawCircle(x, y, r * 1.3, p.glow);
    p.fill.setColor(near ? OBSTACLE_HOT : OBSTACLE);
    p.fill.setAlphaf(1);
    canvas.drawCircle(x, y, r, p.fill);
    p.fill.setColor(WHITE);
    p.fill.setAlphaf(0.28);
    canvas.drawCircle(x - r * 0.3, y - r * 0.3, r * 0.35, p.fill);
    draws += TRAIL + 3;
  }

  const py = DODGE.playerY;
  if (hitAt < 0) {
    // Exhaust particles under the player.
    p.fill.setColor(PLAYER);
    for (let k = 0; k < EXHAUST; k++) {
      const phase = (t * 0.0025 + k / EXHAUST) % 1;
      const jitter = ((hash(k) % 21) - 10) * (1 - phase) * 1.6;
      p.fill.setAlphaf(0.6 * (1 - phase));
      canvas.drawCircle(px + jitter, py + 22 + phase * 150, 8 * (1 - phase) + 1, p.fill);
    }
    p.glow.setColor(PLAYER);
    p.glow.setAlphaf(0.7);
    canvas.drawCircle(px, py, DODGE.playerR * 1.7, p.glow);
    p.fill.setAlphaf(1);
    canvas.drawCircle(px, py, DODGE.playerR, p.fill);
    p.fill.setColor(WHITE);
    p.fill.setAlphaf(0.85);
    canvas.drawCircle(px, py, DODGE.playerR * 0.42, p.fill);
    draws += EXHAUST + 3;
  } else {
    // Explosion: sparks and a shock ring for 0.9 s.
    const dt = Math.max(0, t - hitAt);
    const fade = Math.max(0, 1 - dt / 900);
    if (fade > 0) {
      for (let k = 0; k < SPARKS; k++) {
        const angle = k * 2.39996;
        const speed = 0.25 + (hash(k) % 100) / 220;
        const dist = speed * dt * (1 - dt / 2000);
        p.fill.setColor(k % 3 === 0 ? WHITE : k % 3 === 1 ? PLAYER : OBSTACLE);
        p.fill.setAlphaf(fade);
        canvas.drawCircle(
          px + Math.cos(angle) * dist,
          py + Math.sin(angle) * dist,
          3 + 6 * fade,
          p.fill,
        );
      }
      p.ring.setColor(WHITE);
      p.ring.setAlphaf(Math.max(0, 1 - dt / 500));
      canvas.drawCircle(px, py, 20 + dt * 0.9, p.ring);
      draws += SPARKS + 1;
    }
  }

  canvas.restore();
  return draws;
}
