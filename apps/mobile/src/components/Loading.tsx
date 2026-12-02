import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { colors } from '@/theme/tokens';

/** Full-screen spinner on the app background. */
export function Loading() {
  return (
    <View style={styles.body} accessibilityLabel="Cargando" accessibilityRole="progressbar">
      <ActivityIndicator color={colors.accent} size="large" />
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
});
