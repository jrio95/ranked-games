import { Canvas, createPicture, Picture } from '@shopify/react-native-skia';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { type LayoutChangeEvent, ScrollView, StyleSheet, View } from 'react-native';
import { useDerivedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import {
  createFrameStats,
  type FrameStats,
  type StatsSummary,
  summarize,
} from '@/features/perf/frame-stats';
import { decimal, isSmooth } from '@/features/perf/PerfCard';
import { colors, space } from '@/theme/tokens';
import {
  BENCH_LEVELS,
  BENCH_MEASURE_MS,
  BENCH_WARMUP_MS,
  createBenchPaints,
  DODGE_PEAK_DRAWS,
  drawBench,
} from './scene';

export interface BenchResult {
  objects: number;
  draws: number;
  stats: StatsSummary;
}

interface BenchLive {
  /** Index into BENCH_LEVELS; equal to its length once finished. */
  level: number;
  levelAt: number;
  stats: FrameStats;
  results: BenchResult[];
  lastDrawMs: number;
  lastDraws: number;
}

type Stage =
  | { readonly kind: 'intro' }
  | { readonly kind: 'running'; readonly run: number }
  | { readonly kind: 'done'; readonly results: readonly BenchResult[] };

/** The heaviest level that stayed smooth, with every lighter level smooth too. */
export function smoothCeiling(results: readonly BenchResult[]): BenchResult | null {
  let best: BenchResult | null = null;
  for (const result of results) {
    if (!isSmooth(result.stats)) break;
    best = result;
  }
  return best;
}

const thousands = (n: number) => n.toLocaleString('es-ES');

export default function BenchScreen() {
  const [stage, setStage] = useState<Stage>({ kind: 'intro' });

  const start = () =>
    setStage((s) => ({ kind: 'running', run: s.kind === 'running' ? s.run + 1 : Date.now() }));

  if (stage.kind === 'running') {
    return (
      <BenchStage
        key={stage.run}
        onEnd={(results) => {
          // Read by the automated performance runs on the web build.
          (globalThis as { __bench?: unknown }).__bench = results;
          setStage({ kind: 'done', results });
        }}
      />
    );
  }

  if (stage.kind === 'done') return <BenchResults results={stage.results} onAgain={start} />;

  return (
    <Screen>
      <View style={styles.body}>
        <View style={styles.text}>
          <AppText variant="title" align="center" accessibilityRole="header">
            Prueba de rendimiento
          </AppText>
          <AppText muted align="center">
            Dibuja cada vez más objetos animados, en {BENCH_LEVELS.length} niveles de 3 segundos, y
            mide si la pantalla sigue fluida. No toques nada mientras dura.
          </AppText>
        </View>
        <View style={styles.actions}>
          <Button label="Empezar" onPress={start} />
          <Button label="Volver" variant="secondary" onPress={() => router.back()} />
        </View>
      </View>
    </Screen>
  );
}

function BenchStage({ onEnd }: { onEnd: (results: BenchResult[]) => void }) {
  const paints = useMemo(createBenchPaints, []);
  const size = useSharedValue({ width: 0, height: 0 });
  const live = useSharedValue<BenchLive | null>(null);
  const clock = useSharedValue(0);
  const [ready, setReady] = useState(false);
  const [level, setLevel] = useState(0);
  const insets = useSafeAreaInsets();

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    size.set({ width, height });
    setReady(true);
  };

  const showLevel = useCallback((index: number) => setLevel(index), []);
  const finish = useCallback((results: BenchResult[]) => onEnd(results), [onEnd]);

  const frame = useFrameCallback((info) => {
    'worklet';
    const now = performance.now();
    let b = live.get();
    if (b === null) {
      b = {
        level: 0,
        levelAt: now,
        stats: createFrameStats(),
        results: [],
        lastDrawMs: 0,
        lastDraws: 0,
      };
      live.set(b);
    }
    if (b.level >= BENCH_LEVELS.length) return;
    const elapsed = now - b.levelAt;
    if (elapsed >= BENCH_WARMUP_MS && info.timeSincePreviousFrame !== null) {
      b.stats.frames.push(info.timeSincePreviousFrame);
      b.stats.work.push(b.lastDrawMs);
    }
    if (elapsed >= BENCH_WARMUP_MS + BENCH_MEASURE_MS) {
      b.results.push({
        objects: BENCH_LEVELS[b.level] ?? 0,
        draws: b.lastDraws,
        stats: summarize(b.stats),
      });
      b.level += 1;
      b.levelAt = now;
      b.stats = createFrameStats();
      if (b.level >= BENCH_LEVELS.length) scheduleOnRN(finish, b.results);
      else scheduleOnRN(showLevel, b.level);
    }
    clock.set(now);
  }, false);

  useEffect(() => {
    if (ready) frame.setActive(true);
    return () => frame.setActive(false);
  }, [ready, frame]);

  const picture = useDerivedValue(() => {
    'worklet';
    const t = clock.get();
    const { width, height } = size.get();
    const b = live.get();
    const count = b === null ? 0 : (BENCH_LEVELS[b.level] ?? 0);
    const started = performance.now();
    let draws = 0;
    const drawn = createPicture(
      (canvas) => {
        draws = drawBench(canvas, paints, width, height, t, count);
      },
      { width, height },
    );
    if (b !== null) {
      b.lastDrawMs = performance.now() - started;
      b.lastDraws = draws;
    }
    return drawn;
  });

  const objects = BENCH_LEVELS[level] ?? 0;
  return (
    <View style={styles.stage} onLayout={onLayout}>
      {ready ? (
        <Canvas style={StyleSheet.absoluteFill}>
          <Picture picture={picture} />
        </Canvas>
      ) : null}
      <View pointerEvents="none" style={[styles.badge, { top: insets.top + space.md }]}>
        <AppText variant="heading" align="center">
          Nivel {level + 1} de {BENCH_LEVELS.length}
        </AppText>
        <AppText variant="caption" muted align="center">
          {thousands(objects)} objetos
        </AppText>
      </View>
    </View>
  );
}

