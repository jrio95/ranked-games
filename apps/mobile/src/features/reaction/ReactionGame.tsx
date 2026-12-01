import {
  type GameInput,
  type GameResult,
  REACTION,
  type ReactionAction,
  type ReactionPhase,
  type ReactionState,
  type RoundOutcome,
  reactionGame,
  reactionPhaseAt,
} from '@ranked/games';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureDetector, useManualGesture } from 'react-native-gesture-handler';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { GAME_COPY } from '@/lib/game-copy';
import { colors, radius, space } from '@/theme/tokens';

type Stage =
  | { readonly kind: 'intro' }
  | { readonly kind: 'playing' }
  | {
      readonly kind: 'done';
      readonly result: GameResult;
      readonly outcomes: readonly RoundOutcome[];
    };

interface LiveGame {
  state: ReactionState;
  /** performance.now() when the game clock started. */
  startedAt: number;
  /** Input log, as the server will replay it in ranked mode. */
  inputs: GameInput<ReactionAction>[];
}

function feedback(outcome: RoundOutcome | undefined) {
  if (Platform.OS === 'web' || outcome === undefined) return;
  if (outcome === 'hit') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  else void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
}

/** Keys that count as a tap on a computer. */
const TAP_KEYS = new Set(['Space', 'Enter', 'NumpadEnter']);

/**
 * Reflejos, driven by the shared engine. The screen only draws the phase the
 * engine reports; the engine alone decides results.
 *
 * Input: every new finger counts the moment it lands (Gesture Handler touch
 * down, no press delay), and Space or Enter on a keyboard. Times come from
 * performance.now() on the JS thread. The ranked version moves the signal and
 * the tap to the UI thread (Reanimated) and records the frame each signal was
 * shown, to remove JS-thread latency.
 */
