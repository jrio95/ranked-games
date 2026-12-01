"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const ROUNDS = 5;
const FALSE_START_PENALTY = 1000;

type Phase = "intro" | "waiting" | "go" | "early" | "between" | "submitting" | "done";
type Result = { value: number; position: number; total: number; topPercent: number; alreadyPlayed: boolean };

export default function ReactionGame() {
  const [phase, setPhase] = useState<Phase>("intro");
  const [times, setTimes] = useState<number[]>([]);
  const [nickname, setNickname] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const goAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setNickname(localStorage.getItem("nickname") ?? "");
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function startRound() {
    setPhase("waiting");
    const delay = 1200 + Math.random() * 2800;
    timer.current = setTimeout(() => {
      goAt.current = performance.now();
      setPhase("go");
    }, delay);
  }

  function record(ms: number) {
    const next = [...times, Math.round(ms)];
    setTimes(next);
    if (next.length >= ROUNDS) void submit(next);
    else setPhase("between");
  }

  async function submit(all: number[]) {
    setPhase("submitting");
    const avg = Math.round(all.reduce((a, b) => a + b, 0) / all.length);
    const value = Math.min(2000, Math.max(100, avg));
    try {
      const res = await fetch("/api/scores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ game: "reaction", value, nickname }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Error");
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    }
    setPhase("done");
  }

  function onTap() {
    if (phase === "waiting") {
      if (timer.current) clearTimeout(timer.current);
      setPhase("early");
      record(FALSE_START_PENALTY);
    } else if (phase === "go") {
      record(performance.now() - goAt.current);
    } else if (phase === "between" || phase === "early") {
      if (times.length < ROUNDS) startRound();
    }
  }

  if (phase === "intro") {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">Reflejos</h1>
        <p className="text-slate-400">
          Toca la pantalla en cuanto se ponga verde. {ROUNDS} rondas. Si tocas antes, +{FALSE_START_PENALTY} ms.
          Solo cuenta tu primera partida del día.
        </p>
        <input
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          maxLength={20}
          placeholder="Tu apodo"
          className="w-full rounded-xl bg-slate-800 px-4 py-3 outline-none focus:ring-2 focus:ring-emerald-400"
        />
        <button
          disabled={!nickname.trim()}
          onClick={() => {
            localStorage.setItem("nickname", nickname.trim());
            startRound();
          }}
          className="w-full rounded-xl bg-emerald-500 py-3 font-semibold text-slate-900 disabled:opacity-40"
        >
          Empezar
        </button>
      </div>
    );
  }

  if (phase === "submitting" || phase === "done") {
    return (
      <div className="space-y-4 text-center">
        <p className="text-slate-400">Tiempos: {times.join(" · ")} ms</p>
        {phase === "submitting" && <p>Calculando ranking…</p>}
        {error && <p className="text-red-400">{error}</p>}
        {result && (
          <>
            {result.alreadyPlayed && (
              <p className="text-amber-400">Ya jugaste hoy. Cuenta tu primera partida.</p>
            )}
            <p className="text-5xl font-bold">{result.value} ms</p>
            <p className="text-3xl font-bold text-emerald-400">Top {result.topPercent}%</p>
            <p className="text-slate-400">
              Puesto {result.position} de {result.total} hoy
            </p>
          </>
        )}
        <Link href="/ranking/reaction" className="inline-block rounded-xl bg-slate-700 px-4 py-2 font-semibold">
          Ver ranking
        </Link>
      </div>
    );
  }

  const styles: Record<string, string> = {
    waiting: "bg-red-600",
    go: "bg-emerald-500",
    early: "bg-amber-500",
    between: "bg-slate-800",
  };
  const label: Record<string, string> = {
    waiting: "Espera al verde…",
    go: "¡YA!",
    early: "¡Demasiado pronto! Toca para seguir",
    between: `${times[times.length - 1]} ms · Toca para la siguiente`,
  };

  return (
    <button
      onPointerDown={onTap}
      className={`flex h-[70dvh] w-full select-none items-center justify-center rounded-3xl text-2xl font-bold ${styles[phase]}`}
    >
      <span>
        <span className="block text-sm font-normal opacity-70">
          Ronda {Math.min(times.length + 1, ROUNDS)}/{ROUNDS}
        </span>
        {label[phase]}
      </span>
    </button>
  );
}
