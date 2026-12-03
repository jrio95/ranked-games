import type {
  CreatePlayerResponseDto,
  DailyResponseDto,
  GameIdDto,
  LeaderboardResponseDto,
  PlayerDto,
  StartSessionResponseDto,
  SubmitSessionBodyDto,
  SubmitSessionResponseDto,
} from '@ranked/contracts';
import { API_URL } from './config';

const TIMEOUT_MS = 10_000;

/** The server answered with an error. `code` is one of ERROR_CODES, or `http_<status>`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** No answer: no connection, a timeout, or no server in this build. */
export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

/** True when the same request may work later: no answer, or a failure on the server. */
export function isTransient(error: unknown): boolean {
  return error instanceof NetworkError || (error instanceof ApiError && error.status >= 500);
}

interface RequestOptions {
  readonly method?: 'GET' | 'POST' | 'PATCH';
  readonly token?: string | null;
  readonly body?: unknown;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** The API's error body: `{ error: { code, message } }`. */
function errorOf(json: unknown): { code: string; message: string } | null {
  if (typeof json !== 'object' || json === null || !('error' in json)) return null;
  const { error } = json;
  if (typeof error !== 'object' || error === null) return null;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return typeof code === 'string' && typeof message === 'string' ? { code, message } : null;
}

/**
 * One API call. Answers are typed by the shared contracts but not re-checked
 * here: the server validates with them, and leaving Zod out of the app keeps
 * hundreds of kilobytes out of every page of the web build.
 */
async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (API_URL === null) throw new NetworkError('This build has no server');
  const headers: Record<string, string> = { accept: 'application/json' };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['content-type'] = 'application/json';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let status: number;
  let text: string;
  try {
    const response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
    status = response.status;
    text = await response.text();
  } catch (error) {
    throw new NetworkError(error instanceof Error ? error.message : String(error));
  } finally {
    clearTimeout(timer);
  }

  const json = parseJson(text);
  if (status < 200 || status > 299) {
    const error = errorOf(json);
    throw new ApiError(status, error?.code ?? `http_${status}`, error?.message ?? `HTTP ${status}`);
  }
  if (typeof json !== 'object' || json === null) {
    throw new ApiError(status, 'bad_response', 'The server sent no JSON object');
  }
  return json as T;
}

export const api = {
  createGuest: () => request<CreatePlayerResponseDto>('/v1/players', { method: 'POST' }),
  me: (token: string) => request<PlayerDto>('/v1/me', { token }),
  rename: (token: string, handle: string) =>
    request<PlayerDto>('/v1/me', { method: 'PATCH', token, body: { handle } }),
  daily: (token: string) => request<DailyResponseDto>('/v1/daily', { token }),
  startRanked: (token: string, gameId: GameIdDto) =>
    request<StartSessionResponseDto>('/v1/sessions', {
      method: 'POST',
      token,
      body: { gameId, mode: 'ranked' },
    }),
  submit: (token: string, sessionId: string, body: SubmitSessionBodyDto) =>
    request<SubmitSessionResponseDto>(`/v1/sessions/${encodeURIComponent(sessionId)}/submit`, {
      method: 'POST',
      token,
      body,
    }),
  leaderboard: (token: string | null, gameId: GameIdDto) =>
    request<LeaderboardResponseDto>(`/v1/leaderboards/${gameId}?limit=50`, { token }),
};
