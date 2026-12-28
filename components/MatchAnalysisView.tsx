import React, { useState } from 'react';
import type { Match } from '../types';
import type { MatchAnalysis } from '../services/matchAnalysis';
import { buildMatchPickPrompt } from '../services/geminiService';

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

const Block: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-100 dark:border-white/5 p-4">
    <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-[#6E6E6E] mb-2">{title}</p>
    {children}
  </div>
);

const Lines: React.FC<{ lines: string[] }> = ({ lines }) => (
  <div className="space-y-1">
    {lines.map((line, i) => (
      <p key={i} className="text-sm font-medium text-gray-700 dark:text-[#C8C8C8]">{line}</p>
    ))}
  </div>
);

export const MatchAnalysisView: React.FC<{ match: Match; analysis: MatchAnalysis }> = ({ match, analysis }) => {
  const [copied, setCopied] = useState(false);
  const prompt = buildMatchPickPrompt({
    partido: `${match.homeTeam} vs ${match.awayTeam}`,
    competicion: match.league,
    fechaHora: `${match.date ?? ''} ${match.time}`,
    estado: analysis.finished ? `terminado ${match.score ?? ''}` : match.status ?? 'pre-partido',
    datos: analysis.promptData,
    deporte: match.sport,
  });

  return (
    <div className="space-y-3">
      {analysis.finished && (
        <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-100 dark:border-amber-900/30 rounded-2xl p-4">
          <p className="text-sm font-black text-amber-700 dark:text-[#FF9500]">
            Este partido ya se jugó ({match.score ?? ''}). Esto es análisis post-partido, no un pick.
          </p>
        </div>
      )}

      <p className="text-xs font-black uppercase tracking-widest text-gray-400 dark:text-[#6E6E6E]">Paso 1 · Análisis completo</p>
      <Block title="Contexto, clasificación y rachas">
        <Lines lines={analysis.context} />
      </Block>
      <Block title="Plantillas 🟢🟡🔴">
        {analysis.squads.map((squad) => (
          <div key={squad.team} className="mb-2">
            <p className="text-sm font-black text-gray-900 dark:text-white">{squad.team}</p>
            <Lines lines={squad.lines} />
          </div>
        ))}
      </Block>
      <Block title="Táctica y alineaciones probables">
        <Lines lines={[analysis.tactics]} />
      </Block>
      <Block title="Estadísticas reales recientes (últimos 10)">
        {analysis.stats.map(({ team, recent, standing }) => (
          <div key={team} className="mb-3">
            <p className="text-sm font-black text-gray-900 dark:text-white">
              {team}{standing ? ` · ${standing}` : ''}
            </p>
            {recent ? (
              <>
                <p className="text-sm font-medium text-gray-700 dark:text-[#C8C8C8]">
                  {recent.wins}G {recent.draws}E {recent.losses}P · {recent.gfPerGame.toFixed(1)} goles a favor y{' '}
                  {recent.gaPerGame.toFixed(1)} en contra por partido · BTTS {Math.round(recent.bttsRate * 100)}% ·
                  Over 2.5 {Math.round(recent.over25Rate * 100)}% · {recent.cleanSheets} porterías a cero ·
                  en {team === match.homeTeam ? 'casa' : 'fuera'} {recent.venueGf.toFixed(1)} a favor / {recent.venueGa.toFixed(1)} en contra
                </p>
                <p className="text-xs text-gray-400 dark:text-[#6E6E6E] font-medium mt-1">
                  Últimos: {recent.results.map((r) => `${r.gf}-${r.ga} vs ${r.rival} (${r.venue})`).join(' · ')}
                </p>
              </>
            ) : (
              <p className="text-sm font-medium text-gray-700 dark:text-[#C8C8C8]">Sin resultados recientes en la fuente.</p>
            )}
          </div>
        ))}
        <p className="text-xs font-bold text-gray-400 dark:text-[#6E6E6E]">
          xG/xGA y tiros: sin dato en la fuente gratuita.
        </p>
        <p className="text-sm font-black text-gray-900 dark:text-white mt-3">H2H</p>
        <Lines lines={analysis.h2h} />
      </Block>
      <Block title="Factores externos">
        <Lines lines={analysis.external} />
      </Block>
      <Block title="Probabilidades">
        <div className="space-y-1">
          {analysis.probabilities.map((p) => (
            <div key={p.label} className="flex justify-between text-sm font-bold text-gray-700 dark:text-[#C8C8C8]">
              <span>{p.label}</span>
              <span>
                {pct(p.probability)}{p.odds ? ` · cuota ${p.odds.toFixed(2)}` : ''}
              </span>
            </div>
          ))}
        </div>
        <p className="text-xs text-gray-400 dark:text-[#6E6E6E] font-medium mt-2">
          1X2 del motor v2; BTTS y Over/Under estimados por Poisson con goles casa/fuera de los últimos 10.
        </p>
      </Block>
      <Block title="Conclusión · 3 claves">
        <Lines lines={analysis.conclusions} />
      </Block>

      <p className="text-xs font-black uppercase tracking-widest text-gray-400 dark:text-[#6E6E6E] pt-2">
        Paso 2 · Analista: solo picks &gt;80%
      </p>
      <Block title="Checklist del analista">
        <div className="space-y-1">
          {analysis.checklist.map((c) => (
            <p key={c.factor} className="text-xs font-medium text-gray-500 dark:text-[#C8C8C8]">
              <span className="font-black">
                {c.estado === 'ok' ? '✓' : c.estado === 'riesgo' ? '⚠️' : '—'} {c.factor}:
              </span>{' '}
              {c.detalle}
            </p>
          ))}
        </div>
      </Block>
      {analysis.picks.length ? (
        <div className="space-y-2">
          {analysis.picks.map((pick, i) => (
            <div
              key={`${pick.market}-${pick.selection}`}
              className="flex flex-wrap items-baseline justify-between gap-2 bg-white dark:bg-[#121212] rounded-xl border border-gray-100 dark:border-[#232323] px-4 py-3"
            >
              <div>
                <p className="text-sm font-black text-gray-900 dark:text-white">
                  {i + 1}. {pick.market}: {pick.selection}
                </p>
                <p className="text-xs text-gray-400 dark:text-[#6E6E6E] font-medium">{pick.reason}</p>
              </div>
              <p className="text-sm font-black text-emerald-600 dark:text-[#00FF00]">
                {pct(pick.probability)}
                {pick.odds ? ` · cuota ${pick.odds.toFixed(2)}` : ' · sin cuota'}
                {pick.ev != null ? ` · EV ${pick.ev >= 0 ? '+' : ''}${(pick.ev * 100).toFixed(1)}%` : ''}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm font-black text-gray-900 dark:text-white">
          {analysis.finished ? 'Partido terminado: no hay pick.' : 'Sin pick >80% hoy. No se baja el listón para rellenar.'}
        </p>
      )}

      <p className="text-xs font-black uppercase tracking-widest text-gray-400 dark:text-[#6E6E6E] pt-2">
        Paso 3 · El pick a realizar
      </p>
      <div className="bg-emerald-50 dark:bg-[#0d1f0d] border border-emerald-100 dark:border-[#1e3a1e] rounded-2xl p-4">
        <p className="text-base text-gray-900 dark:text-white">
          {analysis.finalPick ? (
            <strong>
              {analysis.finalPick.market}: {analysis.finalPick.selection} · {pct(analysis.finalPick.probability)}
              {analysis.finalPick.odds ? ` · cuota ${analysis.finalPick.odds.toFixed(2)}` : ' · buscar cuota que compense'}
            </strong>
          ) : (
            <strong>Sin pick a realizar: {analysis.finalReason}</strong>
          )}
        </p>
        <p className="text-xs text-gray-500 dark:text-[#C8C8C8] font-medium mt-2">
          Antes de apostar: revisa bajas/alineaciones oficiales y que la cuota de tu casa compense.
          +18 · Juega con responsabilidad. Ningún pronóstico es seguro.
        </p>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(prompt);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch { /* portapapeles no disponible */ }
          }}
          className="mt-3 px-3 py-2 bg-gray-100 dark:bg-[#232323] text-gray-900 dark:text-white text-xs font-black uppercase tracking-widest rounded-xl"
        >
          {copied ? 'Prompt copiado ✓' : 'Copiar prompt 3 pasos con datos'}
        </button>
      </div>
    </div>
  );
};
