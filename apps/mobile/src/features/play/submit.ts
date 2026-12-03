import type { RankDto } from '@ranked/contracts';
import { ERROR_CODES } from '@ranked/contracts/rules';
import type { GameId, GameInput } from '@ranked/games';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { ApiError, api, isTransient } from '@/lib/api';

export type Submission =
  /** Practice: the result never leaves the device. */
  | { readonly status: 'local' }
  | { readonly status: 'sending' }
  | { readonly status: 'done'; readonly score: number; readonly rank: RankDto | null }
  | { readonly status: 'failed'; readonly message: string; readonly canRetry: boolean };

const CLIENT = {
  platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
  appVersion: (Constants.expoConfig?.version ?? '0').slice(0, 32),
} as const;

/** Waits before each try. Short: the player is looking at a spinner. */
const RETRY_DELAYS_MS = [0, 1500, 4000];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends a ranked game for the server to replay and rank. Retries when the
 * network drops; a game the server already closed is looked up instead, since
 * an earlier try may have arrived without its answer making it back.
 */
export async function submitRanked(
  token: string,
  gameId: GameId,
  sessionId: string,
  inputs: readonly GameInput[],
): Promise<Submission> {
  let failure: unknown = null;
  for (const wait of RETRY_DELAYS_MS) {
    if (wait > 0) await sleep(wait);
    try {
      const body = await api.submit(token, sessionId, { inputs: [...inputs], client: CLIENT });
      return { status: 'done', score: body.score, rank: body.rank };
    } catch (error) {
      failure = error;
      if (!isTransient(error)) break;
    }
  }

  if (failure instanceof ApiError && failure.code === ERROR_CODES.sessionClosed) {
    try {
      const daily = await api.daily(token);
      const game = daily.games.find((g) => g.gameId === gameId);
      if (game?.status === 'done' && game.score !== null) {
        return { status: 'done', score: game.score, rank: game.rank };
      }
    } catch {
      // Fall through to the message below.
    }
    return { status: 'failed', message: 'Esta partida ya estaba cerrada.', canRetry: false };
  }
  if (failure instanceof ApiError && failure.code === ERROR_CODES.rejected) {
    return {
      status: 'failed',
      message: 'No pudimos verificar la partida, así que no cuenta para el ranking.',
      canRetry: false,
    };
  }
  return {
    status: 'failed',
    message: isTransient(failure)
      ? 'No se pudo enviar el resultado. Comprueba la conexión y vuelve a intentarlo.'
      : 'No se pudo guardar el resultado.',
    canRetry: isTransient(failure),
  };
}
