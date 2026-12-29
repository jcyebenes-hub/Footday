import React, { useEffect, useState } from 'react';
import {
  PROP_STATS, PropAnalysis, PropStat, NbaGame, NbaPlayer,
  analyzeProp, fetchNbaGames, fetchRoster, propsRecordCount, recordProp,
} from '../services/propsService';
import { buildNbaPropsPrompt } from '../services/geminiService';

const selectClass =
  'w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-[#2a2a2a] bg-white dark:bg-[#121212] text-sm font-bold text-gray-900 dark:text-white';
const labelClass = 'block text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-[#6E6E6E] mb-1';

const pct = (v: number | null) => (v == null ? '—' : `${(v * 100).toFixed(0)}%`);

export const PropsNba: React.FC = () => {
  const [games, setGames] = useState<NbaGame[]>([]);
  const [gameId, setGameId] = useState('');
  const [teamId, setTeamId] = useState('');
  const [players, setPlayers] = useState<NbaPlayer[]>([]);
  const [playerId, setPlayerId] = useState('');
  const [stat, setStat] = useState<PropStat>('PTS');
  const [linea, setLinea] = useState('');
  const [cuota, setCuota] = useState('');
  const [analysis, setAnalysis] = useState<PropAnalysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState('');
  const [recorded, setRecorded] = useState(propsRecordCount());

  useEffect(() => {
    fetchNbaGames()
      .then((list) => {
        setGames(list);
        if (list[0]) {
          setGameId(list[0].id);
          setTeamId(list[0].home.id);
        }
      })
      .catch(() => setError('No se pudo cargar la jornada NBA de la fuente pública.'));
  }, []);

  const game = games.find((g) => g.id === gameId);

  useEffect(() => {
    if (!teamId) return;
    setPlayers([]);
    setPlayerId('');
    fetchRoster(teamId)
      .then(setPlayers)
      .catch(() => setError('No se pudo cargar la plantilla.'));
  }, [teamId]);

  const run = async () => {
    const player = players.find((p) => p.id === playerId);
    if (!game || !player) {
      setError('Elige partido, equipo y jugador.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await analyzeProp({
        game,
        teamId,
        player,
        stat,
        lineaCasa: linea ? Number(linea.replace(',', '.')) : null,
        cuotaCasa: cuota ? Number(cuota.replace(',', '.')) : null,
      });
      setAnalysis(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo analizar el prop.');
    } finally {
      setLoading(false);
    }
  };

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(''), 2000);
    } catch {
      setCopied('');
    }
  };

  const promptText = analysis
    ? buildNbaPropsPrompt({
        jugador: analysis.jugador,
        equipo: analysis.equipo,
        rival: analysis.rival,
        fecha: analysis.fecha,
        stat: analysis.statLabel,
        lineaCasa: analysis.lineaCasa,
        cuotaCasa: analysis.cuotaCasa,
        ultimosPartidos: analysis.valores,
        minutosUltimos: analysis.minutos,
        contexto: analysis.checklist.map((c) => `${c.punto}: ${c.detalle}`).join(' | '),
      })
    : '';

  return (
    <div className="bg-gray-50 dark:bg-[#1A1A1A] rounded-2xl border border-gray-100 dark:border-[#232323] p-5 mb-4">
      <p className="text-[10px] font-black text-gray-400 dark:text-[#6E6E6E] uppercase tracking-widest mb-2">
        Props NBA · distribución, no solo media
      </p>
      <p className="text-sm text-gray-500 dark:text-[#C8C8C8] font-medium mb-4">
        Gamelog real de los últimos 20 partidos: mediana, desviación, hit rate contra tu línea,
        bajas y descanso. Candidato solo ≥80% y probabilidad × cuota &gt; 1,05, sin alarma
        modelo/mercado. Pace, defensa rival y matchup no están en la fuente gratuita: se marcan
        «sin dato», no se inventan.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>Partido</label>
          <select
            className={selectClass}
            value={gameId}
            onChange={(e) => {
              setGameId(e.target.value);
              const g = games.find((x) => x.id === e.target.value);
              if (g) setTeamId(g.home.id);
            }}
          >
            {games.length === 0 && <option value="">Sin partidos NBA hoy/mañana</option>}
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.date} {g.time} · {g.away.name} @ {g.home.name} ({g.status})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>Equipo</label>
          <select className={selectClass} value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            {game && (
              <>
                <option value={game.home.id}>{game.home.name}</option>
                <option value={game.away.id}>{game.away.name}</option>
              </>
            )}
          </select>
        </div>
        <div>
          <label className={labelClass}>Jugador</label>
          <select className={selectClass} value={playerId} onChange={(e) => setPlayerId(e.target.value)}>
            <option value="">Elige jugador…</option>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} {p.position ? `(${p.position})` : ''}{p.status ? ` · ${p.status}` : ''}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>Stat</label>
          <select className={selectClass} value={stat} onChange={(e) => setStat(e.target.value as PropStat)}>
            {PROP_STATS.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>Línea de la casa (ej. 24,5)</label>
          <input className={selectClass} inputMode="decimal" value={linea} onChange={(e) => setLinea(e.target.value)} placeholder="24,5" />
        </div>
        <div>
          <label className={labelClass}>Cuota de la casa (ej. 1,85)</label>
          <input className={selectClass} inputMode="decimal" value={cuota} onChange={(e) => setCuota(e.target.value)} placeholder="1,85" />
        </div>
      </div>

      <button
        onClick={run}
        disabled={loading || !playerId}
        className="mt-4 px-4 py-2.5 bg-[#001F3F] dark:bg-[#FF3B30] text-white text-xs font-black uppercase tracking-widest rounded-2xl shadow-xl hover:opacity-90 transition-all active:scale-95 disabled:opacity-50"
      >
        {loading ? 'Analizando…' : 'Analizar prop'}
      </button>
      {error && <p className="text-sm font-bold text-red-500 mt-3">{error}</p>}

      {analysis && (
        <div className="mt-4 bg-white dark:bg-[#121212] rounded-xl border border-gray-100 dark:border-[#232323] p-4">
          <p className="text-sm font-black text-gray-900 dark:text-white">
            {analysis.jugador} · {analysis.statLabel}
            {analysis.lineaCasa != null && analysis.lado !== 'ninguno'
              ? ` · ${analysis.lado === 'over' ? 'Más' : 'Menos'} de ${analysis.lineaCasa}`
              : ''}
          </p>
          <p className={`text-lg font-black mt-1 ${analysis.veredicto === 'candidato' ? 'text-emerald-600 dark:text-[#00FF00]' : 'text-gray-900 dark:text-white'}`}>
            {analysis.veredicto === 'candidato'
              ? `Candidato condicionado · ${pct(analysis.probabilidad)}`
              : analysis.veredicto === 'observacion'
                ? `Observación · ${pct(analysis.probabilidad)}`
                : `Sin prop · ${pct(analysis.probabilidad)}`}
            {analysis.alarmaMercado ? ' · ⚠️ alarma modelo/mercado' : ''}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-center">
            {[
              ['Mediana', analysis.mediana.toFixed(1)],
              ['Media', analysis.media.toFixed(1)],
              ['Desviación', analysis.desviacion.toFixed(1)],
              ['Línea justa', analysis.lineaJusta.toFixed(1)],
              ['Hit rate 5', pct(analysis.hitRate5)],
              ['Hit rate 10', pct(analysis.hitRate10)],
              ['Hit rate 20', pct(analysis.hitRate20)],
              ['Min. media 10', analysis.minutosMedia10.toFixed(1)],
            ].map(([label, value]) => (
              <div key={label} className="bg-gray-50 dark:bg-[#1A1A1A] rounded-lg py-2">
                <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-[#6E6E6E]">{label}</p>
                <p className="text-sm font-black text-gray-900 dark:text-white">{value}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-500 dark:text-[#C8C8C8] font-medium mt-3">
            Últimos {analysis.partidos}: {analysis.valores.join(', ')}
          </p>
          {analysis.ev != null && (
            <p className="text-sm font-bold text-gray-900 dark:text-white mt-2">
              EV {analysis.ev >= 0 ? '+' : ''}{(analysis.ev * 100).toFixed(1)}% a cuota {analysis.cuotaCasa}
            </p>
          )}
          {analysis.cuotaCasa == null && analysis.cuotaMinima != null && (
            <p className="text-sm font-bold text-gray-900 dark:text-white mt-2">
              Cuota mínima aceptable: {analysis.cuotaMinima.toFixed(2)}
            </p>
          )}
          <div className="mt-3 space-y-1">
            {analysis.checklist.map((c) => (
              <p key={c.punto} className="text-xs font-medium text-gray-500 dark:text-[#C8C8C8]">
                <span className="font-black">
                  {c.estado === 'ok' ? '✓' : c.estado === 'riesgo' ? '⚠️' : '—'} {c.punto}:
                </span>{' '}
                {c.detalle}
              </p>
            ))}
          </div>
          {analysis.riesgos.length > 0 && (
            <p className="text-xs font-bold text-red-500 mt-3">Riesgos: {analysis.riesgos.join(' · ')}</p>
          )}
          <div className="flex flex-wrap gap-2 mt-4">
            <button onClick={() => copy(analysis.telegram, 'telegram')} className="px-3 py-2 bg-gray-100 dark:bg-[#232323] text-gray-900 dark:text-white text-xs font-black uppercase tracking-widest rounded-xl">
              {copied === 'telegram' ? 'Copiado ✓' : 'Copiar texto Telegram'}
            </button>
            <button onClick={() => copy(promptText, 'prompt')} className="px-3 py-2 bg-gray-100 dark:bg-[#232323] text-gray-900 dark:text-white text-xs font-black uppercase tracking-widest rounded-xl">
              {copied === 'prompt' ? 'Copiado ✓' : 'Copiar prompt profesional'}
            </button>
            <button
              onClick={() => setRecorded(recordProp(analysis))}
              className="px-3 py-2 bg-gray-100 dark:bg-[#232323] text-gray-900 dark:text-white text-xs font-black uppercase tracking-widest rounded-xl"
            >
              Registrar para calibración ({recorded})
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
