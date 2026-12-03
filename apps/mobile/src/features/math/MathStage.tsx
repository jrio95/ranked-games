import {
  type GameInput,
  MATH,
  type MathAction,
  type MathState,
  mathGame,
  mathText,
} from '@ranked/games';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnswerSlots, type SlotTone } from '@/components/AnswerSlots';
import { AppText } from '@/components/AppText';
import { Keypad, type KeypadKey, keypadKeyFor } from '@/components/Keypad';
import type { StageProps } from '@/features/play/types';
import { useLatest } from '@/lib/use-latest';
import { colors, maxContentWidth, space } from '@/theme/tokens';

interface LiveGame {
  state: MathState;
  /** performance.now() when the game clock started. */
  startedAt: number;
  inputs: GameInput<MathAction>[];
  typed: string;
}

interface Board {
  readonly state: MathState;
  readonly typed: string;
  /** Colour of the boxes right after an answer. `id` tells two answers in a row apart. */
  readonly flash: { readonly tone: SlotTone; readonly id: number } | null;
}

const FLASH_MS = 250;

/**
 * Cálculo rápido. Each answer goes out as soon as it has as many digits as
 * the right answer, so there is no button to press: speed is the game.
 */
export function MathStage({ seed, onEnd }: StageProps) {
  const live = useRef<LiveGame | null>(null);
  const end = useLatest(onEnd);
  const insets = useSafeAreaInsets();
  const [board, setBoard] = useState<Board>(() => ({
    state: mathGame.init(seed),
    typed: '',
    flash: null,
  }));
  const [secondsLeft, setSecondsLeft] = useState(MATH.durationMs / 1000);

  const finish = useCallback(() => {
    const game = live.current;
    if (!game) return;
    live.current = null;
    end.current({ inputs: game.inputs });
  }, [end]);

  useEffect(() => {
    const game: LiveGame = {
      state: mathGame.init(seed),
      startedAt: performance.now(),
      inputs: [],
      typed: '',
    };
    live.current = game;
    setBoard({ state: game.state, typed: '', flash: null });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const left = MATH.durationMs - (performance.now() - game.startedAt);
      if (left <= 0) {
        finish();
        return;
      }
      setSecondsLeft(Math.ceil(left / 1000));
      timer = setTimeout(tick, Math.min(100, left));
    };
    tick();
    return () => {
      clearTimeout(timer);
      live.current = null;
    };
  }, [seed, finish]);

  const onKey = useCallback(
    (key: KeypadKey) => {
      const game = live.current;
      if (!game) return;
      const t = Math.round(performance.now() - game.startedAt);
      if (t >= MATH.durationMs) {
        finish();
        return;
      }
      if (key === 'delete') {
        game.typed = game.typed.slice(0, -1);
        setBoard((b) => ({ ...b, typed: game.typed }));
        return;
      }
      const problem = game.state.problems[game.state.index];
      if (!problem) return;
      const typed = game.typed + key;
      if (typed.length < String(problem.answer).length) {
        game.typed = typed;
        setBoard((b) => ({ ...b, typed }));
        return;
      }
      const input = { t, a: Number(typed) };
      const before = game.state.right;
      game.state = mathGame.apply(game.state, input);
      game.inputs.push(input);
      game.typed = '';
      const right = game.state.right > before;
      if (!right && Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
      setBoard((b) => ({
        state: game.state,
        typed: '',
        flash: { tone: right ? 'right' : 'wrong', id: (b.flash?.id ?? 0) + 1 },
      }));
    },
    [finish],
  );

  const flashId = board.flash?.id;
  useEffect(() => {
    if (flashId === undefined) return;
    const timer = setTimeout(
      () => setBoard((b) => (b.flash?.id === flashId ? { ...b, flash: null } : b)),
      FLASH_MS,
    );
    return () => clearTimeout(timer);
  }, [flashId]);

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

  const problem = board.state.problems[board.state.index];
  return (
    <View
      style={[
        styles.stage,
        { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.md },
      ]}
    >
      <View style={styles.column}>
        <View style={styles.top}>
          <AppText
            variant="title"
            style={styles.clock}
            accessibilityLabel={`Quedan ${secondsLeft} segundos`}
          >
            {secondsLeft} s
          </AppText>
          <View style={styles.counts}>
            <AppText variant="mono" color={colors.accent}>
              {board.state.right} bien
            </AppText>
            <AppText variant="mono" color={colors.danger}>
              {board.state.wrong} mal
            </AppText>
          </View>
        </View>
        <View style={styles.middle}>
          <AppText variant="display" align="center" accessibilityRole="header">
            {problem ? mathText(problem) : ''}
          </AppText>
          <AnswerSlots
            length={problem ? String(problem.answer).length : 0}
            typed={board.typed}
            tone={board.flash?.tone ?? null}
          />
        </View>
        <Keypad onKey={onKey} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, backgroundColor: colors.background, paddingHorizontal: space.md },
  column: { flex: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  clock: { fontVariant: ['tabular-nums'] },
  counts: { alignItems: 'flex-end' },
  middle: { flex: 1, justifyContent: 'center', gap: space.xl },
});
