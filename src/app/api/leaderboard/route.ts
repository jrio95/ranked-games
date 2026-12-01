import { NextRequest, NextResponse } from "next/server";
import { getGame, todayUTC } from "@/lib/games";
import { leaderboard } from "@/lib/ranking";

export async function GET(req: NextRequest) {
  const game = getGame(req.nextUrl.searchParams.get("game") ?? "");
  if (!game) return NextResponse.json({ error: "Juego desconocido" }, { status: 400 });
  const day = req.nextUrl.searchParams.get("day") ?? todayUTC();
  return NextResponse.json({ day, ...(await leaderboard(game, day)) });
}
