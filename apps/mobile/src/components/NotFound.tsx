import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { space } from '@/theme/tokens';

/**
 * Shared by the not-found route and unknown games. On the web both are served
 * from the same pre-rendered 404 page, so they must render the same tree.
 */
export function NotFound() {
  return (
    <Screen>
      <View style={styles.body}>
        <AppText variant="title" align="center" accessibilityRole="header">
          Página no encontrada
        </AppText>
        <Button label="Ir al inicio" onPress={() => router.replace('/')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center', gap: space.lg },
});
