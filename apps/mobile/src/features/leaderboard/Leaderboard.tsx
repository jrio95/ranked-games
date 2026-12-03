import type { LeaderboardEntryDto, LeaderboardResponseDto } from '@ranked/contracts';
import type { GameId } from '@ranked/games';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { useAccount } from '@/lib/account';
import { api } from '@/lib/api';
import { GAME_COPY } from '@/lib/game-copy';
import { formatInt, formatScore } from '@/lib/score';
import { colors, radius, space } from '@/theme/tokens';

/** Today's global top 50 for one game, with the player's own row even when lower. */
export function Leaderboard({ gameId }: { gameId: GameId }) {
  const { account } = useAccount();
  const token = account.status === 'ready' ? account.token : null;
  const [board, setBoard] = useState<LeaderboardResponseDto | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const latest = useRef(0);

  const load = useCallback(() => {
    // Wait for the account, so the answer includes the player's own row.
    if (token === null) return;
    const call = ++latest.current;
    setLoading(true);
    api.leaderboard(token, gameId).then(
      (body) => {
        if (call !== latest.current) return;
        setBoard(body);
        setFailed(false);
        setLoading(false);
      },
      () => {
        if (call !== latest.current) return;
        setFailed(true);
        setLoading(false);
      },
    );
  }, [token, gameId]);

  useFocusEffect(load);

  const me = board?.me ?? null;
  const meListed = me !== null && board?.entries.some((e) => e.playerId === me.playerId);

  return (
    <Screen header padded={false}>
      <FlatList
        data={board?.entries ?? []}
        keyExtractor={(entry) => entry.playerId}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={loading && board !== null}
            onRefresh={load}
            tintColor={colors.accent}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <AppText variant="title" accessibilityRole="header">
              {GAME_COPY[gameId].name}
            </AppText>
            {board ? (
              <AppText muted>
                {board.total === 1 ? '1 jugador hoy' : `${formatInt(board.total)} jugadores hoy`}
              </AppText>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <Row gameId={gameId} entry={item} mine={item.playerId === me?.playerId} />
        )}
        ListEmptyComponent={
          <Empty
            offline={account.status === 'offline'}
            loading={board === null && (loading || account.status === 'loading')}
            failed={failed && board === null}
            onRetry={load}
          />
        }
        ListFooterComponent={
          me !== null && !meListed ? (
            <View style={styles.footer}>
              <AppText variant="caption" muted align="center">
                ···
              </AppText>
              <Row gameId={gameId} entry={me} mine />
            </View>
          ) : undefined
        }
      />
    </Screen>
  );
}

function Row({
  gameId,
  entry,
  mine,
}: {
  gameId: GameId;
  entry: LeaderboardEntryDto;
  mine: boolean;
}) {
  return (
    <View
      style={[styles.row, mine && styles.mine]}
      accessible
      accessibilityLabel={`Puesto ${entry.position}, ${mine ? 'tú' : entry.handle}, ${formatScore(gameId, entry.score)}`}
    >
      <AppText variant="mono" muted={!mine} style={styles.position}>
        {formatInt(entry.position)}
      </AppText>
      <AppText style={styles.handle} numberOfLines={1}>
        {entry.handle}
        {mine ? ' (tú)' : ''}
      </AppText>
      <AppText variant="mono">{formatScore(gameId, entry.score)}</AppText>
    </View>
  );
}

function Empty({
  offline,
  loading,
  failed,
  onRetry,
}: {
  offline: boolean;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
}) {
  if (loading) return <ActivityIndicator color={colors.accent} style={styles.spinner} />;
  if (offline) {
    return (
      <Card>
        <AppText muted>Esta versión de la app no tiene servidor, así que no hay ranking.</AppText>
      </Card>
    );
  }
  if (failed) {
    return (
      <Card>
        <AppText muted>No se pudo cargar el ranking.</AppText>
        <Button label="Reintentar" onPress={onRetry} />
      </Card>
    );
  }
  return (
    <Card>
      <AppText muted>Todavía no ha jugado nadie hoy. ¡Puedes ser el primero!</AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { padding: space.md, gap: space.xs },
  header: { gap: space.xs, paddingBottom: space.md },
  footer: { gap: space.xs, paddingTop: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  mine: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.accent },
  position: { minWidth: 36 },
  handle: { flex: 1 },
  spinner: { paddingVertical: space.xl },
});