function BenchResults({
  results,
  onAgain,
}: {
  results: readonly BenchResult[];
  onAgain: () => void;
}) {
  const ceiling = smoothCeiling(results);
  const hz = results[0]?.stats.refreshHz ?? 60;
  return (
    <Screen padded={false}>
      <ScrollView contentContainerStyle={styles.results}>
        <View style={styles.text}>
          <AppText variant="caption" muted align="center">
            PANTALLA A {hz} HZ
          </AppText>
          <AppText variant="title" align="center" accessibilityRole="header">
            {ceiling === null
              ? 'Tirones desde el primer nivel'
              : `Fluido hasta ${thousands(ceiling.objects)} objetos`}
          </AppText>
          {ceiling === null ? null : (
            <AppText muted align="center">
              Unas {decimal(ceiling.draws / DODGE_PEAK_DRAWS)} veces lo que dibuja Esquiva en su
              momento más intenso.
            </AppText>
          )}
        </View>
        <Card>
          <View style={styles.tableRow}>
            <AppText variant="caption" muted style={styles.cell}>
              Objetos
            </AppText>
            <AppText variant="caption" muted style={styles.cell}>
              fps
            </AppText>
            <AppText variant="caption" muted style={styles.cell}>
              Tirones
            </AppText>
            <AppText variant="caption" muted style={styles.cell}>
              CPU/fot.
            </AppText>
          </View>
          {results.map((r) => {
            const smooth = isSmooth(r.stats);
            return (
              <View key={r.objects} style={styles.tableRow}>
                <AppText variant="mono" style={styles.cell}>
                  {thousands(r.objects)}
                </AppText>
                <AppText
                  variant="mono"
                  color={smooth ? colors.accent : colors.warning}
                  style={styles.cell}
                >
                  {decimal(r.stats.fps)}
                </AppText>
                <AppText variant="mono" style={styles.cell}>
                  {decimal(r.stats.jankPercent)} %
                </AppText>
                <AppText variant="mono" style={styles.cell}>
                  {decimal(r.stats.medianWorkMs)} ms
                </AppText>
              </View>
            );
          })}
          <AppText variant="caption" muted>
            Fluido: mantiene la frecuencia de la pantalla con menos del 2 % de fotogramas lentos.
            CPU: tiempo de JavaScript para preparar cada fotograma.
          </AppText>
        </Card>
        <View style={styles.actions}>
          <Button label="Repetir" onPress={onAgain} />
          <Button label="Inicio" variant="secondary" onPress={() => router.replace('/')} />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center', gap: space.lg },
  text: { gap: space.sm },
  actions: { gap: space.sm },
  stage: { flex: 1, backgroundColor: colors.background },
  badge: { position: 'absolute', left: 0, right: 0, gap: space.xs },
  results: { padding: space.md, gap: space.lg, paddingTop: space.xl },
  tableRow: { flexDirection: 'row', gap: space.sm },
  cell: { flex: 1, textAlign: 'right' },
});
