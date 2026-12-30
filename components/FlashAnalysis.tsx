import React from "react";
import type { Match } from "../types";
import type { MatchAnalysis, TeamRecentStats } from "../services/matchAnalysis";

/**
 * Análisis visual estilo FlashScore, con datos reales de la fuente:
 * forma reciente con círculos G/E/P, comparación de estadísticas con
 * barras enfrentadas, probabilidades del motor, últimos partidos de
 * cada equipo y cara a cara. Lo que la fuente no da no se inventa.
 */
const FormDots: React.FC<{ form: string }> = ({ form }) => (
  <span className="flex gap-1">
    {form.split("").map((r, i) => (
      <span
        key={i}
        className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-black text-white ${
          r === "W" ? "bg-emerald-500" : r === "D" ? "bg-gray-400" : "bg-red-500"
        }`}
      >
        {r === "W" ? "G" : r === "D" ? "E" : "P"}
      </span>
    ))}
  </span>
);

const CompareRow: React.FC<{ label: string; home: number; away: number; format?: (v: number) => string }> = ({
  label, home, away, format = (v) => v.toFixed(2),
}) => {
  const total = home + away || 1;
  const homePct = Math.round((home / total) * 100);
  return (
    <div className="py-1.5">
      <div className="flex items-center justify-between text-xs font-black text-gray-900 dark:text-white">
        <span className={home >= away ? "text-emerald-600 dark:text-emerald-400" : ""}>{format(home)}</span>
        <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400">{label}</span>
        <span className={away > home ? "text-emerald-600 dark:text-emerald-400" : ""}>{format(away)}</span>
      </div>
      <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
        <div className="bg-emerald-500" style={{ width: `${homePct}%` }} />
        <div className="bg-orange-500" style={{ width: `${100 - homePct}%` }} />
      </div>
    </div>
  );
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="rounded-2xl border border-gray-100 bg-gray-50 p-4 dark:border-white/5 dark:bg-white/5">
    <h4 className="mb-3 text-[10px] font-black uppercase tracking-widest text-gray-400">{title}</h4>
    {children}
  </section>
);

export const FlashAnalysis: React.FC<{ match: Match; analysis: MatchAnalysis }> = ({ match, analysis }) => {
  const [home, away] = analysis.stats;
  const h: TeamRecentStats | null = home?.recent ?? null;
  const a: TeamRecentStats | null = away?.recent ?? null;
  const pctFmt = (v: number) => `${Math.round(v * 100)}%`;

  return (
    <div className="space-y-3">
      <Section title="Forma reciente · últimos 5">
        {[home, away].map((side, i) => (
          <div key={i} className="flex items-center justify-between py-1.5">
            <span className="max-w-[55%] truncate text-sm font-black text-gray-900 dark:text-white">
              {side?.team ?? (i === 0 ? match.homeTeam : match.awayTeam)}
              {side?.standing ? <span className="ml-2 text-[10px] font-bold text-gray-400">{side.standing}</span> : null}
            </span>
            {side?.recent ? <FormDots form={side.recent.form} /> : <span className="text-xs text-gray-400">sin dato</span>}
          </div>
        ))}
      </Section>

      {h && a && (
        <Section title={`Comparación · últimos ${Math.min(h.played, a.played)} partidos`}>
          <CompareRow label="Goles a favor / partido" home={h.gfPerGame} away={a.gfPerGame} />
          <CompareRow label="Goles en contra / partido" home={h.gaPerGame} away={a.gaPerGame} />
          <CompareRow label="Ambos marcan" home={h.bttsRate} away={a.bttsRate} format={pctFmt} />
          <CompareRow label="Más de 2,5 goles" home={h.over25Rate} away={a.over25Rate} format={pctFmt} />
          <CompareRow label="Porterías a cero" home={h.cleanSheets} away={a.cleanSheets} format={(v) => String(Math.round(v))} />
          <CompareRow label="Victorias" home={h.wins} away={a.wins} format={(v) => String(Math.round(v))} />
        </Section>
      )}

      <Section title="Probabilidades del motor Kairo">
        {analysis.probabilities.map((p) => (
          <div key={p.label} className="py-1.5">
            <div className="flex items-center justify-between text-xs font-black text-gray-900 dark:text-white">
              <span>{p.label}</span>
              <span>
                {(p.probability * 100).toFixed(1)}%
                {p.odds ? <span className="ml-2 text-gray-400">cuota ref. {p.odds.toFixed(2)}</span> : null}
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
              <div
                className={`h-full rounded-full ${p.probability >= 0.8 ? "bg-emerald-500" : "bg-[#001F3F] dark:bg-orange-500"}`}
                style={{ width: `${Math.round(p.probability * 100)}%` }}
              />
            </div>
          </div>
        ))}
        <p className="mt-2 text-[10px] font-bold text-gray-400">
          Verde = pasa el listón del 80%. Aun así fallará unas 2 de cada 10: ninguna apuesta es segura.
        </p>
      </Section>

      {[home, away].map((side, i) =>
        side?.recent ? (
          <Section key={i} title={`Últimos partidos · ${side.team}`}>
            {side.recent.results.map((r, j) => (
              <div key={j} className="flex items-center justify-between border-b border-gray-100 py-1.5 text-xs last:border-0 dark:border-white/5">
                <span className="w-20 text-gray-400">{r.date}</span>
                <span className="flex-1 truncate font-bold text-gray-700 dark:text-[#C8C8C8]">
                  {r.venue === "casa" ? "vs" : "@"} {r.rival}
                </span>
                <span className={`font-black ${r.gf > r.ga ? "text-emerald-600" : r.gf === r.ga ? "text-gray-400" : "text-red-500"}`}>
                  {r.gf}-{r.ga}
                </span>
              </div>
            ))}
          </Section>
        ) : null,
      )}

      <Section title="Cara a cara">
        {analysis.h2h.length ? (
          analysis.h2h.map((line, i) => (
            <p key={i} className="py-0.5 text-sm font-medium text-gray-700 dark:text-[#C8C8C8]">{line}</p>
          ))
        ) : (
          <p className="text-sm text-gray-400">Sin enfrentamientos recientes en la fuente.</p>
        )}
      </Section>

      {analysis.conclusions.length > 0 && (
        <Section title="Claves del partido">
          {analysis.conclusions.map((line, i) => (
            <p key={i} className="py-0.5 text-sm font-bold text-gray-800 dark:text-white">• {line}</p>
          ))}
        </Section>
      )}
    </div>
  );
};
