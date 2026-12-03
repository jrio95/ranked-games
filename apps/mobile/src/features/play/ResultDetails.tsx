import {
  DIGITS,
  DODGE,
  digitsGame,
  digitsPhaseAt,
  type GameId,
  type GameResult,
  playOut,
  REACTION,
  type RoundOutcome,
  reactionGame,
} from '@ranked/games';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Card } from '@/components/Card';
import { PerfCard } from '@/features/perf/PerfCard';
import { colors, space } from '@/theme/tokens';
import type { StageOutcome } from './types';

/** The line under the big score. */
export function scoreCaption(gameId: GameId, score: number): string {
  switch (gameId) {
    case 'reaction':
      return `MEDIA DE ${REACTION.rounds} RONDAS`;
    case 'math':
      return 'ACIERTOS MENOS FALLOS';
    case 'digits':
      return score >= DIGITS.maxDigits ? '¡LOS RECORDASTE TODOS!' : 'TU NÚMERO MÁS LARGO';
    case 'dodge':
      return score >= DODGE.durationMs ? '¡AGUANTASTE TODO!' : 'AGUANTASTE';
  }
}

/** Per-game detail under the score, from the engine's own account of the game. */
export function ResultDetails({
  gameId,
  seed,
  outcome,
  result,
}: {
  gameId: GameId;
  seed: string;
  outcome: StageOutcome;
  result: GameResult;
}) {
  switch (gameId) {
    case 'reaction':
      return <ReactionRounds seed={seed} outcome={outcome} />;
    case 'math':
      return (
        <Card>
          <Row label="Aciertos" value={String(result.breakdown[0] ?? 0)} />
          <Row label="Fallos" value={String(result.breakdown[1] ?? 0)} />
        </Card>
      );
    case 'digits':
      return <DigitsEnding seed={seed} outcome={outcome} />;
    case 'dodge':
      return outcome.stats ? <PerfCard stats={outcome.stats} /> : null;
  }
}

function Row({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <View style={styles.row}>
      <AppText muted>{label}</AppText>
      <AppText variant="mono" color={warn ? colors.warning : colors.text}>
        {value}
      </AppText>
    </View>
  );
}

const OUTCOME_LABEL: Record<RoundOutcome, string> = {
  hit: '',
  early: ' · antes de tiempo',
  miss: ' · sin toque',
};

function ReactionRounds({ seed, outcome }: { seed: string; outcome: StageOutcome }) {
  const state = playOut(reactionGame, seed, outcome.inputs);
  return (
    <Card>
      {state.results.map((ms, i) => {
        const kind = state.outcomes[i] ?? 'miss';
        return (
          <Row
            // biome-ignore lint/suspicious/noArrayIndexKey: one row per round, in order
            key={i}
            label={`Ronda ${i + 1}`}
            value={`${ms} ms${OUTCOME_LABEL[kind]}`}
            warn={kind !== 'hit'}
          />
        );
      })}
    </Card>
  );
}

function DigitsEnding({ seed, outcome }: { seed: string; outcome: StageOutcome }) {
  const state = playOut(digitsGame, seed, outcome.inputs);
  const end = digitsPhaseAt(state, digitsGame.limits.maxDurationMs);
  if (end.kind !== 'finished') return null;
  return (
    <Card>
      {end.failure === 'wrong' && end.number !== null ? (
        <>
          <Row label="Era" value={end.number} />
          <Row label="Escribiste" value={end.answer ?? ''} warn />
        </>
      ) : null}
      {end.failure === 'timeout' && end.number !== null ? (
        <Row label="Se acabó el tiempo con" value={end.number} warn />
      ) : null}
      {end.failure === null ? (
        <AppText align="center">
          Recordaste los {DIGITS.maxDigits - DIGITS.startDigits + 1} números.
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.xs,
  },
});
