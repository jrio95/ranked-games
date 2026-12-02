import { DODGE, type DodgeSchedule, dodgeGame, dodgeSchedule, replay } from '@ranked/games';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { PerfCard } from '@/features/perf/PerfCard';
import { GAME_COPY } from '@/lib/game-copy';
import { colors, space } from '@/theme/tokens';
import { type DodgeOutcome, DodgeStage } from './DodgeStage';

type Stage =
  | { readonly kind: 'intro' }
  | { readonly kind: 'playing'; readonly seed: string; readonly schedule: DodgeSchedule }
  | {
      readonly kind: 'done';
      readonly outcome: DodgeOutcome;
      /** Score the server would compute from the same seed and inputs. */
      readonly verified: number | null;
    };

export function seconds(ms: number): string {
  return `${(Math.floor(ms / 100) / 10).toFixed(1).replace('.', ',')} s`;
}

export default function DodgeGame() {
  const [stage, setStage] = useState<Stage>({ kind: 'intro' });

  const start = () => {
    const seed = `practice:${Date.now()}:${Math.random()}`;
    setStage({ kind: 'playing', seed, schedule: dodgeSchedule(seed) });
  };

  if (stage.kind === 'playing') {
    const { seed } = stage;
    return (
      <DodgeStage
        key={seed}
        schedule={stage.schedule}
        onStart={(startAt) => {
          // Lets the automated performance runs on the web build play a full game.
          (globalThis as { __dodgeLive?: unknown }).__dodgeLive = {
            schedule: stage.schedule,
            startAt,
          };
        }}
        onEnd={(outcome) => {
          const server = replay(dodgeGame, seed, outcome.inputs);
          const verified = server.ok ? server.result.score : null;
          // Read by the automated performance runs on the web build.
          (globalThis as { __lastRun?: unknown }).__lastRun = { ...outcome, verified };
          setStage({ kind: 'done', outcome, verified });
        }}
      />
    );
  }

  if (stage.kind === 'done') {
    const { outcome, verified } = stage;
    const match = verified === outcome.score;
    return (
      <Screen>
        <View style={styles.body}>
          <View style={styles.text}>
            <AppText variant="caption" muted align="center">
              {outcome.score >= DODGE.durationMs ? '¡AGUANTASTE TODO!' : 'AGUANTASTE'}
            </AppText>
            <AppText variant="display" align="center" accessibilityRole="header">
              {seconds(outcome.score)}
            </AppText>
            <AppText
              variant="caption"
              align="center"
              color={match ? colors.accent : colors.warning}
            >
              {match
                ? 'Verificado: el servidor obtiene el mismo resultado.'
                : 'Aviso: la repetición del servidor no coincide.'}
            </AppText>
          </View>
          <PerfCard stats={outcome.stats} />
          <AppText variant="caption" muted align="center">
            Partida de práctica: no cuenta para el ranking.
          </AppText>
          <View style={styles.actions}>
            <Button label="Jugar otra vez" onPress={start} />
            <Button label="Inicio" variant="secondary" onPress={() => router.replace('/')} />
          </View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.body}>
        <View style={styles.text}>
          <AppText variant="title" align="center" accessibilityRole="header">
            {GAME_COPY.dodge.name}
          </AppText>
          <AppText muted align="center">
            {GAME_COPY.dodge.rules}
          </AppText>
        </View>
        <Card>
          <AppText variant="caption" muted>
            Prueba de rendimiento: al terminar verás los fotogramas por segundo, los tirones y la
            latencia del toque medidos en tu dispositivo.
          </AppText>
        </Card>
        <View style={styles.actions}>
          <Button label="Empezar" onPress={start} />
          <Button label="Volver" variant="secondary" onPress={() => router.back()} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center', gap: space.lg },
  text: { gap: space.sm },
  actions: { gap: space.sm },
});
