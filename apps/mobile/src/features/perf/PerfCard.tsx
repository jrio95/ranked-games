import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Card } from '@/components/Card';
import { colors, space } from '@/theme/tokens';
import type { StatsSummary } from './frame-stats';

/** Spanish number format: one decimal, decimal comma. */
export function decimal(value: number, digits = 1): string {
  return value.toFixed(digits).replace('.', ',');
}

/** Smooth when it keeps the screen's rate and under 2 % of frames stutter. */
export function isSmooth(stats: StatsSummary): boolean {
  return stats.fps >= stats.refreshHz * 0.95 && stats.jankPercent < 2;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <AppText muted style={styles.label}>
        {label}
      </AppText>
      <AppText variant="mono">{value}</AppText>
    </View>
  );
}

/** Frame rate, stutters, CPU per frame and touch latency measured during a game. */
export function PerfCard({ stats }: { stats: StatsSummary }) {
  const smooth = isSmooth(stats);
  return (
    <Card>
      <AppText variant="caption" color={smooth ? colors.accent : colors.warning}>
        {smooth ? 'FLUIDO EN ESTE DISPOSITIVO' : 'HUBO TIRONES EN ESTE DISPOSITIVO'}
      </AppText>
      <View style={styles.rows}>
        <Row label="Fluidez" value={`${decimal(stats.fps)} de ${stats.refreshHz} fps`} />
        <Row label="Tirones" value={`${decimal(stats.jankPercent)} %`} />
        <Row label="Fotograma más lento" value={`${decimal(stats.maxFrameMs)} ms`} />
        <Row label="CPU por fotograma" value={`${decimal(stats.medianWorkMs)} ms`} />
        <Row
          label="Retraso del toque"
          value={stats.latencySamples > 0 ? `${decimal(stats.medianLatencyMs)} ms` : 'sin toques'}
        />
      </View>
      <AppText variant="caption" muted>
        {stats.frames} fotogramas medidos. CPU: lo que tarda el juego en preparar cada fotograma.
        Retraso del toque: lo que tarda la app en usar tu dedo; lo que añaden la pantalla y el
        sistema es igual en cualquier app.
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  rows: { gap: space.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  label: { flexShrink: 1 },
});
