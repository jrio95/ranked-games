import type { PlayerDto } from '@ranked/contracts';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AppState } from 'react-native';
import { ApiError, api } from './api';
import { API_URL } from './config';
import { clearToken, loadToken, saveToken } from './token-store';

export type Account =
  /** This build has no server: practice only. */
  | { readonly status: 'offline' }
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly token: string; readonly player: PlayerDto }
  | { readonly status: 'error'; readonly error: unknown };

interface AccountContextValue {
  readonly account: Account;
  /** Tries to sign in again after an error. */
  readonly retry: () => void;
  /** Updates the player after a change on the server, such as a new name. */
  readonly setPlayer: (player: PlayerDto) => void;
}

interface Session {
  readonly token: string;
  readonly player: PlayerDto;
}

/** Signs in with the stored token, or creates a guest account the first time. */
async function signIn(): Promise<Session> {
  const stored = await loadToken();
  if (stored) {
    try {
      return { token: stored, player: await api.me(stored) };
    } catch (error) {
      // The server no longer knows this token: start a new guest account.
      if (!(error instanceof ApiError && error.status === 401)) throw error;
      await clearToken();
    }
  }
  const { token, player } = await api.createGuest();
  await saveToken(token);
  return { token, player };
}

let inFlight: Promise<Session> | null = null;

/** One sign-in at a time, so two callers never create two guest accounts. */
function signInOnce(): Promise<Session> {
  inFlight ??= signIn().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

const AccountContext = createContext<AccountContextValue | null>(null);

/**
 * The player's guest account. The first launch creates one with no sign-up;
 * its token stays on the device and identifies the player from then on.
 */
export function AccountProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account>(
    API_URL === null ? { status: 'offline' } : { status: 'loading' },
  );

  const connect = useCallback(() => {
    if (API_URL === null) return;
    setAccount({ status: 'loading' });
    signInOnce().then(
      (session) => setAccount({ status: 'ready', ...session }),
      (error: unknown) => setAccount({ status: 'error', error }),
    );
  }, []);

  useEffect(connect, [connect]);

  // Back from the background after a failed start, for example with no signal: try again.
  useEffect(() => {
    if (account.status !== 'error') return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') connect();
    });
    return () => subscription.remove();
  }, [account.status, connect]);

  const setPlayer = useCallback((player: PlayerDto) => {
    setAccount((current) => (current.status === 'ready' ? { ...current, player } : current));
  }, []);

  const value = useMemo(
    () => ({ account, retry: connect, setPlayer }),
    [account, connect, setPlayer],
  );
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): AccountContextValue {
  const value = useContext(AccountContext);
  if (value === null) throw new Error('useAccount needs an AccountProvider');
  return value;
}

/** The signed-in player's token, or null when there is none yet. */
export function useToken(): string | null {
  const { account } = useAccount();
  return account.status === 'ready' ? account.token : null;
}
