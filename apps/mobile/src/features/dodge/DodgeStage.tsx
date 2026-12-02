import {
  createDodgeSim,
  DODGE,
  type DodgeSchedule,
  type DodgeSim,
  dodgeIsOver,
  dodgeRun,
  dodgeScore,
} from '@ranked/games';
import { Canvas, createPicture, Picture } from '@shopify/react-native-skia';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useDerivedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { AppText } from '@/components/AppText';
import {
  createFrameStats,
  type FrameStats,
  type StatsSummary,
  summarize,
} from '@/features/perf/frame-stats';
import { colors, space } from '@/theme/tokens';
import { createDodgePaints, drawDodge, type Viewport } from './scene';

/** Everything the frame loop owns. Lives on the UI thread and is mutated in place. */
interface Live {
  startAt: number;
  sim: DodgeSim;
  inputT: number[];
  inputX: number[];
  /** Latest finger position in field units, for drawing. */
  px: number;
  /** performance.now() of the oldest input not yet drawn, or 0. */
  pendingInputAt: number;
  /** Game time when the crash or the time limit was detected, or -1. */
  endAt: number;
  reported: boolean;
  lastHudAt: number;
  lastDrawMs: number;
  stats: FrameStats;
}

export interface DodgeOutcome {
  score: number;
  inputs: { t: number; a: number }[];
  stats: StatsSummary;
}

/** Frames ignored at the start of the stats, while the first frames settle. */
const WARMUP_FRAMES = 30;
const EXPLOSION_MS = 1000;

type HudUpdate = (ms: number, fps: number) => void;

/**
 * The game loop runs entirely on the UI thread: the finger (Gesture Handler
 * worklet), the rules (shared engine, fixed 8 ms tick), the drawing (Skia
 * picture) and the timing stats. React only shows the HUD and the result.
 */
