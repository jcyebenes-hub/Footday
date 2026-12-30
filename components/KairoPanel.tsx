import React, { useState } from 'react';
import { calibrationSummary } from '../services/calibration';
import { fetchMatches } from '../services/engineService';
import { PropsNba } from './PropsNba';
import { DayRanking } from './DayRanking';
import type { Match } from '../types';

/**
 * Panel Kairo Picks integrado en el diseño original de la app:
 * criterio ≥80% con checklist, registro/yield y reto. Los datos reales
 * vienen integrados (fuente pública sin clave); la URL de un servidor
 * Kairo propio es solo una opción avanzada y las claves viven allí,
 * nunca en la app.
 */
const CHECKLIST = [
  'Probabilidad estimada ≥ 80% (de cada 10 fallarán unas 2: ninguna es «segura»)',
  'Bajas y dudas revisadas en ambos equipos',
  'Descanso, back-to-back, gira y hora del partido revisados',
  'Forma reciente y contexto (casa/fuera) revisados',
  'Modelo y mercado no difieren más de 10 puntos sin explicación con datos',
  'La cuota compensa: a 80%, cuota por encima de 1,25',
];

const KairoPanel: React.FC = () => {
  const [checked, setChecked] = useState<boolean[]>(CHECKLIST.map(() => false));
  const [serverUrl, setServerUrl] = useState(() => localStorage.getItem('kairo_server_url') || '');
  const [saved, setSaved] = useState(false);
  const done = checked.filter(Boolean).length;
  const calibration = calibrationSummary();
  const [scan, setScan] = useState<Match[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanTotal, setScanTotal] = useState(0);

  const runScan = async () => {
    setScanning(true);
    setScanError(null);
    try {
      const today = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Europe/Madrid' }).format(new Date());
      const data = await fetchMatches({ date: today, sport: 'football', lang: 'es', query: 'barro' });
      const all = data.groups.flatMap((g) => g.matches);
      setScanTotal(all.length);
      setScan(
        all
          .filter((m) => m.status === 'scheduled' && m.prediction && m.prediction.confidence >= 0.6)
          .sort((a, b) => (b.prediction?.confidence ?? 0) - (a.prediction?.confidence ?? 0))
          .slice(0, 12),
      );
    } catch (error) {
      setScanError(error instanceof Error ? error.message : 'El escáner no pudo cargar la jornada.');
    } finally {
      setScanning(false);
    }
  };

  const saveServer = () => {
    const url = serverUrl.trim().replace(/\/$/, '');
    if (url) localStorage.setItem('kairo_server_url', url);
    else localStorage.removeItem('kairo_server_url');
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <section className="mb-8 bg-white dark:bg-[#121212] rounded-[2rem] border border-gray-100 dark:border-[#232323] shadow-xl p-6 md:p-8 animate-in fade-in duration-500">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h3 className="text-lg font-black text-[#001F3F] dark:text-white uppercase tracking-tight">
          Criterio Kairo <span className="text-emerald-600 dark:text-[#00FF00]">≥80%</span>
        </h3>
        <span className="bg-[#001F3F] dark:bg-[#FF3B30] text-white text-[10px] font-black px-3 py-1.5 rounded-lg uppercase tracking-widest">+18 · Juega con responsabilidad</span>
      </div>
      <p className="text-gray-500 dark:text-[#C8C8C8] text-sm font-medium mb-5">
        Solo picks con probabilidad estimada del 80% o más, checklist completa y cuota que compense.
        Si nada cumple, hoy no hay pick: no forzamos.
      </p>

      <div className="space-y-2.5 mb-6">
        {CHECKLIST.map((item, i) => (
          <label key={item} className="flex items-start space-x-3 cursor-pointer group">
            <input
              type="checkbox"
              checked={checked[i]}
              onChange={() => setChecked(prev => prev.map((v, j) => (j === i ? !v : v)))}
              className="mt-0.5 w-5 h-5 accent-emerald-500 shrink-0"
            />
            <span className={`text-sm font-medium ${checked[i] ? 'text-gray-900 dark:text-white' : 'text-gray-500 dark:text-[#C8C8C8]'}`}>{item}</span>
          </label>
        ))}
      </div>
      <p className={`text-xs font-black uppercase tracking-widest mb-6 ${done === CHECKLIST.length ? 'text-emerald-600 dark:text-[#00FF00]' : 'text-gray-400 dark:text-[#6E6E6E]'}`}>
        Checklist {done}/{CHECKLIST.length}{done === CHECKLIST.length ? ' · cumple para valorar el pick' : ' · sin completar no hay pick'}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
        <div className="bg-gray-50 dark:bg-[#1A1A1A] rounded-2xl border border-gray-100 dark:border-[#232323] p-5">
          <p className="text-[10px] font-black text-gray-400 dark:text-[#6E6E6E] uppercase tracking-widest mb-2">Registro a la vista · 26/12/2026</p>
          <p className="text-sm font-bold text-gray-900 dark:text-white">Rangers ✅ +0,30 u · Portland ❌ −1,00 u</p>
          <p className="text-sm font-bold text-gray-900 dark:text-white">Combinada Kirolbet ❌ −3,00 €</p>
          <p className="text-sm font-black text-red-500 mt-1">Yield −35% (cerrados con cuota)</p>
        </div>
        <div className="bg-gray-50 dark:bg-[#1A1A1A] rounded-2xl border border-gray-100 dark:border-[#232323] p-5">
          <p className="text-[10px] font-black text-gray-400 dark:text-[#6E6E6E] uppercase tracking-widest mb-2">Reto Kairo 10 € → 1.000 €</p>
          <p className="text-sm font-bold text-gray-900 dark:text-white">Intento 1 · saldo 10 € · apartado 0 €</p>
          <p className="text-xs text-gray-500 dark:text-[#C8C8C8] font-medium mt-1">Retiros por hitos: 50→20, 150→50, 400→150. En abierto, gane o pierda.</p>
          <div className="flex space-x-3 mt-3">
            <a className="text-xs font-black text-emerald-600 dark:text-[#00FF00] uppercase tracking-wider" href="https://t.me/ApuestasOdyLolaSound" target="_blank" rel="noreferrer">Kairo Picks FREE</a>
            <a className="text-xs font-black text-emerald-600 dark:text-[#00FF00] uppercase tracking-wider" href="https://t.me/reto30arolex" target="_blank" rel="noreferrer">Reto en abierto</a>
          </div>
        </div>
      </div>

      <div className="bg-gray-50 dark:bg-[#1A1A1A] rounded-2xl border border-gray-100 dark:border-[#232323] p-5 mb-4">
        <p className="text-[10px] font-black text-gray-400 dark:text-[#6E6E6E] uppercase tracking-widest mb-2">Calibración del motor por liga</p>
        {calibration.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-[#C8C8C8] font-medium">
            Aún sin pronósticos registrados en este dispositivo. Al ver una jornada, la app guarda las
            probabilidades previas y las cierra con el resultado real: así se mide si el modelo acierta
            lo que promete, liga a liga.
          </p>
        ) : (
          <div className="space-y-1.5">
            {calibration.slice(0, 6).map((row) => (
              <p key={row.leagueCode} className="text-sm font-bold text-gray-900 dark:text-white">
                {row.league}: {row.settled} cerrados
                {row.pickHitRate !== undefined && row.avgConfidence !== undefined
                  ? ` · acierto ${(row.pickHitRate * 100).toFixed(0)}% vs confianza ${(row.avgConfidence * 100).toFixed(0)}% · Brier ${row.brier?.toFixed(3)}`
                  : ` · ${row.pending} en espera de resultado`}
                {row.shrinkage > 0 ? ` · ajuste −${(row.shrinkage * 100).toFixed(0)}% confianza` : ''}
              </p>
            ))}
            <p className="text-xs text-gray-400 dark:text-[#6E6E6E] font-medium">
              Con 30+ cerrados por liga, si sobra confianza la app la encoge sola en esa liga.
            </p>
          </div>
        )}
      </div>

      <div className="bg-gray-50 dark:bg-[#1A1A1A] rounded-2xl border border-gray-100 dark:border-[#232323] p-5 mb-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
          <p className="text-[10px] font-black text-gray-400 dark:text-[#6E6E6E] uppercase tracking-widest">Escáner de barro · ligas menores y lejanas</p>
          <button onClick={runScan} disabled={scanning} className="px-4 py-2.5 bg-[#001F3F] dark:bg-[#FF3B30] text-white text-xs font-black uppercase tracking-widest rounded-2xl shadow-xl hover:opacity-90 transition-all active:scale-95 disabled:opacity-50">
            {scanning ? 'Escaneando…' : 'Escanear hoy'}
          </button>
        </div>
        <p className="text-sm text-gray-500 dark:text-[#C8C8C8] font-medium">
          Mira unas 60 ligas (Serie B, Bélgica, Segunda, ligas de América, Asia y África…) y ordena los
          candidatos por confianza del modelo. Mirar mucho no baja el listón: pick solo ≥80% con checklist.
        </p>
        {scanError && <p className="text-sm font-bold text-red-500 mt-3">{scanError}</p>}
        {scan && (
          <div className="mt-4 space-y-2">
            <p className="text-xs font-black uppercase tracking-widest text-gray-400 dark:text-[#6E6E6E]">
              {scanTotal} partidos hoy en el radar · {scan.length} candidatos ≥60%
            </p>
            {scan.length === 0 && (
              <p className="text-sm font-bold text-gray-900 dark:text-white">Nada llega al 60% hoy. Hoy no forzamos.</p>
            )}
            {scan.map((m) => (
              <div key={m.id} className="flex flex-wrap items-baseline justify-between gap-2 bg-white dark:bg-[#121212] rounded-xl border border-gray-100 dark:border-[#232323] px-4 py-3">
                <div>
                  <p className="text-sm font-black text-gray-900 dark:text-white">{m.time} · {m.homeTeam} vs {m.awayTeam}</p>
                  <p className="text-xs text-gray-400 dark:text-[#6E6E6E] font-bold uppercase tracking-wider">{m.league}</p>
                </div>
                <div className="text-right">
                  <p className={`text-sm font-black ${(m.prediction?.confidence ?? 0) >= 0.8 ? 'text-emerald-600 dark:text-[#00FF00]' : 'text-gray-900 dark:text-white'}`}>
                    {m.prediction?.pickLabel} {((m.prediction?.confidence ?? 0) * 100).toFixed(0)}%
                    {(m.prediction?.confidence ?? 0) >= 0.8 ? ' · ≥80%' : ''}
                  </p>
                  <p className="text-xs text-gray-400 dark:text-[#6E6E6E] font-bold">
                    {m.prediction?.marketWarning
                      ? '⚠️ alarma modelo/mercado'
                      : m.prediction?.bestValue
                        ? `EV ${m.prediction.bestValue.ev >= 0 ? '+' : ''}${(m.prediction.bestValue.ev * 100).toFixed(1)}% vs cuota de referencia`
                        : 'sin valor claro vs cuota'}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <DayRanking />

      <PropsNba />

      <div className="bg-emerald-50 dark:bg-[#0d1f0d] rounded-2xl border border-emerald-100 dark:border-[#1e3a1e] p-5 mb-4">
        <p className="text-sm font-black text-emerald-700 dark:text-[#00FF00] uppercase tracking-widest mb-1">Datos reales integrados ✓</p>
        <p className="text-sm text-gray-600 dark:text-[#C8C8C8] font-medium">
          La jornada real de fútbol y NBA se carga sola al pulsar VER JORNADA, con probabilidades del modelo v2 (forma, casa/fuera, descanso y parámetros por liga)
          y cuotas de referencia cuando la fuente las da. No hay que pegar URLs ni claves.
        </p>
      </div>

      <div>
        <label className="block text-[10px] font-black text-gray-400 dark:text-[#6E6E6E] uppercase tracking-widest mb-2">
          Avanzado (opcional): servidor Kairo propio
        </label>
        <div className="flex space-x-2">
          <input
            type="url"
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
            placeholder="https://tu-servidor-kairo.example"
            className="flex-1 p-3.5 bg-gray-50 dark:bg-[#1A1A1A] border border-gray-200 dark:border-[#232323] rounded-2xl outline-none focus:border-emerald-500 dark:focus:border-[#FF3B30] font-bold text-sm text-gray-900 dark:text-white placeholder:text-gray-300 dark:placeholder:text-[#6E6E6E]"
          />
          <button onClick={saveServer} className="px-5 py-3.5 bg-[#001F3F] dark:bg-[#FF3B30] text-white text-xs font-black uppercase tracking-widest rounded-2xl shadow-xl hover:opacity-90 transition-all active:scale-95">
            {saved ? 'Guardada ✓' : 'Guardar'}
          </button>
        </div>
        <p className="text-xs text-gray-400 dark:text-[#6E6E6E] font-medium mt-2">
          Solo si despliegas tu propio servidor Kairo (football-data.org + BALLDONTLIE, claves como variables
          del servidor, nunca en esta app). Si no responde, la app usa sola la fuente pública integrada.
          Déjalo vacío para usar siempre la integrada.
        </p>
      </div>
    </section>
  );
};

export default KairoPanel;
