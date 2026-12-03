import * as Haptics from 'expo-haptics';
import { useCallback, useMemo, useState } from 'react';
import { type AccessibilityActionEvent, Platform, StyleSheet, View } from 'react-native';
import { GestureDetector, useManualGesture } from 'react-native-gesture-handler';
import { colors, radius, space } from '@/theme/tokens';
import { AppText } from './AppText';

export type KeypadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'delete';

const ROWS: readonly (readonly (KeypadKey | null)[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  [null, '0', 'delete'],
];

const ACTIVATE = [{ name: 'activate', label: 'Pulsar' }] as const;

/** Keys a computer keyboard can press instead: digits, numeric pad and Backspace. */
export function keypadKeyFor(event: KeyboardEvent): KeypadKey | null {
  if (event.key === 'Backspace' || event.key === 'Delete') return 'delete';
  return /^[0-9]$/.test(event.key) ? (event.key as KeypadKey) : null;
}

/**
 * Number pad for speed games. Each key fires the moment a finger lands, and
 * every key tracks its own touches, so two thumbs can type at once.
 */
export function Keypad({
  onKey,
  disabled = false,
}: {
  onKey: (key: KeypadKey) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.pad}>
      {ROWS.map((row) => (
        <View key={row.join()} style={styles.row}>
          {row.map((key, i) =>
            key === null ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: the blank slot never moves
              <View key={`blank-${i}`} style={styles.slot} />
            ) : (
              <Key key={key} value={key} onKey={onKey} disabled={disabled} />
            ),
          )}
        </View>
      ))}
    </View>
  );
}

function Key({
  value,
  onKey,
  disabled,
}: {
  value: KeypadKey;
  onKey: (key: KeypadKey) => void;
  disabled: boolean;
}) {
  const [down, setDown] = useState(false);
  const press = useCallback(() => {
    if (disabled) return;
    if (Platform.OS !== 'web') void Haptics.selectionAsync();
    onKey(value);
  }, [disabled, onKey, value]);
  const gesture = useManualGesture(
    useMemo(
      () => ({
        runOnJS: true,
        onTouchesDown: () => {
          setDown(true);
          press();
        },
        onTouchesUp: () => setDown(false),
        onTouchesCancel: () => setDown(false),
      }),
      [press],
    ),
  );
  const label = value === 'delete' ? 'Borrar' : value;

  return (
    <GestureDetector gesture={gesture}>
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        accessibilityActions={ACTIVATE}
        onAccessibilityAction={(event: AccessibilityActionEvent) => {
          if (event.nativeEvent.actionName === 'activate') press();
        }}
        style={[styles.slot, styles.key, down && !disabled && styles.down, disabled && styles.off]}
      >
        <AppText variant={value === 'delete' ? 'body' : 'title'} align="center">
          {label}
        </AppText>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  pad: { gap: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  slot: { flex: 1, height: 60 },
  key: {
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    userSelect: 'none',
  },
  down: { backgroundColor: colors.border },
  off: { opacity: 0.35 },
});
