import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { getGame, todayUTC } from "@/lib/games";
import { rankFor } from "@/lib/ranking";

const COOKIE = "pid";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const game = getGame(String(body?.game ?? ""));
  const value = Number(body?.value);
  const nickname = String(body?.nickname ?? "").trim().slice(0, 20);

  if (!game) return NextResponse.json({ error: "Juego desconocido" }, { status: 400 });
  if (!Number.isInteger(value) || value < game.min || value > game.max)
    return NextResponse.json({ error: "Puntuación no válida" }, { status: 400 });

  const jar = await cookies();
  let playerId = jar.get(COOKIE)?.value;
  let player = playerId ? await db.player.findUnique({ where: { id: playerId } }) : null;

  if (!player) {
    if (!nickname) return NextResponse.json({ error: "Falta apodo" }, { status: 400 });
    player = await db.player.create({ data: { nickname } });
    playerId = player.id;
  }

  const day = todayUTC();
  const existing = await db.score.findUnique({
    where: { playerId_game_day: { playerId: player.id, game: game.id, day } },
  });

  // Solo cuenta la primera partida del día.
  const score =
    existing ?? (await db.score.create({ data: { playerId: player.id, game: game.id, day, value } }));

  const rank = await rankFor(game, day, score.value);
  const res = NextResponse.json({
    value: score.value,
    alreadyPlayed: Boolean(existing),
    nickname: player.nickname,
    ...rank,
  });
  res.cookies.set(COOKIE, player.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365 * 2,
    path: "/",
  });
  return res;
}
