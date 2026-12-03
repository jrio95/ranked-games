import {
  DIGITS,
  type DigitsAction,
  type DigitsPhase,
  type DigitsState,
  digitsGame,
  digitsPhaseAt,
  type GameInput,
} from '@ranked/games';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnswerSlots } from '@/components/AnswerSlots';
import { AppText } from '@/components/AppText';
import { Keypad, type KeypadKey, keypadKeyFor } from '@/components/Keypad';
import type { StageProps } from '@/features/play/types';
import { useLatest } from '@/lib/use-latest';
import { colors, maxContentWidth, space } from '@/theme/tokens';

interface LiveGame {
  state: DigitsState;
  /** performance.now() when the game clock started. */
  startedAt: number;
  inputs: GameInput<DigitsAction>[];
  typed: string;
}

/** Largest font that fits `length` digits across the column. */
function numberSize(length: number, width: number): number {
  const column = Math.min(width, maxContentWidth) - 2 * space.md;
  return Math.max(22, Math.min(56, Math.floor(column / (Math.max(length, 1) * 0.62))));
}

/**
 * Memoria numérica. The engine says what to show at each moment; the keypad
 * only works once the number has gone, and the answer goes out when it has
 * as many digits as the number.
 */
export function DigitsStage({ seed, onEnd }: StageProps) {
  const live = useRef<LiveGame | null>(null);
  const phaseKey = useRef('');
  const end = useLatest(onEnd);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [phase, setPhase] = useState<DigitsPhase>({
    kind: 'ready',
    round: 0,
    showAt: DIGITS.firstShowAt,
  });
  const [typed, setTyped] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);

  const sync = useCallback(() => {
    const game = live.current;
    if (!game) return;
    const t = Math.round(performance.now() - game.startedAt);
    const next = digitsPhaseAt(game.state, t);
    if (next.kind === 'finished') {
      live.current = null;
      end.current({ inputs: game.inputs });
      return;
    }
    const key = `${next.kind}:${next.round}`;
    if (key !== phaseKey.current) {
      phaseKey.current = key;
      setPhase(next);
      game.typed = '';
      setTyped('');
    }
    if (next.kind === 'answer') setSecondsLeft(Math.ceil((next.deadline - t) / 1000));
  }, [end]);

  useEffect(() => {
    live.current = {
      state: digitsGame.init(seed),
      startedAt: performance.now(),
      inputs: [],
      typed: '',
    };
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

  const onKey = useCallback(
    (key: KeypadKey) => {
      const game = live.current;
      if (!game) return;
      const t = Math.round(performance.now() - game.startedAt);
      const now = digitsPhaseAt(game.state, t);
      if (now.kind !== 'answer') return;
      if (key === 'delete') {
        game.typed = game.typed.slice(0, -1);
        setTyped(game.typed);
        return;
      }
      const answer = game.typed + key;
      if (answer.length < now.length) {
        game.typed = answer;
        setTyped(answer);
        return;
      }
      const input = { t, a: answer };
      game.state = digitsGame.apply(game.state, input);
      game.inputs.push(input);
      game.typed = '';
      setTyped('');
      sync();
    },
    [sync],
  );

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKeyDown = (event: KeyboardEvent) => {
      const key = keypadKeyFor(event);
      if (key === null || event.repeat) return;
      event.preventDefault();
      onKey(key);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onKey]);

  return (
    <View
      style={[
        styles.stage,
        { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.md },
      ]}
    >
      <View style={styles.column}>
        <View style={styles.middle}>
          <PhaseView phase={phase} typed={typed} secondsLeft={secondsLeft} width={width} />
        </View>
        <Keypad onKey={onKey} disabled={phase.kind !== 'answer'} />
      </View>
    </View>
  );
}

function PhaseView({
  phase,
  typed,
  secondsLeft,
  width,
}: {
  phase: DigitsPhase;
  typed: string;
  secondsLeft: number;
  width: number;
}) {
  switch (phase.kind) {
    case 'ready':
      return (
        <>
          <AppText variant="caption" muted align="center">
            {DIGITS.startDigits + phase.round} CIFRAS
          </AppText>
          <AppText variant="title" align="center">
            Prepárate
          </AppText>
        </>
      );
    case 'show':
      return (
        <>
          <AppText variant="caption" muted align="center">
            MEMORIZA · {phase.number.length} CIFRAS
          </AppText>
          <AppText
            align="center"
            accessibilityRole="header"
            style={[styles.number, { fontSize: numberSize(phase.number.length, width) }]}
          >
            {phase.number}
          </AppText>
        </>
      );
    case 'answer':
      return (
        <>
          <AppText variant="caption" muted align="center">
            ESCRIBE EL NÚMERO · {secondsLeft} s
          </AppText>
          <AnswerSlots length={phase.length} typed={typed} />
        </>
      );
    case 'right':
      return (
        <>
          <AppText variant="caption" color={colors.accent} align="center">
            ¡BIEN!
          </AppText>
          <AppText
            align="center"
            color={colors.accent}
            style={[styles.number, { fontSize: numberSize(phase.number.length, width) }]}
          >
            {phase.number}
          </AppText>
        </>
      );
    case 'finished':
      return null;
  }
}

const styles = StyleSheet.create({
  stage: { flex: 1, backgroundColor: colors.background, paddingHorizontal: space.md },
  column: { flex: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  middle: { flex: 1, justifyContent: 'center', gap: space.lg },
  number: { fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: 2 },
});