export function DodgeStage({
  schedule,
  onStart,
  onEnd,
}: {
  schedule: DodgeSchedule;
  /** Called once with the performance.now() of the first frame, the game's time zero. */
  onStart: (startAt: number) => void;
  onEnd: (outcome: DodgeOutcome) => void;
}) {
  const paints = useMemo(createDodgePaints, []);
  const view = useSharedValue<Viewport>({ width: 0, height: 0, scale: 1, ox: 0, oy: 0 });
  const live = useSharedValue<Live | null>(null);
  const clock = useSharedValue(0);
  const [ready, setReady] = useState(false);
  const hud = useRef<HudUpdate>(() => {});

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    const scale = Math.min(width / DODGE.width, height / DODGE.height);
    view.set({
      width,
      height,
      scale,
      ox: (width - DODGE.width * scale) / 2,
      oy: (height - DODGE.height * scale) / 2,
    });
    setReady(true);
  };

  const updateHud = useCallback<HudUpdate>((ms, fps) => hud.current(ms, fps), []);
  const finish = useCallback(
    (score: number, inputT: number[], inputX: number[], stats: StatsSummary) => {
      onEnd({ score, inputs: inputT.map((t, i) => ({ t, a: inputX[i] ?? 0 })), stats });
    },
    [onEnd],
  );

  const frame = useFrameCallback((info) => {
    'worklet';
    const now = performance.now();
    let g = live.get();
    if (g === null) {
      g = {
        startAt: now,
        sim: createDodgeSim(),
        inputT: [],
        inputX: [],
        px: DODGE.width / 2,
        pendingInputAt: 0,
        endAt: -1,
        reported: false,
        lastHudAt: -1000,
        lastDrawMs: 0,
        stats: createFrameStats(),
      };
      live.set(g);
      scheduleOnRN(onStart, now);
    }
    const t = now - g.startAt;
    if (info.timeSincePreviousFrame !== null) g.stats.frames.push(info.timeSincePreviousFrame);
    if (g.pendingInputAt > 0) {
      g.stats.latency.push(now - g.pendingInputAt);
      g.pendingInputAt = 0;
    }

    if (g.endAt < 0) {
      dodgeRun(schedule, g.sim, g.inputT, g.inputX, t);
      if (dodgeIsOver(g.sim)) g.endAt = t;
    } else if (!g.reported && t - g.endAt > (g.sim.hitAt >= 0 ? EXPLOSION_MS : 300)) {
      g.reported = true;
      scheduleOnRN(
        finish,
        dodgeScore(g.sim),
        g.inputT,
        g.inputX,
        summarize(g.stats, WARMUP_FRAMES),
      );
    }

    if (t - g.lastHudAt >= 100) {
      g.lastHudAt = t;
      const recent = g.stats.frames.slice(-30);
      let sum = 0;
      for (const ms of recent) sum += ms;
      const shown = g.sim.hitAt >= 0 ? g.sim.hitAt : Math.min(t, DODGE.durationMs);
      scheduleOnRN(updateHud, shown, recent.length > 0 ? (1000 * recent.length) / sum : 0);
    }

    clock.set(t);
    g.stats.work.push(performance.now() - now + g.lastDrawMs);
  }, false);

  useEffect(() => {
    if (ready) frame.setActive(true);
  }, [ready, frame]);

  const picture = useDerivedValue(() => {
    'worklet';
    const t = clock.get();
    const v = view.get();
    const g = live.get();
    const started = performance.now();
    const drawn = createPicture(
      (canvas) => {
        drawDodge(
          canvas,
          paints,
          schedule,
          v,
          t,
          g === null ? DODGE.width / 2 : g.px,
          g === null ? -1 : g.sim.hitAt,
        );
      },
      { width: v.width, height: v.height },
    );
    if (g !== null) g.lastDrawMs = performance.now() - started;
    return drawn;
  });

  const moveTo = (x: number) => {
    'worklet';
    const g = live.get();
    if (g === null || g.endAt >= 0) return;
    const v = view.get();
    const field = (x - v.ox) / v.scale;
    const fx = Math.round(Math.min(DODGE.width - DODGE.playerR, Math.max(DODGE.playerR, field)));
    const now = performance.now();
    // Rounded up, so an input is never dated before a tick that already ran.
    const t = Math.ceil(now - g.startAt);
    // The last frame may not have seen the time limit yet; the server rejects later inputs.
    if (t > DODGE.durationMs) return;
    const n = g.inputT.length;
    const last = g.inputT[n - 1];
    if (last !== undefined && Math.ceil(last / DODGE.tickMs) === Math.ceil(t / DODGE.tickMs)) {
      // Only the last input before a tick counts, so keep one per tick.
      g.inputT[n - 1] = t;
      g.inputX[n - 1] = fx;
    } else {
      g.inputT.push(t);
      g.inputX.push(fx);
    }
    g.px = fx;
    if (g.pendingInputAt === 0) g.pendingInputAt = now;
  };

  const pan = usePanGesture({
    minDistance: 0,
    onBegin: (event) => {
      'worklet';
      moveTo(event.x);
    },
    onUpdate: (event) => {
      'worklet';
      moveTo(event.x);
    },
  });

  return (
    <GestureDetector gesture={pan}>
      <View style={styles.stage} onLayout={onLayout}>
        {ready ? (
          <Canvas style={StyleSheet.absoluteFill}>
            <Picture picture={picture} />
          </Canvas>
        ) : null}
        <Hud register={hud} />
      </View>
    </GestureDetector>
  );
}

/** Time survived, to the tenth, and live frame rate. Updated ten times a second. */
function Hud({ register }: { register: { current: HudUpdate } }) {
  const [state, setState] = useState({ ms: 0, fps: 0 });
  const insets = useSafeAreaInsets();
  useEffect(() => {
    register.current = (ms, fps) => setState({ ms, fps });
    return () => {
      register.current = () => {};
    };
  }, [register]);

  return (
    <View pointerEvents="none" style={[styles.hud, { top: insets.top + space.md }]}>
      <AppText variant="display" align="center" style={styles.time}>
        {(Math.floor(state.ms / 100) / 10).toFixed(1).replace('.', ',')} s
      </AppText>
      <AppText variant="caption" muted align="center">
        {Math.round(state.fps)} fps
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, backgroundColor: colors.background, userSelect: 'none' },
  hud: { position: 'absolute', left: 0, right: 0, gap: space.xs },
  time: { fontVariant: ['tabular-nums'] },
});
