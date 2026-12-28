import { fetchJsonRobust } from "./engineService";
/**
 * Props NBA Kairo: distribución real del jugador (gamelog público ESPN),
 * bajas de la liga, descanso del equipo y listón Kairo (≥80% y p×cuota>1,05).
 * Sin línea/cuota de la casa no hay EV: se da la cuota mínima aceptable.
 * Pace, defensa rival por posición y matchup directo no están en la fuente
 * gratuita: la checklist los marca «sin dato», nunca se inventan.
 */

const ESPN = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const ESPN_COMMON = "https://site.api.espn.com/apis/common/v3/sports/basketball/nba";

export type PropStat = "PTS" | "REB" | "AST" | "PRA" | "3PT" | "STL_BLK";

export const PROP_STATS: Array<{ id: PropStat; label: string }> = [
  { id: "PTS", label: "Puntos" },
  { id: "REB", label: "Rebotes" },
  { id: "AST", label: "Asistencias" },
  { id: "PRA", label: "Puntos+Rebotes+Asistencias" },
  { id: "3PT", label: "Triples anotados" },
  { id: "STL_BLK", label: "Robos+Tapones" },
];

export interface NbaGame {
  id: string;
  date: string;
  time: string;
  status: string;
  home: { id: string; name: string };
  away: { id: string; name: string };
}

export interface NbaPlayer {
  id: string;
  name: string;
  position: string;
  status?: string;
}

export interface PropAnalysis {
  jugador: string;
  equipo: string;
  rival: string;
  fecha: string;
  stat: PropStat;
  statLabel: string;
  partidos: number;
  valores: number[];
  minutos: number[];
  media: number;
  mediana: number;
  desviacion: number;
  minutosMedia10: number;
  lineaCasa: number | null;
  cuotaCasa: number | null;
  lado: "over" | "under" | "ninguno";
  probabilidad: number | null;
  lineaJusta: number;
  ev: number | null;
  cuotaMinima: number | null;
  hitRate5: number | null;
  hitRate10: number | null;
  hitRate20: number | null;
  alarmaMercado: boolean;
  veredicto: "candidato" | "observacion" | "sin_prop";
  checklist: Array<{ punto: string; estado: "ok" | "riesgo" | "sin_dato"; detalle: string }>;
  riesgos: string[];
  telegram: string;
  csv: string;
}

async function getJson(url: string): Promise<any> {
  return fetchJsonRobust(url);
}

function madridDate(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Europe/Madrid",
  }).format(d);
}

function madridTime(iso: string): string {
  return new Intl.DateTimeFormat("es-ES", {
    hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Madrid",
  }).format(new Date(iso));
}

/** Partidos NBA de hoy y mañana (hora de Madrid), programados o en juego. */
export async function fetchNbaGames(): Promise<NbaGame[]> {
  const dates = [madridDate(-1), madridDate(0), madridDate(1)];
  const boards = await Promise.allSettled(
    dates.map((d) => getJson(`${ESPN}/scoreboard?dates=${d.replaceAll("-", "")}`)),
  );
  const seen = new Map<string, NbaGame>();
  const today = madridDate(0);
  const tomorrow = madridDate(1);
  for (const board of boards) {
    if (board.status !== "fulfilled") continue;
    for (const event of board.value.events ?? []) {
      const comp = event.competitions?.[0];
      const home = comp?.competitors?.find((c: any) => c.homeAway === "home");
      const away = comp?.competitors?.find((c: any) => c.homeAway === "away");
      if (!home || !away) continue;
      const fecha = new Intl.DateTimeFormat("en-CA", {
        year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Europe/Madrid",
      }).format(new Date(event.date));
      if (fecha !== today && fecha !== tomorrow) continue;
      const state = event.status?.type?.state ?? "pre";
      if (state === "post") continue;
      seen.set(event.id, {
        id: event.id,
        date: fecha,
        time: madridTime(event.date),
        status: state === "in" ? "En juego" : "Programado",
        home: { id: home.team.id, name: home.team.displayName },
        away: { id: away.team.id, name: away.team.displayName },
      });
    }
  }
  return [...seen.values()].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
}

export async function fetchRoster(teamId: string): Promise<NbaPlayer[]> {
  const data = await getJson(`${ESPN}/teams/${teamId}/roster`);
  return (data.athletes ?? [])
    .map((a: any) => ({
      id: a.id,
      name: a.displayName,
      position: a.position?.abbreviation ?? "",
      status: a.injuries?.[0]?.status ?? a.status?.type,
    }))
    .sort((a: NbaPlayer, b: NbaPlayer) => a.name.localeCompare(b.name));
}

