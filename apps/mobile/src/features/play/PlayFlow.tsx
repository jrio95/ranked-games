import { ERROR_CODES } from '@ranked/contracts/rules';
import { GAMES, type GameId, type GameResult, replay } from '@ranked/games';
import { router, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Loading } from '@/components/Loading';
import { Screen } from '@/components/Screen';
import { type Account, useAccount } from '@/lib/account';
import { ApiError, api } from '@/lib/api';
import { GAME_COPY } from '@/lib/game-copy';
import { goBack, goHome } from '@/lib/navigation';
import { formatInt, formatRank, formatScore } from '@/lib/score';
import { useLatest } from '@/lib/use-latest';
import { colors, space } from '@/theme/tokens';
import { ResultDetails, scoreCaption } from './ResultDetails';
import { preloadStage, STAGES } from './stages';
import { type Submission, submitRanked } from './submit';
import type { StageOutcome } from './types';

export type PlayMode = 'ranked' | 'practice';

interface Attempt {
  readonly seed: string;
  /** The server's session for a ranked attempt, null in practice. */
  readonly sessionId: string | null;
}

type Stage =
  | { readonly kind: 'intro'; readonly error?: string }
  | { readonly kind: 'starting' }
  /** The ranked attempt for today is already used. */
  | { readonly kind: 'played' }
  | { readonly kind: 'countdown'; readonly attempt: Attempt }
  | { readonly kind: 'playing'; readonly attempt: Attempt }
  | {
      readonly kind: 'result';
      readonly attempt: Attempt;
      readonly outcome: StageOutcome;
      /** The engine's result on this device, the same the server computes. */
      readonly result: GameResult | null;
      readonly submission: Submission;
    };

function practiceSeed(): string {
  return `practice:${Date.now()}:${Math.random()}`;
}

/**
 * One game from rules to result. A ranked game asks the server for today's
 * seed, plays it once and sends the inputs back to be replayed and ranked.
 * Practice plays a random seed and scores it on the device.
 */
