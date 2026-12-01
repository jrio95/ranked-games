import { notFound } from "next/navigation";
import { getGame } from "@/lib/games";
import ReactionGame from "@/components/ReactionGame";

export default async function PlayPage({ params }: { params: Promise<{ game: string }> }) {
  const { game: id } = await params;
  const game = getGame(id);
  if (!game) notFound();
  if (game.id === "reaction") return <ReactionGame />;
  notFound();
}
