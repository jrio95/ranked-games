import { StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@/theme/tokens';
import { AppText } from './AppText';

export type SlotTone = 'right' | 'wrong' | null;

/**
 * One box per digit of the expected answer, filled as the player types. The
 * answer goes out by itself when the last box fills, so the boxes say when.
 */
export function AnswerSlots({
  length,
  typed,
  tone = null,
}: {
  length: number;
  typed: string;
  tone?: SlotTone;
}) {
  const border =
    tone === 'right' ? colors.accent : tone === 'wrong' ? colors.danger : colors.border;
  const small = length > 8;
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${typed.length} de ${length} cifras escritas`}
    >
      {Array.from({ length }, (_, i) => {
        const digit = typed[i];
        return (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: slots are positions, never reordered
            key={i}
            style={[
              styles.slot,
              small && styles.small,
              { borderColor: digit === undefined && i === typed.length ? colors.accent : border },
            ]}
          >
            <AppText variant={small ? 'heading' : 'title'} align="center">
              {digit ?? ''}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: space.xs },
  slot: {
    flex: 1,
    maxWidth: 48,
    height: 56,
    borderRadius: radius.sm,
    borderWidth: 2,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  small: { height: 44 },
});
