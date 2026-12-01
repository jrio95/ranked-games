import Link from "next/link";
import { GAMES } from "@/lib/games";

export default function Home() {
  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-2xl font-bold">Retos de hoy</h1>
        <p className="text-slate-400">Una partida por juego al día. ¿En qué top estás?</p>
      </section>
      <ul className="space-y-3">
        {Object.values(GAMES).map((g) => (
          <li key={g.id} className="rounded-2xl bg-slate-800/60 p-4">
            <h2 className="text-lg font-semibold">{g.name}</h2>
            <p className="mb-3 text-sm text-slate-400">{g.description}</p>
            <div className="flex gap-2">
              <Link href={`/play/${g.id}`} className="rounded-xl bg-emerald-500 px-4 py-2 font-semibold text-slate-900">
                Jugar
              </Link>
              <Link href={`/ranking/${g.id}`} className="rounded-xl bg-slate-700 px-4 py-2 font-semibold">
                Ranking
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
