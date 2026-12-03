import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, maxContentWidth, space } from '@/theme/tokens';

/**
 * Safe-area page with the app background and a centred column on wide screens.
 * Under a navigation header, the header already keeps clear of the status bar.
 */
export function Screen({
  children,
  padded = true,
  header = false,
}: {
  children: ReactNode;
  padded?: boolean;
  header?: boolean;
}) {
  return (
    <SafeAreaView
      style={styles.safe}
      edges={header ? ['bottom', 'left', 'right'] : ['top', 'bottom', 'left', 'right']}
    >
      <View style={[styles.column, padded && styles.padded]}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  column: { flex: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  padded: { paddingHorizontal: space.md, paddingVertical: space.md },
});