interface GameLogRow {
  minutes: number;
  pts: number;
  reb: number;
  ast: number;
  threes: number;
  stl: number;
  blk: number;
  fouls: number;
}

/** Gamelog de temporada, del partido más reciente al más antiguo, solo jugados. */
export async function fetchGameLog(playerId: string): Promise<GameLogRow[]> {
  const data = await getJson(`${ESPN_COMMON}/athletes/${playerId}/gamelog`);
  const rows: GameLogRow[] = [];
  // seasonTypes[0] = temporada regular actual; categorías por mes, eventos recientes primero.
  const regular = (data.seasonTypes ?? []).find((s: any) =>
    /regular season/i.test(s.displayName ?? ""),
  ) ?? data.seasonTypes?.[0];
  for (const category of regular?.categories ?? []) {
    for (const event of category.events ?? []) {
      const s = event.stats ?? [];
      // labels: MIN FG FG% 3PT 3P% FT FT% REB AST BLK STL PF TO PTS
      const minutes = Number(s[0]) || 0;
      if (minutes <= 0) continue;
      rows.push({
        minutes,
        threes: Number(String(s[3]).split("-")[0]) || 0,
        reb: Number(s[7]) || 0,
        ast: Number(s[8]) || 0,
        blk: Number(s[9]) || 0,
        stl: Number(s[10]) || 0,
        fouls: Number(s[11]) || 0,
        pts: Number(s[13]) || 0,
      });
    }
  }
  return rows;
}

export async function fetchInjuries(teamName: string): Promise<string[]> {
  try {
    const data = await getJson(`${ESPN}/injuries`);
    const team = (data.injuries ?? []).find((t: any) => t.displayName === teamName);
    return (team?.injuries ?? []).map(
      (i: any) => `${i.athlete?.displayName ?? "?"} (${i.status ?? "duda"})`,
    );
  } catch {
    return [];
  }
}

/** Descanso del equipo: días desde el último partido y partidos en 7 días. */
export async function fetchRest(teamId: string, gameDate: string): Promise<string> {
  try {
    const data = await getJson(`${ESPN}/teams/${teamId}/schedule`);
    const played = (data.events ?? [])
      .filter((e: any) => e.competitions?.[0]?.status?.type?.completed)
      .map((e: any) => new Date(e.date).getTime())
      .filter((t: number) => t < new Date(`${gameDate}T23:59:59`).getTime())
      .sort((a: number, b: number) => b - a);
    if (!played.length) return "sin dato";
    const gameTime = new Date(`${gameDate}T12:00:00`).getTime();
    const restDays = Math.max(0, Math.round((gameTime - played[0]) / 86400000) - 1);
    const in7 = played.filter((t: number) => gameTime - t <= 7 * 86400000).length;
    const b2b = restDays === 0 ? " · back-to-back" : "";
    return `${restDays} día(s) de descanso, ${in7} partidos en 7 días${b2b}`;
  } catch {
    return "sin dato";
  }
}

function statValue(row: GameLogRow, stat: PropStat): number {
  switch (stat) {
    case "PTS": return row.pts;
    case "REB": return row.reb;
    case "AST": return row.ast;
    case "PRA": return row.pts + row.reb + row.ast;
    case "3PT": return row.threes;
    case "STL_BLK": return row.stl + row.blk;
  }
}

function mean(values: number[]): number {
  return values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function stdev(values: number[]): number {
  const m = mean(values);
  return Math.sqrt(mean(values.map((v) => (v - m) ** 2)));
}

/** CDF normal estándar (aproximación de Abramowitz-Stegun). */
function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const p = 1 - Math.exp(-(z * z) / 2) / Math.sqrt(2 * Math.PI) * poly;
  return z >= 0 ? p : 1 - p;
}

