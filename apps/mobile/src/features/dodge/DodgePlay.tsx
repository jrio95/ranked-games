import { dodgeGame, dodgeSchedule, replay } from '@ranked/games';
import { useCallback, useMemo } from 'react';
import type { StageProps } from '@/features/play/types';
import { useLatest } from '@/lib/use-latest';
import { type DodgeOutcome, DodgeStage } from './DodgeStage';

/** Esquiva as a game screen: the stage plus the hooks the automated performance runs read. */
export default function DodgePlay({ seed, onEnd }: StageProps) {
  const schedule = useMemo(() => dodgeSchedule(seed), [seed]);
  const end = useLatest(onEnd);

  const start = useCallback(
    (startAt: number) => {
      // Lets the automated performance runs on the web build play a full game.
      (globalThis as { __dodgeLive?: unknown }).__dodgeLive = { schedule, startAt };
    },
    [schedule],
  );

  const finish = useCallback(
    (outcome: DodgeOutcome) => {
      const server = replay(dodgeGame, seed, outcome.inputs);
      // Read by the automated performance runs on the web build.
      (globalThis as { __lastRun?: unknown }).__lastRun = {
        ...outcome,
        verified: server.ok ? server.result.score : null,
      };
      end.current({ inputs: outcome.inputs, stats: outcome.stats });
    },
    [seed, end],
  );

  return <DodgeStage key={seed} schedule={schedule} onStart={start} onEnd={finish} />;
}
