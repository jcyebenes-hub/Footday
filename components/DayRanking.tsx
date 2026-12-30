import React, { useState } from "react";
import { fetchMatches } from "../services/engineService";
import { buildMatchAnalysis, PickCandidate } from "../services/matchAnalysis";
import type { Match } from "../types";

interface RankedPick {
  match: Match;
  pick: PickCandidate;
}

const madridDate = (offset: number) =>
  new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Europe/Madrid",
  }).format(new Date(Date.now() + offset * 86400000));

/**
 * Mejores pronósticos del día: analiza TODOS los partidos (fútbol de
 * todas las ligas + NBA) con todos sus mercados y ordena los
 * pronósticos de mayor a menor probabilidad. Pick del sistema solo
 * ≥80% con cuota que compense; el resto es radar, no recomendación.
 */
export const DayRanking: React.FC = () => {
  const [offset, setOffset] = useState(1);
  const [ranked, setRanked] = useState<RankedPick[] | null>(null);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const running = progress !== "" && ranked === null;

  const run = async () => {
    setRanked(null);
    setError(null);
    setProgress("Cargando la jornada…");
    try {
      const date = madridDate(offset);
      const [football, basketball] = await Promise.all([
        fetchMatches({ date, sport: "football", lang: "es" }),
        fetchMatches({ date, sport: "basketball", lang: "es" }),
      ]);
      const matches = [...football.groups, ...basketball.groups]
        .flatMap((g) => g.matches)
        .filter((m) => m.status === "scheduled");
      setTotal(matches.length);
      const out: RankedPick[] = [];
      let done = 0;
      const queue = [...matches];
      const worker = async () => {
        while (queue.length) {
          const match = queue.shift()!;
          try {
            const analysis = await buildMatchAnalysis(match);
            for (const pick of analysis.picks) out.push({ match, pick });
            // Si ningún mercado pasa el 80%, el favorito del motor entra como radar.
            if (!analysis.picks.length && match.prediction) {
              out.push({
                match,
                pick: {
                  market: match.prediction.market,
                  selection: match.prediction.pickLabel,
                  probability: match.prediction.confidence,
                  reason: "Favorito del motor (radar, bajo el listón).",
                },
              });
            }
          } catch {
            // Un partido sin datos no tumba el ranking.
          }
          done += 1;
          setProgress(`Analizando partido ${done} de ${matches.length}…`);
        }
      };
      await Promise.all(Array.from({ length: 4 }, worker));
      out.sort((a, b) => b.pick.probability - a.pick.probability);
      setRanked(out.slice(0, 25));
      setProgress("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo analizar la jornada.");
      setProgress("");
    }
  };

  return (
    <div className="mb-4 rounded-2xl border border-gray-100 bg-gray-50 p-5 dark:border-[#232323] dark:bg-[#1A1A1A]">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">
          🏆 Mejores pronósticos del día · todos los partidos, todos los mercados
        </p>
        <div className="flex gap-2">
          {[0, 1].map((o) => (
            <button
              key={o}
              onClick={() => setOffset(o)}
              className={`rounded-xl px-3 py-2 text-xs font-black uppercase tracking-widest ${
                offset === o ? "bg-emerald-500 text-white" : "bg-white text-gray-500 dark:bg-white/10 dark:text-gray-300"
              }`}
            >
              {o === 0 ? "Hoy" : "Mañana"}
            </button>
          ))}
          <button
            onClick={run}
            disabled={running}
            className="rounded-2xl bg-[#001F3F] px-4 py-2.5 text-xs font-black uppercase tracking-widest text-white shadow-xl transition-all hover:opacity-90 active:scale-95 disabled:opacity-50 dark:bg-[#FF3B30]"
          >
            {running ? "Analizando…" : "Analizar todo"}
          </button>
        </div>
      </div>
      <p className="text-sm font-medium text-gray-500 dark:text-[#C8C8C8]">
        Pasa el análisis completo por cada partido de fútbol y NBA y ordena los pronósticos de mayor a
        menor probabilidad. Verde = ≥80% y cuota que compensa. Lo demás es radar: mirarlo no lo convierte en pick.
      </p>
      {progress && <p className="mt-3 text-sm font-bold text-gray-900 dark:text-white">{progress}</p>}
      {error && <p className="mt-3 text-sm font-bold text-red-500">{error}</p>}
      {ranked && (
        <div className="mt-4 space-y-2">
          <p className="text-xs font-black uppercase tracking-widest text-gray-400">
            {total} partidos analizados · mejores {ranked.length} pronósticos
          </p>
          {ranked.map(({ match, pick }, i) => {
            const systemPick = pick.probability >= 0.8 && (pick.ev ?? -1) > 0;
            return (
              <div
                key={`${match.id}-${pick.market}-${pick.selection}`}
                className={`flex flex-wrap items-baseline justify-between gap-2 rounded-xl border px-4 py-3 ${
                  systemPick
                    ? "border-emerald-300 bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-500/10"
                    : "border-gray-100 bg-white dark:border-[#232323] dark:bg-[#121212]"
                }`}
              >
                <div>
                  <p className="text-sm font-black text-gray-900 dark:text-white">
                    {i + 1}. {match.time} · {match.homeTeam} vs {match.awayTeam}
                  </p>
                  <p className="text-xs font-bold uppercase tracking-wider text-gray-400">
                    {match.league} · {pick.market}: {pick.selection}
                  </p>
                </div>
                <div className="text-right">
                  <p className={`text-base font-black ${pick.probability >= 0.8 ? "text-emerald-600 dark:text-emerald-400" : "text-gray-900 dark:text-white"}`}>
                    {(pick.probability * 100).toFixed(1)}%
                  </p>
                  <p className="text-xs font-bold text-gray-400">
                    {pick.odds ? `cuota ref. ${pick.odds.toFixed(2)}` : "sin cuota de referencia"}
                    {pick.ev !== undefined ? ` · EV ${pick.ev >= 0 ? "+" : ""}${(pick.ev * 100).toFixed(1)}%` : ""}
                    {systemPick ? " · PICK ≥80%" : pick.probability >= 0.8 ? " · cuota no compensa" : " · radar"}
                  </p>
                </div>
              </div>
            );
          })}
          {!ranked.some((r) => r.pick.probability >= 0.8 && (r.pick.ev ?? -1) > 0) && (
            <p className="text-sm font-bold text-gray-900 dark:text-white">
              Ningún pronóstico pasa hoy el listón completo (≥80% y cuota que compense). Día sin pick: no forzamos.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
