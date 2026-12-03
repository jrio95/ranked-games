import { GAME_IDS, isGameId } from '@ranked/games';
import { useLocalSearchParams } from 'expo-router';
import { NotFound } from '@/components/NotFound';
import { PlayFlow } from '@/features/play/PlayFlow';

/** Pre-renders one page per game for the static web build. */
export function generateStaticParams(): { gameId: string }[] {
  return GAME_IDS.map((gameId) => ({ gameId }));
}

/** Today's ranked challenge for one game. */
export default function PlayScreen() {
  const { gameId } = useLocalSearchParams<{ gameId: string }>();
  if (!isGameId(gameId)) return <NotFound />;
  return <PlayFlow key={gameId} gameId={gameId} mode="ranked" />;
}
