import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import Link from "next/link";
import { getGame, todayUTC } from "@/lib/games";
import { leaderboard } from "@/lib/ranking";

export const dynamic = "force-dynamic";

export default async function RankingPage({ params }: { params: Promise<{ game: string }> }) {
  const { game: id } = await params;
  const game = getGame(id);
  if (!game) notFound();
  const day = todayUTC();
  const { rows, total } = await leaderboard(game, day);
  const me = (await cookies()).get("pid")?.value;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Ranking · {game.name}</h1>
        <p className="text-slate-400">
          Hoy ({day}) · {total} jugadores
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="text-slate-400">
          Nadie ha jugado aún. <Link href={`/play/${game.id}`} className="text-emerald-400 underline">Sé el primero</Link>.
        </p>
      ) : (
        <ol className="divide-y divide-slate-800 rounded-2xl bg-slate-800/60">
          {rows.map((r) => (
            <li
              key={r.playerId}
              className={`flex items-center justify-between px-4 py-2 ${r.playerId === me ? "bg-emerald-500/15" : ""}`}
            >
              <span className="w-8 text-slate-400">{r.position}</span>
              <span className="flex-1 truncate">{r.nickname}</span>
              <span className="font-mono">
                {r.value} {game.unit}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
