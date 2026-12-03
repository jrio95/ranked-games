import type { DailyGameDto } from '@ranked/contracts';
import { GAME_IDS, type GameId } from '@ranked/games';
import { router } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { type Account, useAccount } from '@/lib/account';
import { formatCountdown } from '@/lib/format';
import { GAME_COPY } from '@/lib/game-copy';
import { formatInt, formatRank, formatScore } from '@/lib/score';
import { useDaily } from '@/lib/use-daily';
import { useNextDayCountdown } from '@/lib/use-next-day-countdown';
import { colors, space } from '@/theme/tokens';

export default function HomeScreen() {
  const msLeft = useNextDayCountdown();
  const { account, retry } = useAccount();
  const { daily, loading, error, reload } = useDaily();
  const ranked = account.status === 'ready' && daily !== null;

  return (
    <Screen padded={false}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={loading && daily !== null}
            onRefresh={reload}
            tintColor={colors.accent}
          />
        }
      >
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

        <Status
          account={account}
          dailyFailed={account.status === 'ready' && daily === null && error !== null}
          dailyLoading={account.status === 'ready' && daily === null && error === null}
          points={daily?.points ?? null}
          onRetry={account.status === 'error' ? retry : reload}
        />

        {GAME_IDS.map((id) => (
          <GameCard
            key={id}
            gameId={id}
            entry={ranked ? daily.games.find((g) => g.gameId === id) : undefined}
          />
        ))}

        <Button
          label="Prueba de rendimiento"
          variant="secondary"
          accessibilityHint="Mide la fluidez de los juegos en este dispositivo"
          onPress={() => router.push('/bench')}
        />
      </ScrollView>
    </Screen>
  );
}

/** Who is playing and today's points, or why there is no daily challenge right now. */
function Status({
  account,
  dailyFailed,
  dailyLoading,
  points,
  onRetry,
}: {
  account: Account;
  dailyFailed: boolean;
  dailyLoading: boolean;
  points: number | null;
  onRetry: () => void;
}) {
  if (account.status === 'offline') {
    return (
      <Card>
        <AppText variant="heading">Modo práctica</AppText>
        <AppText muted>
          Esta versión de la app no tiene servidor: no hay reto del día ni ranking.
        </AppText>
      </Card>
    );
  }
  if (account.status === 'loading' || dailyLoading) {
    return (
      <View style={styles.connecting}>
        <ActivityIndicator color={colors.accent} />
        <AppText muted>Conectando…</AppText>
      </View>
    );
  }
  if (account.status === 'error' || dailyFailed) {
    return (
      <Card>
        <AppText muted>No hay conexión con el servidor. Puedes practicar mientras tanto.</AppText>
        <Button label="Reintentar" variant="secondary" onPress={onRetry} />
      </Card>
    );
  }
  return (
    <Card>
      <View style={styles.statusRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Tu nombre es ${account.player.handle}. Cambiar nombre`}
          onPress={() => router.push('/profile')}
          style={styles.who}
        >
          <AppText variant="caption" muted>
            JUEGAS COMO
          </AppText>
          <AppText variant="heading" numberOfLines={1}>
            {account.player.handle}
          </AppText>
          <AppText variant="caption" color={colors.accent}>
            Cambiar nombre
          </AppText>
        </Pressable>
        <View style={styles.points} accessible>
          <AppText variant="caption" muted>
            PUNTOS HOY
          </AppText>
          <AppText variant="title">{points === null ? '–' : formatInt(points)}</AppText>
        </View>
      </View>
    </Card>
  );
}

function GameCard({ gameId, entry }: { gameId: GameId; entry: DailyGameDto | undefined }) {
  const copy = GAME_COPY[gameId];
  const open = (pathname: '/play/[gameId]' | '/practice/[gameId]' | '/leaderboard/[gameId]') =>
    router.push({ pathname, params: { gameId } });

  const practice = (primary: boolean) => (
    <View style={styles.grow}>
      <Button
        label="Practicar"
        variant={primary ? 'primary' : 'secondary'}
        accessibilityLabel={`Practicar ${copy.name}`}
        onPress={() => open('/practice/[gameId]')}
      />
    </View>
  );
  const ranking = (
    <View style={styles.grow}>
      <Button
        label="Ranking"
        accessibilityLabel={`Ranking de ${copy.name}`}
        onPress={() => open('/leaderboard/[gameId]')}
      />
    </View>
  );

  return (
    <Card>
      <View style={styles.cardText}>
        <AppText variant="heading">{copy.name}</AppText>
        <AppText muted>{copy.tagline}</AppText>
      </View>

      {entry?.status === 'done' && entry.score !== null ? (
        <View style={styles.done} accessible>
          <View style={styles.doneTop}>
            <AppText variant="title">{formatScore(gameId, entry.score)}</AppText>
            {entry.rank ? (
              <AppText variant="heading" color={colors.accent}>
                {formatRank(entry.rank)}
              </AppText>
            ) : null}
          </View>
          {entry.rank ? (
            <AppText variant="caption" muted>
              Puesto {formatInt(entry.rank.position)} de {formatInt(entry.rank.total)} ·{' '}
              {formatInt(entry.rank.points)} puntos
            </AppText>
          ) : null}
        </View>
      ) : null}

      {entry?.status === 'started' ? (
        <AppText variant="caption" color={colors.warning}>
          Partida sin terminar: el intento de hoy ya cuenta.
        </AppText>
      ) : null}

      <View style={styles.buttons}>
        {entry?.status === 'new' ? (
          <View style={styles.grow}>
            <Button
              label="Jugar"
              accessibilityLabel={`Jugar el reto de ${copy.name}`}
              onPress={() => open('/play/[gameId]')}
            />
          </View>
        ) : null}
        {entry && entry.status !== 'new' ? ranking : null}
        {practice(entry === undefined)}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.md, gap: space.lg },
  header: { gap: space.xs, paddingTop: space.lg },
  connecting: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  who: { flex: 1, gap: 2 },
  points: { alignItems: 'flex-end', gap: 2 },
  cardText: { gap: space.xs },
  done: { gap: space.xs },
  doneTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.md,
  },
  buttons: { flexDirection: 'row', gap: space.sm },
  grow: { flex: 1 },
});
