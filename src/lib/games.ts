export type GameDef = {
  id: string;
  name: string;
  description: string;
  unit: string;
  lowerIsBetter: boolean;
  /** Valores fuera de rango se rechazan (anti-trampas básico). */
  min: number;
  max: number;
};

export const GAMES: Record<string, GameDef> = {
  reaction: {
    id: "reaction",
    name: "Reflejos",
    description: "Toca en cuanto la pantalla se ponga verde. 5 rondas.",
    unit: "ms",
    lowerIsBetter: true,
    min: 100,
    max: 2000,
  },
};

export function getGame(id: string): GameDef | undefined {
  return GAMES[id];
}

/** Día actual en UTC, formato YYYY-MM-DD. Todos compiten por el mismo día. */
export function todayUTC(): string {
  return new Date().toISOString().slice(0, 10);
}