export function ReactionGame() {
  const [stage, setStage] = useState<Stage>({ kind: 'intro' });
  const [phase, setPhase] = useState<ReactionPhase>({ kind: 'wait', round: 0 });
  const live = useRef<LiveGame | null>(null);
  const phaseKey = useRef('');

  const sync = useCallback(() => {
    const game = live.current;
    if (!game) return;
    const t = Math.round(performance.now() - game.startedAt);
    const next = reactionPhaseAt(game.state, t);
    if (next.kind === 'finished') {
      const final = reactionGame.advance(game.state, reactionGame.limits.maxDurationMs);
      live.current = null;
      setStage({ kind: 'done', result: reactionGame.result(final), outcomes: final.outcomes });
      return;
    }
    const key = `${next.kind}:${next.round}`;
    if (key !== phaseKey.current) {
      phaseKey.current = key;
      setPhase(next);
    }
  }, []);

  useEffect(() => {
    if (stage.kind !== 'playing') return;
    let frame = requestAnimationFrame(function loop() {
      sync();
      frame = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(frame);
  }, [stage.kind, sync]);

  const start = () => {
    live.current = {
      state: reactionGame.init(`practice:${Date.now()}:${Math.random()}`),
      startedAt: performance.now(),
      inputs: [],
    };
    phaseKey.current = '';
    setPhase({ kind: 'wait', round: 0 });
    setStage({ kind: 'playing' });
  };

  const press = useCallback(() => {
    const game = live.current;
    if (!game) return;
    const input = { t: Math.round(performance.now() - game.startedAt), a: 'tap' as const };
    const roundBefore = game.state.round;
    game.state = reactionGame.apply(game.state, input);
    game.inputs.push(input);
    if (game.state.round > roundBefore) feedback(game.state.outcomes.at(-1));
    sync();
  }, [sync]);

  const touch = useManualGesture(useMemo(() => ({ runOnJS: true, onTouchesDown: press }), [press]));

  useEffect(() => {
    if (Platform.OS !== 'web' || stage.kind !== 'playing') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || !TAP_KEYS.has(event.code)) return;
      event.preventDefault();
      press();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stage.kind, press]);

  if (stage.kind === 'intro') {
    return (
      <Screen>
        <View style={styles.centered}>
          <View style={styles.introText}>
            <AppText variant="title" align="center" accessibilityRole="header">
              {GAME_COPY.reaction.name}
            </AppText>
            <AppText muted align="center">
              {GAME_COPY.reaction.rules}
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

  if (stage.kind === 'done') {
    return <ReactionResult result={stage.result} outcomes={stage.outcomes} onAgain={start} />;
  }

  const view = describePhase(phase);
  return (
    <GestureDetector gesture={touch}>
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={view.label}
        onAccessibilityTap={press}
        style={[styles.field, { backgroundColor: view.background }]}
      >
        {phase.kind === 'finished' ? null : (
          <AppText variant="caption" color={view.ink} style={styles.round}>
            Ronda {phase.round + 1} de {REACTION.rounds}
          </AppText>
        )}
        <AppText variant="display" color={view.ink} align="center">
          {view.label}
        </AppText>
        {view.hint ? (
          <AppText color={view.ink} align="center" style={styles.hint}>
            {view.hint}
          </AppText>
        ) : null}
      </View>
    </GestureDetector>
  );
}

function describePhase(phase: ReactionPhase): {
  label: string;
  hint?: string;
  background: string;
  ink: string;
} {
  switch (phase.kind) {
    case 'wait':
      return {
        label: 'Espera…',
        hint: 'Toca cuando se ilumine',
        background: colors.signalWait,
        ink: colors.text,
      };
    case 'go':
      return { label: '¡YA!', background: colors.signalGo, ink: colors.accentText };
    case 'result':
      if (phase.lastOutcome === 'early') {
        return {
          label: 'Antes de tiempo',
          hint: '+1 s',
          background: colors.signalEarly,
          ink: colors.text,
        };
      }
      if (phase.lastOutcome === 'miss') {
        return { label: 'Sin toque', hint: '+1 s', background: colors.surface, ink: colors.text };
      }
      return { label: `${phase.lastResult} ms`, background: colors.surface, ink: colors.text };
    case 'finished':
      return { label: '', background: colors.background, ink: colors.text };
  }
}

const OUTCOME_LABEL: Record<RoundOutcome, string> = {
  hit: '',
  early: 'antes de tiempo',
  miss: 'sin toque',
};

/** One row per round, numbered from 1. Rounds never reorder. */
function roundRows(result: GameResult, outcomes: readonly RoundOutcome[]) {
  return result.breakdown.map((ms, i) => ({
    round: i + 1,
    ms,
    outcome: outcomes[i] ?? ('hit' as RoundOutcome),
  }));
}

function ReactionResult({
  result,
  outcomes,
  onAgain,
}: {
  result: GameResult;
  outcomes: readonly RoundOutcome[];
  onAgain: () => void;
}) {
  return (
    <Screen>
      <View style={styles.centered}>
        <View style={styles.introText}>
          <AppText variant="caption" muted align="center">
            MEDIA DE {REACTION.rounds} RONDAS
          </AppText>
          <AppText variant="display" align="center" accessibilityRole="header">
            {result.score} ms
          </AppText>
        </View>
        <Card>
          {roundRows(result, outcomes).map((row) => (
            <View key={row.round} style={styles.roundRow}>
              <AppText muted>Ronda {row.round}</AppText>
              <AppText variant="mono" color={row.outcome === 'hit' ? colors.text : colors.warning}>
                {row.ms} ms{OUTCOME_LABEL[row.outcome] ? ` · ${OUTCOME_LABEL[row.outcome]}` : ''}
              </AppText>
            </View>
          ))}
        </Card>
        <AppText variant="caption" muted align="center">
          Partida de práctica: no cuenta para el ranking.
        </AppText>
        <View style={styles.actions}>
          <Button label="Jugar otra vez" onPress={onAgain} />
          <Button label="Inicio" variant="secondary" onPress={() => router.replace('/')} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, justifyContent: 'center', gap: space.xl },
  introText: { gap: space.sm },
  actions: { gap: space.sm },
  field: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
    gap: space.md,
    userSelect: 'none',
  },
  round: { position: 'absolute', top: space.xxl, letterSpacing: 1 },
  hint: { opacity: 0.8 },
  roundRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: space.xs,
    borderRadius: radius.sm,
  },
});
