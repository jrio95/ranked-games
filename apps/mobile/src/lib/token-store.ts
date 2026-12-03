import * as SecureStore from 'expo-secure-store';

const KEY = 'ranked-games.token';

/** The guest token, kept in the Android Keystore or the iOS Keychain. */
export async function loadToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(KEY);
  } catch {
    // Unreadable, for example after a backup was restored on a new phone: start over.
    await clearToken();
    return null;
  }
}

export function saveToken(token: string): Promise<void> {
  return SecureStore.setItemAsync(KEY, token);
}

export async function clearToken(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY).catch(() => undefined);
}
