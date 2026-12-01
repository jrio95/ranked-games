import { db } from "./db";
import type { GameDef } from "./games";

/** Posición y percentil de un valor dentro del día. */
export async function rankFor(game: GameDef, day: string, value: number) {
  const total = await db.score.count({ where: { game: game.id, day } });
  const better = await db.score.count({
    where: {
      game: game.id,
      day,
      value: game.lowerIsBetter ? { lt: value } : { gt: value },
    },
  });
  const position = better + 1;
  const topPercent = total > 0 ? Math.max(1, Math.ceil((position / total) * 100)) : 100;
  return { position, total, topPercent };
}

export async function leaderboard(game: GameDef, day: string, limit = 50) {
  const rows = await db.score.findMany({
    where: { game: game.id, day },
    orderBy: [{ value: game.lowerIsBetter ? "asc" : "desc" }, { createdAt: "asc" }],
    take: limit,
    include: { player: { select: { nickname: true } } },
  });
  const total = await db.score.count({ where: { game: game.id, day } });
  return {
    total,
    rows: rows.map((r, i) => ({
      position: i + 1,
      nickname: r.player.nickname,
      value: r.value,
      playerId: r.playerId,
    })),
  };
}