export async function analyzeProp(input: {
  game: NbaGame;
  teamId: string;
  player: NbaPlayer;
  stat: PropStat;
  lineaCasa?: number | null;
  cuotaCasa?: number | null;
}): Promise<PropAnalysis> {
  const { game, teamId, player, stat } = input;
  const lineaCasa = input.lineaCasa ?? null;
  const cuotaCasa = input.cuotaCasa ?? null;
  const isHome = teamId === game.home.id;
  const equipo = isHome ? game.home.name : game.away.name;
  const rival = isHome ? game.away.name : game.home.name;
  const statLabel = PROP_STATS.find((s) => s.id === stat)?.label ?? stat;

  const [log, bajasPropias, bajasRivales, descanso] = await Promise.all([
    fetchGameLog(player.id),
    fetchInjuries(equipo),
    fetchInjuries(rival),
    fetchRest(teamId, game.date),
  ]);
  const recent = log.slice(0, 20);
  const valores = recent.map((r) => statValue(r, stat));
  const minutos = recent.map((r) => r.minutes);
  const faltasMedia = mean(recent.slice(0, 10).map((r) => r.fouls));

  const checklist: PropAnalysis["checklist"] = [];
  const riesgos: string[] = [];

  if (recent.length < 10) {
    checklist.push({
      punto: "Muestra reciente", estado: "riesgo",
      detalle: `Solo ${recent.length} partidos jugados recientes: muestra insuficiente para el listón.`,
    });
    riesgos.push("Muestra reciente insuficiente");
  }

  const media = mean(valores);
  const mediana = median(valores);
  const desviacion = Math.max(0.5, stdev(valores));
  const minutosMedia10 = mean(minutos.slice(0, 10));
  const minutosMedia5 = mean(minutos.slice(0, 5));

  checklist.push({
    punto: "Minutos y uso",
    estado: minutosMedia10 >= 24 ? "ok" : "riesgo",
    detalle: `${minutosMedia10.toFixed(1)} min de media últimos 10 (${minutosMedia5.toFixed(1)} últimos 5).`,
  });
  if (minutosMedia10 < 24) riesgos.push("Minutos bajos o inestables: la distribución se mueve mucho");
  if (minutosMedia5 < minutosMedia10 - 4) riesgos.push("Minutos en caída en los últimos 5");

  checklist.push({
    punto: "Bajas propias (redistribución)",
    estado: bajasPropias.length ? "riesgo" : "ok",
    detalle: bajasPropias.length ? bajasPropias.join("; ") : "Sin bajas listadas en la fuente.",
  });
  checklist.push({
    punto: "Bajas rivales",
    estado: bajasRivales.length ? "ok" : "sin_dato",
    detalle: bajasRivales.length ? bajasRivales.join("; ") : "Sin bajas rivales listadas.",
  });
  checklist.push({
    punto: "Descanso / back-to-back / gira",
    estado: descanso.includes("back-to-back") ? "riesgo" : descanso === "sin dato" ? "sin_dato" : "ok",
    detalle: descanso,
  });
  if (descanso.includes("back-to-back")) riesgos.push("Back-to-back: minutos y acierto suelen bajar");
  checklist.push({
    punto: "Pace y total del partido", estado: "sin_dato",
    detalle: "La fuente gratuita no da pace ni total: revisar antes de apostar.",
  });
  checklist.push({
    punto: "Defensa rival por posición / matchup", estado: "sin_dato",
    detalle: "La fuente gratuita no da defensa por posición ni defensor directo.",
  });
  checklist.push({
    punto: "Riesgo de blowout", estado: "sin_dato",
    detalle: "Sin spread en la fuente: si es favorito claro, puede sentarse en el último cuarto.",
  });
  checklist.push({
    punto: "Faltas",
    estado: faltasMedia >= 3.5 ? "riesgo" : "ok",
    detalle: `${faltasMedia.toFixed(1)} faltas de media últimos 10.`,
  });
  if (faltasMedia >= 3.5) riesgos.push("Propensión a faltas: puede perder minutos");

  // Línea justa: mediana reciente (robusta) como centro de la distribución.
  const lineaJusta = Math.round(mediana * 2) / 2;

  let lado: PropAnalysis["lado"] = "ninguno";
  let probabilidad: number | null = null;
  let hitRate5: number | null = null;
  let hitRate10: number | null = null;
  let hitRate20: number | null = null;
  let ev: number | null = null;
  let cuotaMinima: number | null = null;
  let alarmaMercado = false;

  if (lineaCasa != null && valores.length) {
    const hit = (n: number, over: boolean) => {
      const slice = valores.slice(0, n);
      if (!slice.length) return null;
      return slice.filter((v) => (over ? v > lineaCasa : v < lineaCasa)).length / slice.length;
    };
    // Probabilidad combinada: hit rate empírico ponderado + normal(media, sd).
    const probOverEmpirica =
      0.5 * (hit(10, true) ?? 0) + 0.3 * (hit(20, true) ?? 0) + 0.2 * (hit(5, true) ?? 0);
    const probOverNormal = 1 - normalCdf((lineaCasa + 0.5 - media) / desviacion);
    const probOver = 0.6 * probOverEmpirica + 0.4 * probOverNormal;
    const probUnderEmpirica =
      0.5 * (hit(10, false) ?? 0) + 0.3 * (hit(20, false) ?? 0) + 0.2 * (hit(5, false) ?? 0);
    const probUnder = 0.6 * probUnderEmpirica + 0.4 * normalCdf((lineaCasa - 0.5 - media) / desviacion);

    if (probOver >= probUnder) {
      lado = "over";
      probabilidad = probOver;
      hitRate5 = hit(5, true); hitRate10 = hit(10, true); hitRate20 = hit(20, true);
    } else {
      lado = "under";
      probabilidad = probUnder;
      hitRate5 = hit(5, false); hitRate10 = hit(10, false); hitRate20 = hit(20, false);
    }
    cuotaMinima = probabilidad > 0 ? 1.05 / probabilidad : null;
    if (cuotaCasa != null && probabilidad != null) {
      ev = probabilidad * cuotaCasa - 1;
      const implicita = 1 / cuotaCasa;
      alarmaMercado = Math.abs(probabilidad - implicita) > 0.10;
      if (alarmaMercado) {
        riesgos.push(
          `Alarma modelo/mercado: modelo ${(probabilidad * 100).toFixed(0)}% vs implícita ${(implicita * 100).toFixed(0)}% en la cuota`,
        );
      }
    }
  }

  let veredicto: PropAnalysis["veredicto"] = "sin_prop";
  if (probabilidad != null && recent.length >= 10) {
    const pasaListon =
      probabilidad >= 0.8 &&
      !alarmaMercado &&
      (cuotaCasa == null || probabilidad * cuotaCasa > 1.05);
    veredicto = pasaListon ? "candidato" : probabilidad >= 0.65 ? "observacion" : "sin_prop";
    // Con pace/defensa/matchup sin dato, el candidato queda condicionado a revisarlos.
    if (veredicto === "candidato") {
      riesgos.push("Candidato condicionado: faltan pace, defensa rival y matchup por revisar");
    }
  } else if (lineaCasa == null) {
    veredicto = "observacion";
    riesgos.push("Sin línea de la casa no hay EV: mete la línea y la cuota para el veredicto");
  }

  const pct = (v: number | null) => (v == null ? "—" : `${(v * 100).toFixed(0)}%`);
  const telegram =
    veredicto === "candidato" && probabilidad != null
      ? `🏀 PROP NBA · ${player.name} (${equipo} vs ${rival})\n${statLabel} ${lado === "over" ? "más" : "menos"} de ${lineaCasa} · ${(probabilidad * 100).toFixed(0)}% modelo${cuotaCasa ? ` · cuota ${cuotaCasa}` : ""}\nHit rate últimos 10: ${pct(hitRate10)} · mediana ${mediana}\nRiesgo: ${riesgos[0] ?? "varianza normal del stat"}\n+18 · Ningún pronóstico es seguro`
      : `Sin prop hoy en ${player.name} (${statLabel}): ${alarmaMercado ? "alarma modelo/mercado sin explicar, no se apuesta" : probabilidad != null ? `${(probabilidad * 100).toFixed(0)}% no pasa el listón ≥80% con valor` : "falta línea de la casa para valorar"}.`;

  const csv = [
    game.date, player.name, stat, lineaCasa ?? "", lado,
    probabilidad != null ? probabilidad.toFixed(3) : "", cuotaCasa ?? "", veredicto,
  ].join(",");

  return {
    jugador: player.name, equipo, rival, fecha: game.date, stat, statLabel,
    partidos: recent.length, valores, minutos,
    media, mediana, desviacion, minutosMedia10,
    lineaCasa, cuotaCasa, lado, probabilidad, lineaJusta, ev, cuotaMinima,
    hitRate5, hitRate10, hitRate20, alarmaMercado, veredicto,
    checklist, riesgos: riesgos.slice(0, 3), telegram, csv,
  };
}

const PROPS_KEY = "kairo_props_v1";

/** Registro local para calibración: guarda el análisis y se cierra a mano con el resultado. */
export function recordProp(analysis: PropAnalysis): number {
  try {
    const raw = localStorage.getItem(PROPS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    list.push({ ...analysis, registrado: new Date().toISOString(), resultado: null });
    localStorage.setItem(PROPS_KEY, JSON.stringify(list.slice(-500)));
    return list.length;
  } catch {
    return 0;
  }
}

export function propsRecordCount(): number {
  try {
    const raw = localStorage.getItem(PROPS_KEY);
    return raw ? (JSON.parse(raw) as unknown[]).length : 0;
  } catch {
    return 0;
  }
}
