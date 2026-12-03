import { router } from 'expo-router';

/** Back to the home screen, closing the screens above it instead of stacking a new one. */
export function goHome(): void {
  if (router.canDismiss()) router.dismissTo('/');
  else router.replace('/');
}

/** Back one screen, or home when this screen was opened directly (a link on the web). */
export function goBack(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
