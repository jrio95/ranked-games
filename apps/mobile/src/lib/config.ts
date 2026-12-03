/**
 * The API's base URL, fixed at build time by EXPO_PUBLIC_API_URL. A build
 * without one has no accounts and no rankings: every game is practice.
 */
export const API_URL: string | null = clean(process.env.EXPO_PUBLIC_API_URL);

function clean(value: string | undefined): string | null {
  const url = value?.trim().replace(/\/+$/, '');
  return url ? url : null;
}
