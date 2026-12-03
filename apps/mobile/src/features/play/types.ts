import type { GameInput } from '@ranked/games';
import type { StatsSummary } from '@/features/perf/frame-stats';

/** What a game screen reports when its game ends. */
export interface StageOutcome {
  /** Every input in clock order, exactly as the server replays it. */
  readonly inputs: readonly GameInput[];
  /** Esquiva only: frame timing measured on this device during the game. */
  readonly stats?: StatsSummary;
}

/** A game screen. Its clock starts when it mounts and it calls `onEnd` once. */
export interface StageProps {
  /** The daily seed in a ranked game, a random one in practice. */
  readonly seed: string;
  readonly onEnd: (outcome: StageOutcome) => void;
}
