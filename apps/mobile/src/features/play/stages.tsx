import type { GameId } from '@ranked/games';
import type { ComponentType } from 'react';
import { SkiaGate, skiaLazy } from '@/components/SkiaGate';
import { DigitsStage } from '@/features/digits/DigitsStage';
import { MathStage } from '@/features/math/MathStage';
import { ReactionStage } from '@/features/reaction/ReactionStage';
import type { StageProps } from './types';

const DodgePlay = skiaLazy(() =>
  import('@/features/skia-screens').then((m) => ({ default: m.DodgePlay })),
);

function DodgeStage(props: StageProps) {
  return (
    <SkiaGate>
      <DodgePlay {...props} />
    </SkiaGate>
  );
}

/** The screen that plays each game. */
export const STAGES: Record<GameId, ComponentType<StageProps>> = {
  reaction: ReactionStage,
  math: MathStage,
  digits: DigitsStage,
  dodge: DodgeStage,
};

/** Starts loading a game's screen early, so the game opens at once when it starts. */
export function preloadStage(gameId: GameId): void {
  if (gameId === 'dodge') DodgePlay.preload();
}
