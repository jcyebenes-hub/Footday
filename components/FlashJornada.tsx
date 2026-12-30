import React, { useState } from "react";
import { Match, MatchResponse } from "../types";
import TeamLogo from "./TeamLogo";

/**
 * Vista jornada estilo FlashScore: lista compacta por liga con hora,
 * equipos y marcador si está en juego o terminado. Tocar un partido
 * abre su detalle con el botón pick de tres pasos.
 */
const FlashJornada: React.FC<{
  data: MatchResponse;
  onMatchClick: (match: Match, action: "live" | "prediction") => void;
}> = ({ data, onMatchClick }) => {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const statusLabel = (match: Match): string => {
    if (match.status === "live") return match.briefStatus || "EN JUEGO";
    if (match.status === "finished") return "FINAL";
    return match.time || "";
  };
  const scoreParts = (match: Match): [string, string] => {
    if (!match.score) return ["", ""];
    const parts = match.score.split("-").map((s) => s.trim());
    return [parts[0] ?? "", parts[1] ?? ""];
  };

  return (
    <div className="mt-4 space-y-4">
      {data.groups.map((group) => (
        <section
          key={`${group.country}-${group.league}`}
          className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-[#232323] dark:bg-[#121212]"
        >
          <button
            type="button"
            onClick={() => setCollapsed((c) => ({ ...c, [`${group.country}-${group.league}`]: !c[`${group.country}-${group.league}`] }))}
            className="flex w-full items-center justify-between bg-gray-100 px-4 py-2 text-left dark:bg-white/5"
          >
            <h3 className="text-xs font-black uppercase tracking-widest text-gray-700 dark:text-white">
              {group.country} · {group.league}
            </h3>
            <span className="text-[10px] font-bold text-gray-400">
              {group.matches.length} partidos {collapsed[`${group.country}-${group.league}`] ? "▸" : "▾"}
            </span>
          </button>
          {!collapsed[`${group.country}-${group.league}`] && (
          <ul className="divide-y divide-gray-100 dark:divide-white/5">
            {group.matches.map((match) => {
              const [homeScore, awayScore] = scoreParts(match);
              const live = match.status === "live";
              const confidence = match.prediction
                ? Math.round(match.prediction.confidence * 100)
                : null;
              return (
                <li key={match.id}>
                  <button
                    type="button"
                    onClick={() => onMatchClick(match, "prediction")}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-emerald-50/60 dark:hover:bg-white/5"
                  >
                    <span
                      className={`w-14 shrink-0 text-center text-xs font-black ${
                        live ? "text-red-500" : "text-gray-400"
                      }`}
                    >
                      {statusLabel(match)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <TeamLogo logoUrl={match.homeLogo || ""} teamName={match.homeTeam} size={20} />
                          <span className="truncate text-sm font-bold text-gray-900 dark:text-white">
                            {match.homeTeam}
                          </span>
                        </span>
                        <span className={`text-sm font-black ${live ? "text-red-500" : "text-gray-700 dark:text-gray-200"}`}>
                          {homeScore}
                        </span>
                      </span>
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <TeamLogo logoUrl={match.awayLogo || ""} teamName={match.awayTeam} size={20} />
                          <span className="truncate text-sm font-bold text-gray-900 dark:text-white">
                            {match.awayTeam}
                          </span>
                        </span>
                        <span className={`text-sm font-black ${live ? "text-red-500" : "text-gray-700 dark:text-gray-200"}`}>
                          {awayScore}
                        </span>
                      </span>
                    </span>
                    {match.status === "scheduled" && match.odds?.home && (
                      <span className="flex shrink-0 gap-1" title={`Cuotas 1X2 de referencia${match.odds.provider ? ` (${match.odds.provider})` : ""}`}>
                        {[match.odds.home, match.odds.draw, match.odds.away].map((odd, i) => (
                          <span key={i} className="rounded-md bg-gray-100 px-1.5 py-1 text-[10px] font-black text-gray-700 dark:bg-white/10 dark:text-gray-200">
                            {odd ? odd.toFixed(2) : "—"}
                          </span>
                        ))}
                      </span>
                    )}
                    {confidence !== null && match.status === "scheduled" && (
                      <span
                        className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-black ${
                          confidence >= 80
                            ? "bg-emerald-500 text-white"
                            : "bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-300"
                        }`}
                        title="Confianza del modelo en su favorito"
                      >
                        {confidence}%
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          )}
        </section>
      ))}
    </div>
  );
};

export default FlashJornada;