export function PlayFlow({ gameId, mode }: { gameId: GameId; mode: PlayMode }) {
  const { account, retry } = useAccount();
  const [stage, setStage] = useState<Stage>({ kind: 'intro' });
  const token = account.status === 'ready' ? account.token : null;

  // A game in progress stays open: no back gesture or back button until it ends.
  usePreventRemove(stage.kind === 'countdown' || stage.kind === 'playing', () => {});

  useEffect(() => preloadStage(gameId), [gameId]);

  const begin = async () => {
    if (mode === 'practice') {
      setStage({ kind: 'countdown', attempt: { seed: practiceSeed(), sessionId: null } });
      return;
    }
    if (token === null) return;
    setStage({ kind: 'starting' });
    try {
      const session = await api.startRanked(token, gameId);
      setStage({
        kind: 'countdown',
        attempt: { seed: session.seed, sessionId: session.sessionId },
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === ERROR_CODES.alreadyPlayed) {
        setStage({ kind: 'played' });
      } else {
        setStage({
          kind: 'intro',
          error: 'No se pudo empezar. Comprueba la conexión y vuelve a intentarlo.',
        });
      }
    }
  };

  const send = useCallback(
    async (attempt: Attempt, outcome: StageOutcome) => {
      if (token === null || attempt.sessionId === null) return;
      setStage((s) =>
        s.kind === 'result' && s.attempt === attempt
          ? { ...s, submission: { status: 'sending' } }
          : s,
      );
      const submission = await submitRanked(token, gameId, attempt.sessionId, outcome.inputs);
      setStage((s) => (s.kind === 'result' && s.attempt === attempt ? { ...s, submission } : s));
    },
    [token, gameId],
  );

  const finish = (attempt: Attempt, outcome: StageOutcome) => {
    const replayed = replay(GAMES[gameId], attempt.seed, outcome.inputs);
    setStage({
      kind: 'result',
      attempt,
      outcome,
      result: replayed.ok ? replayed.result : null,
      submission: attempt.sessionId === null ? { status: 'local' } : { status: 'sending' },
    });
    if (attempt.sessionId !== null) void send(attempt, outcome);
  };

  switch (stage.kind) {
    case 'intro':
      return (
        <Intro
          gameId={gameId}
          mode={mode}
          account={account}
          error={stage.error}
          onStart={() => void begin()}
          onReconnect={retry}
        />
      );
    case 'starting':
      return <Loading />;
    case 'played':
      return <AlreadyPlayed gameId={gameId} />;
    case 'countdown':
      return (
        <Countdown
          gameId={gameId}
          onDone={() => setStage({ kind: 'playing', attempt: stage.attempt })}
        />
      );
    case 'playing': {
      const GameStage = STAGES[gameId];
      return (
        <GameStage seed={stage.attempt.seed} onEnd={(outcome) => finish(stage.attempt, outcome)} />
      );
    }
    case 'result':
      return (
        <Result
          gameId={gameId}
          mode={mode}
          stage={stage}
          onRetry={() => void send(stage.attempt, stage.outcome)}
          onAgain={() => void begin()}
        />
      );
  }
}

function Intro({
  gameId,
  mode,
  account,
  error,
  onStart,
  onReconnect,
}: {
  gameId: GameId;
  mode: PlayMode;
  account: Account;
  error?: string;
  onStart: () => void;
  onReconnect: () => void;
}) {
  const copy = GAME_COPY[gameId];
  const ranked = mode === 'ranked';
  const practice = () => router.replace({ pathname: '/practice/[gameId]', params: { gameId } });

  let note: string;
  let action = <Button label="Empezar" onPress={onStart} />;
  if (!ranked) {
    note = 'Las partidas de práctica no cuentan para el ranking. Juega todas las que quieras.';
  } else if (account.status === 'ready') {
    note = 'Tienes un solo intento hoy. Si sales a mitad de partida, cuenta como jugada.';
  } else if (account.status === 'loading') {
    note = 'Conectando con el servidor…';
    action = <Button label="Empezar" onPress={onStart} disabled />;
  } else if (account.status === 'offline') {
    note =
      'Esta versión de la app no tiene servidor, así que no hay reto del día. Puedes practicar.';
    action = <Button label="Practicar" onPress={practice} />;
  } else {
    note = 'No hay conexión con el servidor. Vuelve a intentarlo o practica mientras tanto.';
    action = (
      <>
        <Button label="Reintentar" onPress={onReconnect} />
        <Button label="Practicar" variant="secondary" onPress={practice} />
      </>
    );
  }

  return (
    <Screen>
      <View style={styles.centered}>
        <View style={styles.text}>
          <AppText
            variant="caption"
            color={ranked ? colors.accent : colors.textMuted}
            align="center"
          >
            {ranked ? 'RETO DEL DÍA' : 'PRÁCTICA'}
          </AppText>
          <AppText variant="title" align="center" accessibilityRole="header">
            {copy.name}
          </AppText>
          <AppText muted align="center">
            {copy.rules}
          </AppText>
        </View>
        <Card>
          <AppText variant="caption" muted>
            {note}
          </AppText>
        </Card>
        {error ? (
          <AppText color={colors.warning} align="center" accessibilityLiveRegion="polite">
            {error}
          </AppText>
        ) : null}
        <View style={styles.actions}>
          {action}
          <Button label="Volver" variant="secondary" onPress={goBack} />
        </View>
      </View>
    </Screen>
  );
}

function AlreadyPlayed({ gameId }: { gameId: GameId }) {
  return (
    <Screen>
      <View style={styles.centered}>
        <View style={styles.text}>
          <AppText variant="title" align="center" accessibilityRole="header">
            Ya has jugado hoy
          </AppText>
          <AppText muted align="center">
            El reto de {GAME_COPY[gameId].name} tiene un intento al día. Vuelve mañana o practica.
          </AppText>
        </View>
        <View style={styles.actions}>
          <Button
            label="Ver ranking"
            onPress={() =>
              router.replace({ pathname: '/leaderboard/[gameId]', params: { gameId } })
            }
          />
          <Button
            label="Practicar"
            variant="secondary"
            onPress={() => router.replace({ pathname: '/practice/[gameId]', params: { gameId } })}
          />
          <Button label="Inicio" variant="secondary" onPress={goHome} />
        </View>
      </View>
    </Screen>
  );
}

const COUNTDOWN_FROM = 3;
const COUNTDOWN_STEP_MS = 800;

/** 3, 2, 1: time to settle the thumb before the clock starts. */
function Countdown({ gameId, onDone }: { gameId: GameId; onDone: () => void }) {
  const [left, setLeft] = useState(COUNTDOWN_FROM);
  const done = useLatest(onDone);

  useEffect(() => {
    if (left === 0) {
      done.current();
      return;
    }
    const timer = setTimeout(() => setLeft(left - 1), COUNTDOWN_STEP_MS);
    return () => clearTimeout(timer);
  }, [left, done]);

  return (
    <Screen>
      <View style={styles.centered}>
        <AppText variant="caption" muted align="center">
          {GAME_COPY[gameId].name.toUpperCase()}
        </AppText>
        <AppText
          variant="display"
          align="center"
          accessibilityLiveRegion="assertive"
          style={styles.countdown}
        >
          {left > 0 ? left : ''}
        </AppText>
      </View>
    </Screen>
  );
}

function Result({
  gameId,
  mode,
  stage,
  onRetry,
  onAgain,
}: {
  gameId: GameId;
  mode: PlayMode;
  stage: Extract<Stage, { kind: 'result' }>;
  onRetry: () => void;
  onAgain: () => void;
}) {
  const { submission, result } = stage;
  // The server has the last word on a ranked score.
  const score = submission.status === 'done' ? submission.score : (result?.score ?? null);
  const ranked = mode === 'ranked';

  return (
    <Screen padded={false}>
      <ScrollView contentContainerStyle={styles.result}>
        <View style={styles.text}>
          <AppText
            variant="caption"
            color={ranked ? colors.accent : colors.textMuted}
            align="center"
          >
            {ranked ? 'RETO DEL DÍA' : 'PRÁCTICA'} · {GAME_COPY[gameId].name.toUpperCase()}
          </AppText>
          <AppText
            variant="display"
            align="center"
            accessibilityRole="header"
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {score === null ? '—' : formatScore(gameId, score)}
          </AppText>
          {score === null ? null : (
            <AppText variant="caption" muted align="center">
              {scoreCaption(gameId, score)}
            </AppText>
          )}
        </View>

        {ranked ? <RankCard submission={submission} onRetry={onRetry} /> : null}

        {result ? (
          <ResultDetails
            gameId={gameId}
            seed={stage.attempt.seed}
            outcome={stage.outcome}
            result={result}
          />
        ) : null}

        {ranked ? null : (
          <AppText variant="caption" muted align="center">
            Partida de práctica: no cuenta para el ranking.
          </AppText>
        )}

        <View style={styles.actions}>
          {ranked ? (
            <Button
              label="Ver ranking"
              disabled={submission.status === 'sending'}
              onPress={() =>
                router.replace({ pathname: '/leaderboard/[gameId]', params: { gameId } })
              }
            />
          ) : (
            <Button label="Jugar otra vez" onPress={onAgain} />
          )}
          <Button label="Inicio" variant="secondary" onPress={goHome} />
        </View>
      </ScrollView>
    </Screen>
  );
}

function RankCard({ submission, onRetry }: { submission: Submission; onRetry: () => void }) {
  switch (submission.status) {
    case 'local':
      return null;
    case 'sending':
      return (
        <Card>
          <View style={styles.sending}>
            <ActivityIndicator color={colors.accent} />
            <AppText muted>Enviando resultado…</AppText>
          </View>
        </Card>
      );
    case 'failed':
      return (
        <Card>
          <AppText color={colors.warning} accessibilityLiveRegion="polite">
            {submission.message}
          </AppText>
          {submission.canRetry ? <Button label="Reintentar" onPress={onRetry} /> : null}
        </Card>
      );
    case 'done': {
      const { rank } = submission;
      if (rank === null) {
        return (
          <Card>
            <AppText muted>Resultado guardado.</AppText>
          </Card>
        );
      }
      return (
        <Card>
          <View style={styles.rankTop} accessible>
            <AppText variant="title" color={colors.accent}>
              {rank.position === 1 ? '¡1.º de hoy!' : formatRank(rank)}
            </AppText>
            <AppText variant="mono">+{formatInt(rank.points)} puntos</AppText>
          </View>
          <AppText muted>
            Puesto {formatInt(rank.position)} de {formatInt(rank.total)} hoy
          </AppText>
        </Card>
      );
    }
  }
}

const styles = StyleSheet.create({
  centered: { flex: 1, justifyContent: 'center', gap: space.lg },
  text: { gap: space.sm },
  actions: { gap: space.sm },
  countdown: { fontSize: 120, lineHeight: 132 },
  result: { padding: space.md, paddingVertical: space.xl, gap: space.lg },
  sending: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  rankTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.md,
  },
});
