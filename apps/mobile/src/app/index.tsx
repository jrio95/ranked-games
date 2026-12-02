import { GAME_IDS } from '@ranked/games';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { formatCountdown } from '@/lib/format';
import { GAME_COPY } from '@/lib/game-copy';
import { useNextDayCountdown } from '@/lib/use-next-day-countdown';
import { colors, space } from '@/theme/tokens';

export default function HomeScreen() {
  const msLeft = useNextDayCountdown();

  return (
    <Screen padded={false}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <AppText variant="caption" color={colors.accent}>
            RANKED GAMES
          </AppText>
          <AppText variant="title" accessibilityRole="header">
            Retos de hoy
          </AppText>
          <AppText muted>
            Nuevos retos en{' '}
            <AppText variant="mono">
              {msLeft === null ? '--h --m --s' : formatCountdown(msLeft)}
            </AppText>
          </AppText>
        </View>

        {GAME_IDS.map((id) => (
          <Card key={id}>
            <View style={styles.cardText}>
              <AppText variant="heading">{GAME_COPY[id].name}</AppText>
              <AppText muted>{GAME_COPY[id].tagline}</AppText>
            </View>
            <Button
              label="Jugar"
              accessibilityLabel={`Jugar a ${GAME_COPY[id].name}`}
              onPress={() => router.push({ pathname: '/play/[gameId]', params: { gameId: id } })}
            />
          </Card>
        ))}

        <Button
          label="Prueba de rendimiento"
          variant="secondary"
          accessibilityHint="Mide la fluidez de los juegos en este dispositivo"
          onPress={() => router.push('/bench')}
        />

        <AppText variant="caption" muted align="center">
          Modo práctica. El ranking diario llega con las cuentas.
        </AppText>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.md, gap: space.lg },
  header: { gap: space.xs, paddingTop: space.lg },
  cardText: { gap: space.xs },
});
