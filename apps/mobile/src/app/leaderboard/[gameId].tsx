import { GAME_IDS, isGameId } from '@ranked/games';
import { useLocalSearchParams } from 'expo-router';
import { NotFound } from '@/components/NotFound';
import { Leaderboard } from '@/features/leaderboard/Leaderboard';

/** Pre-renders one page per game for the static web build. */
export function generateStaticParams(): { gameId: string }[] {
  return GAME_IDS.map((gameId) => ({ gameId }));
}

export default function LeaderboardScreen() {
  const { gameId } = useLocalSearchParams<{ gameId: string }>();
  if (!isGameId(gameId)) return <NotFound />;
  return <Leaderboard key={gameId} gameId={gameId} />;
}
