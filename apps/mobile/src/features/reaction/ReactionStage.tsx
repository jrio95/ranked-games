import {
  type GameInput,
  REACTION,
  type ReactionAction,
  type ReactionPhase,
  type ReactionState,
  type RoundOutcome,
  reactionGame,
  reactionPhaseAt,
} from '@ranked/games';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureDetector, useManualGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import type { StageProps } from '@/features/play/types';
import { useLatest } from '@/lib/use-latest';
import { colors, space } from '@/theme/tokens';

interface LiveGame {
  state: ReactionState;
  /** performance.now() when the game clock started. */
  startedAt: number;
  /** Input log, as the server replays it. */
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
 * performance.now() on the JS thread.
 */
export function ReactionStage({ seed, onEnd }: StageProps) {
  const [phase, setPhase] = useState<ReactionPhase>({ kind: 'wait', round: 0 });
  const live = useRef<LiveGame | null>(null);
  const phaseKey = useRef('');
  const end = useLatest(onEnd);
  const insets = useSafeAreaInsets();

  const sync = useCallback(() => {
    const game = live.current;
    if (!game) return;
    const t = Math.round(performance.now() - game.startedAt);
    const next = reactionPhaseAt(game.state, t);
    if (next.kind === 'finished') {
      live.current = null;
      end.current({ inputs: game.inputs });
      return;
    }
    const key = `${next.kind}:${next.round}`;
    if (key !== phaseKey.current) {
      phaseKey.current = key;
      setPhase(next);
    }
  }, [end]);

  useEffect(() => {
    live.current = { state: reactionGame.init(seed), startedAt: performance.now(), inputs: [] };
    phaseKey.current = '';
    let frame = requestAnimationFrame(function loop() {
      sync();
      if (live.current) frame = requestAnimationFrame(loop);
    });
    return () => {
      cancelAnimationFrame(frame);
      live.current = null;
    };
  }, [seed, sync]);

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
    if (Platform.OS !== 'web') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || !TAP_KEYS.has(event.code)) return;
      event.preventDefault();
      press();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [press]);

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
          <AppText
            variant="caption"
            color={view.ink}
            style={[styles.round, { top: insets.top + space.lg }]}
          >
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

const styles = StyleSheet.create({
  field: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
    gap: space.md,
    userSelect: 'none',
  },
  round: { position: 'absolute', letterSpacing: 1 },
  hint: { opacity: 0.8 },
});
