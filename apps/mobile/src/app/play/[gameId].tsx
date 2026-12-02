import { GAME_IDS, isGameId } from '@ranked/games';
import { useLocalSearchParams } from 'expo-router';
import { NotFound } from '@/components/NotFound';
import { SkiaGate, skiaLazy } from '@/components/SkiaGate';
import { ReactionGame } from '@/features/reaction/ReactionGame';

const DodgeGame = skiaLazy(() =>
  import('@/features/skia-screens').then((m) => ({ default: m.DodgeGame })),
);

/** Pre-renders one page per game for the static web build. */
export function generateStaticParams(): { gameId: string }[] {
  return GAME_IDS.map((gameId) => ({ gameId }));
}

export default function PlayScreen() {
  const { gameId } = useLocalSearchParams<{ gameId: string }>();

  if (!isGameId(gameId)) return <NotFound />;

  switch (gameId) {
    case 'reaction':
      return <ReactionGame />;
    case 'dodge':
      return (
        <SkiaGate>
          <DodgeGame />
        </SkiaGate>
      );
  }
}
