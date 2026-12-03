const KEY = 'ranked-games.token';

/** The guest token, kept in this browser. Private windows may refuse storage. */
export async function loadToken(): Promise<string | null> {
  try {
    return globalThis.localStorage?.getItem(KEY) ?? null;
  } catch {
    return null;
  }
}

export async function saveToken(token: string): Promise<void> {
  try {
    globalThis.localStorage?.setItem(KEY, token);
  } catch {
    // The account then lasts until the page closes.
  }
}

export async function clearToken(): Promise<void> {
  try {
    globalThis.localStorage?.removeItem(KEY);
  } catch {
    // Nothing stored.
  }
}
