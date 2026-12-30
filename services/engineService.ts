import type { Language, Match, MatchGroup, MatchResponse, Prediction, SearchParams, Sport } from "../types";
import { applyCalibration, recordAndSettle } from "./calibration";
import { SNAPSHOT, SNAPSHOT_GENERATED_AT } from "./snapshot";

/**
 * Datos reales sin pegar nada (1.2.0):
 *
 * Por defecto la app lee la fuente pública de ESPN (scoreboard +
 * clasificaciones), que no necesita clave y permite lectura desde el
 * navegador (CORS abierto). Así el descargable muestra la jornada real
 * de fútbol y NBA nada más abrirlo, sin URLs ni claves en el móvil.
 *
 * Opción avanzada: si en el panel Kairo se guarda la URL de un servidor
 * Kairo propio (backend con football-data.org + BALLDONTLIE y las claves
 * como variables de entorno del servidor), se usa ese servidor primero;
 * si no responde, la app cae sola a la fuente pública. Las claves nunca
 * van dentro de la app.
 *
 * Nunca se inventan partidos ni picks: sin datos de la fuente, error
 * honesto; sin clasificación/forma suficiente, partido real sin pronóstico.
 */

const ESPN = "https://site.api.espn.com/apis/site/v2/sports";
const ESPN_STANDINGS = "https://site.api.espn.com/apis/v2/sports";

export interface KairoLeague {
  code: string;
  espn: string;
  name: string;
  country: string;
  aliases: string[];
  /** Ventaja local inicial de la liga (prior; se calibra con el registro). */
  homeAdv: number;
  /** Peso inicial del empate en la liga (prior; más alto = menos empates). */
  drawBase: number;
  /** 'barro' = liga menor/lejana: entra en la jornada tras las principales. */
  tier?: "core" | "barro";
}

export const KAIRO_LEAGUES: KairoLeague[] = [
  { code: "PD", homeAdv: 0.34, drawBase: -0.28, espn: "esp.1", name: "LaLiga", country: "España", aliases: ["laliga", "la liga", "primera division", "primera división", "spain", "españa"] },
  { code: "PL", homeAdv: 0.3, drawBase: -0.3, espn: "eng.1", name: "Premier League", country: "Inglaterra", aliases: ["premier", "premier league", "epl", "england", "inglaterra"] },
  { code: "SA", homeAdv: 0.32, drawBase: -0.22, espn: "ita.1", name: "Serie A", country: "Italia", aliases: ["serie a", "italy", "italia"] },
  { code: "BL1", homeAdv: 0.28, drawBase: -0.32, espn: "ger.1", name: "Bundesliga", country: "Alemania", aliases: ["bundesliga", "germany", "alemania"] },
  { code: "FL1", homeAdv: 0.33, drawBase: -0.25, espn: "fra.1", name: "Ligue 1", country: "Francia", aliases: ["ligue 1", "france", "francia"] },
  { code: "DED", homeAdv: 0.3, drawBase: -0.35, espn: "ned.1", name: "Eredivisie", country: "Países Bajos", aliases: ["eredivisie", "netherlands", "holanda", "paises bajos"] },
  { code: "PPL", homeAdv: 0.36, drawBase: -0.27, espn: "por.1", name: "Primeira Liga", country: "Portugal", aliases: ["primeira", "portugal", "liga portugal"] },
  { code: "ELC", homeAdv: 0.3, drawBase: -0.24, espn: "eng.2", name: "Championship", country: "Inglaterra", aliases: ["championship", "efl"] },
  { code: "CL", homeAdv: 0.3, drawBase: -0.28, espn: "uefa.champions", name: "Champions League", country: "Europa", aliases: ["champions", "champions league", "ucl"] },
  { code: "SCO", homeAdv: 0.34, drawBase: -0.3, espn: "sco.1", name: "Premiership (Escocia)", country: "Escocia", aliases: ["premiership", "escocia", "scotland", "scottish"] },
  { code: "BSA", homeAdv: 0.38, drawBase: -0.25, espn: "bra.1", name: "Brasileirão Série A", country: "Brasil", aliases: ["brasileirao", "brasil", "brazil"] },
  { code: "esp.2", espn: "esp.2", name: "LaLiga 2", country: "España", homeAdv: 0.32, drawBase: -0.24, tier: "barro", aliases: ["laliga 2", "segunda division", "segunda"] },
  { code: "eng.3", espn: "eng.3", name: "League One", country: "Inglaterra", homeAdv: 0.3, drawBase: -0.23, tier: "barro", aliases: ["league one"] },
  { code: "eng.4", espn: "eng.4", name: "League Two", country: "Inglaterra", homeAdv: 0.3, drawBase: -0.23, tier: "barro", aliases: ["league two"] },
  { code: "eng.5", espn: "eng.5", name: "National League", country: "Inglaterra", homeAdv: 0.32, drawBase: -0.24, tier: "barro", aliases: ["national league"] },
  { code: "ger.2", espn: "ger.2", name: "2. Bundesliga", country: "Alemania", homeAdv: 0.3, drawBase: -0.26, tier: "barro", aliases: ["2 bundesliga", "segunda alemania"] },
  { code: "ita.2", espn: "ita.2", name: "Serie B", country: "Italia", homeAdv: 0.32, drawBase: -0.23, tier: "barro", aliases: ["serie b"] },
  { code: "fra.2", espn: "fra.2", name: "Ligue 2", country: "Francia", homeAdv: 0.32, drawBase: -0.24, tier: "barro", aliases: ["ligue 2"] },
  { code: "ned.2", espn: "ned.2", name: "Eerste Divisie", country: "Países Bajos", homeAdv: 0.32, drawBase: -0.28, tier: "barro", aliases: ["eerste divisie", "keuken kampioen"] },
  { code: "sco.2", espn: "sco.2", name: "Championship (Escocia)", country: "Escocia", homeAdv: 0.32, drawBase: -0.25, tier: "barro", aliases: ["championship escocia"] },
  { code: "bel.1", espn: "bel.1", name: "Pro League (Bélgica)", country: "Bélgica", homeAdv: 0.32, drawBase: -0.27, tier: "barro", aliases: ["belgica", "belgian pro league"] },
  { code: "tur.1", espn: "tur.1", name: "Süper Lig (Turquía)", country: "Turquía", homeAdv: 0.36, drawBase: -0.26, tier: "barro", aliases: ["turquia", "super lig"] },
  { code: "aut.1", espn: "aut.1", name: "Bundesliga (Austria)", country: "Austria", homeAdv: 0.32, drawBase: -0.28, tier: "barro", aliases: ["austria"] },
  { code: "den.1", espn: "den.1", name: "Superliga (Dinamarca)", country: "Dinamarca", homeAdv: 0.32, drawBase: -0.27, tier: "barro", aliases: ["dinamarca"] },
  { code: "nor.1", espn: "nor.1", name: "Eliteserien (Noruega)", country: "Noruega", homeAdv: 0.32, drawBase: -0.27, tier: "barro", aliases: ["noruega"] },
  { code: "swe.1", espn: "swe.1", name: "Allsvenskan (Suecia)", country: "Suecia", homeAdv: 0.32, drawBase: -0.26, tier: "barro", aliases: ["suecia"] },
  { code: "gre.1", espn: "gre.1", name: "Super League (Grecia)", country: "Grecia", homeAdv: 0.36, drawBase: -0.25, tier: "barro", aliases: ["grecia"] },
  { code: "isr.1", espn: "isr.1", name: "Premier League (Israel)", country: "Israel", homeAdv: 0.34, drawBase: -0.26, tier: "barro", aliases: ["israel"] },
  { code: "cyp.1", espn: "cyp.1", name: "Primera (Chipre)", country: "Chipre", homeAdv: 0.34, drawBase: -0.25, tier: "barro", aliases: ["chipre"] },
  { code: "wal.1", espn: "wal.1", name: "Premier League (Gales)", country: "Gales", homeAdv: 0.34, drawBase: -0.26, tier: "barro", aliases: ["gales"] },
  { code: "usa.1", espn: "usa.1", name: "MLS", country: "Estados Unidos", homeAdv: 0.34, drawBase: -0.27, tier: "barro", aliases: ["mls"] },
  { code: "mex.1", espn: "mex.1", name: "Liga MX", country: "México", homeAdv: 0.36, drawBase: -0.26, tier: "barro", aliases: ["liga mx", "mexico"] },
  { code: "arg.1", espn: "arg.1", name: "Liga Profesional (Argentina)", country: "Argentina", homeAdv: 0.36, drawBase: -0.24, tier: "barro", aliases: ["argentina"] },
  { code: "bra.2", espn: "bra.2", name: "Série B (Brasil)", country: "Brasil", homeAdv: 0.36, drawBase: -0.25, tier: "barro", aliases: ["serie b brasil"] },
  { code: "jpn.1", espn: "jpn.1", name: "J.League (Japón)", country: "Japón", homeAdv: 0.3, drawBase: -0.25, tier: "barro", aliases: ["japon", "j league"] },
  { code: "aus.1", espn: "aus.1", name: "A-League (Australia)", country: "Australia", homeAdv: 0.32, drawBase: -0.27, tier: "barro", aliases: ["australia", "a league"] },
  { code: "chn.1", espn: "chn.1", name: "Super League (China)", country: "China", homeAdv: 0.34, drawBase: -0.26, tier: "barro", aliases: ["china"] },
  { code: "ind.1", espn: "ind.1", name: "Super League (India)", country: "India", homeAdv: 0.34, drawBase: -0.26, tier: "barro", aliases: ["india"] },
  { code: "idn.1", espn: "idn.1", name: "Super League (Indonesia)", country: "Indonesia", homeAdv: 0.38, drawBase: -0.25, tier: "barro", aliases: ["indonesia"] },
  { code: "tha.1", espn: "tha.1", name: "Thai League (Tailandia)", country: "Tailandia", homeAdv: 0.36, drawBase: -0.25, tier: "barro", aliases: ["tailandia"] },
  { code: "mys.1", espn: "mys.1", name: "Super League (Malasia)", country: "Malasia", homeAdv: 0.36, drawBase: -0.25, tier: "barro", aliases: ["malasia"] },
  { code: "sgp.1", espn: "sgp.1", name: "Premier League (Singapur)", country: "Singapur", homeAdv: 0.34, drawBase: -0.26, tier: "barro", aliases: ["singapur"] },
  { code: "col.1", espn: "col.1", name: "Primera A (Colombia)", country: "Colombia", homeAdv: 0.38, drawBase: -0.24, tier: "barro", aliases: ["colombia"] },
  { code: "chi.1", espn: "chi.1", name: "Primera (Chile)", country: "Chile", homeAdv: 0.36, drawBase: -0.25, tier: "barro", aliases: ["chile"] },
  { code: "per.1", espn: "per.1", name: "Liga 1 (Perú)", country: "Perú", homeAdv: 0.38, drawBase: -0.24, tier: "barro", aliases: ["peru"] },
  { code: "uru.1", espn: "uru.1", name: "Primera (Uruguay)", country: "Uruguay", homeAdv: 0.36, drawBase: -0.24, tier: "barro", aliases: ["uruguay"] },
  { code: "par.1", espn: "par.1", name: "Primera (Paraguay)", country: "Paraguay", homeAdv: 0.36, drawBase: -0.24, tier: "barro", aliases: ["paraguay"] },
  { code: "ecu.1", espn: "ecu.1", name: "LigaPro (Ecuador)", country: "Ecuador", homeAdv: 0.38, drawBase: -0.24, tier: "barro", aliases: ["ecuador"] },
  { code: "bol.1", espn: "bol.1", name: "Primera (Bolivia)", country: "Bolivia", homeAdv: 0.4, drawBase: -0.24, tier: "barro", aliases: ["bolivia"] },
  { code: "ven.1", espn: "ven.1", name: "Primera (Venezuela)", country: "Venezuela", homeAdv: 0.36, drawBase: -0.24, tier: "barro", aliases: ["venezuela"] },
  { code: "crc.1", espn: "crc.1", name: "Primera (Costa Rica)", country: "Costa Rica", homeAdv: 0.36, drawBase: -0.24, tier: "barro", aliases: ["costa rica"] },
  { code: "gua.1", espn: "gua.1", name: "Liga Nacional (Guatemala)", country: "Guatemala", homeAdv: 0.36, drawBase: -0.24, tier: "barro", aliases: ["guatemala"] },
  { code: "hon.1", espn: "hon.1", name: "Liga Nacional (Honduras)", country: "Honduras", homeAdv: 0.36, drawBase: -0.24, tier: "barro", aliases: ["honduras"] },
  { code: "slv.1", espn: "slv.1", name: "Primera (El Salvador)", country: "El Salvador", homeAdv: 0.36, drawBase: -0.24, tier: "barro", aliases: ["el salvador"] },
  { code: "rsa.1", espn: "rsa.1", name: "Premiership (Sudáfrica)", country: "Sudáfrica", homeAdv: 0.34, drawBase: -0.25, tier: "barro", aliases: ["sudafrica"] },
  { code: "nga.1", espn: "nga.1", name: "Premier League (Nigeria)", country: "Nigeria", homeAdv: 0.38, drawBase: -0.24, tier: "barro", aliases: ["nigeria"] },
  { code: "gha.1", espn: "gha.1", name: "Premier League (Ghana)", country: "Ghana", homeAdv: 0.38, drawBase: -0.24, tier: "barro", aliases: ["ghana"] },
  { code: "ken.1", espn: "ken.1", name: "Premier League (Kenia)", country: "Kenia", homeAdv: 0.36, drawBase: -0.24, tier: "barro", aliases: ["kenia"] },
  { code: "uga.1", espn: "uga.1", name: "Premier League (Uganda)", country: "Uganda", homeAdv: 0.36, drawBase: -0.24, tier: "barro", aliases: ["uganda"] },
  { code: "zam.1", espn: "zam.1", name: "Super League (Zambia)", country: "Zambia", homeAdv: 0.36, drawBase: -0.24, tier: "barro", aliases: ["zambia"] },
  { code: "ksa.1", espn: "ksa.1", name: "Saudi Pro League", country: "Arabia Saudí", homeAdv: 0.34, drawBase: -0.26, tier: "barro", aliases: ["arabia", "saudi", "liga saudi"] },
  { code: "club.friendly", espn: "club.friendly", name: "Amistosos de clubes", country: "Internacional", homeAdv: 0.2, drawBase: -0.25, tier: "barro", aliases: ["amistosos", "friendly"] },
  { code: "aus.w.1", espn: "aus.w.1", name: "A-League Women", country: "Australia", homeAdv: 0.32, drawBase: -0.27, tier: "barro", aliases: ["australia femenino"] },
  { code: "ind.1", espn: "ind.1", name: "Indian Super League", country: "India", homeAdv: 0.34, drawBase: -0.25, tier: "barro", aliases: ["india"] },
  { code: "tha.1", espn: "tha.1", name: "Thai League 1", country: "Tailandia", homeAdv: 0.34, drawBase: -0.25, tier: "barro", aliases: ["tailandia"] },
  { code: "idn.1", espn: "idn.1", name: "Liga 1 (Indonesia)", country: "Indonesia", homeAdv: 0.36, drawBase: -0.25, tier: "barro", aliases: ["indonesia"] },
  { code: "mys.1", espn: "mys.1", name: "Super League (Malasia)", country: "Malasia", homeAdv: 0.34, drawBase: -0.25, tier: "barro", aliases: ["malasia"] },
  { code: "sgp.1", espn: "sgp.1", name: "Premier League (Singapur)", country: "Singapur", homeAdv: 0.34, drawBase: -0.25, tier: "barro", aliases: ["singapur"] },
];

const normalize = (value: string): string =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

export function resolveLeague(query?: string): KairoLeague | null {
  if (!query?.trim()) return null;
  const q = normalize(query);
  return (
    KAIRO_LEAGUES.find(
      (l) => l.code.toLowerCase() === q || normalize(l.name) === q || l.aliases.some((a) => normalize(a) === q),
    ) ?? null
  );
}

function serverBase(): string {
  try {
    return (localStorage.getItem("kairo_server_url") || "").replace(/\/$/, "");
  } catch {
    return "";
  }
}

// --- utilidades de fecha (Europe/Madrid) ---
const madridDate = (iso: string): string =>
  new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Europe/Madrid" }).format(new Date(iso));

const madridTime = (iso: string): string =>
  new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Madrid" }).format(new Date(iso));

const shiftDate = (date: string, days: number): string => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const compact = (date: string): string => date.replace(/-/g, "");
const round4 = (n: number): number => Math.round(n * 10000) / 10000;

// Caché corta en memoria: respeta la fuente y hace la jornada instantánea.
const cache = new Map<string, { expiresAt: number; value: unknown }>();

/**
 * Fetch con timeout manual: AbortSignal.timeout no existe en WebViews
 * antiguos y hacía fallar TODAS las llamadas en el móvil de Juan
 * («No se pudo contactar con la fuente de datos»). Si ESPN no responde
 * por el host principal, se reintenta por el host alternativo público.
 */
export async function fetchJsonRobust(url: string, timeoutMs = 15000): Promise<any> {
  const urls = [url];
  if (url.includes("site.api.espn.com")) {
    urls.push(url.replace("site.api.espn.com", "site.web.api.espn.com"));
  }
  let lastError: unknown;
  for (const candidate of urls) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        let response: Response;
        if (typeof AbortController !== "undefined") {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), timeoutMs);
          try {
            response = await fetch(candidate, { signal: controller.signal });
          } finally {
            clearTimeout(timer);
          }
        } else {
          response = await fetch(candidate);
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await response.json();
      } catch (error) {
        lastError = error;
        if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 600));
      }
    }
  }
  const detail = lastError instanceof Error ? `${lastError.name}: ${lastError.message}` : "sin respuesta";
  throw new Error(`Fuente de datos no alcanzable (${detail}).`);
}

async function cachedJson(url: string, ttlMs = 5 * 60_000): Promise<any> {
  const hit = cache.get(url);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const data = await fetchJsonRobust(url);
  cache.set(url, { expiresAt: Date.now() + ttlMs, value: data });
  return data;
}

/** Ejecuta trabajos con concurrencia limitada: respeta la fuente pública. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<Array<PromiseSettledResult<R>>> {
  const results: Array<PromiseSettledResult<R>> = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      try {
        results[index] = { status: "fulfilled", value: await fn(items[index]) };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  });
  await Promise.all(workers);
  return results;
}

function softmax(values: number[]): number[] {
  const max = Math.max(...values);
  const exps = values.map((v) => Math.exp(v - max));
  const total = exps.reduce((a, b) => a + b, 0);
  return exps.map((v) => v / total);
}

/** Cuota americana -> decimal. Sin cuota válida, undefined (no se inventa). */
function americanToDecimal(moneyLine: unknown): number | undefined {
  const value = typeof moneyLine === "string" ? Number(moneyLine.replace("+", "")) : moneyLine;
  if (typeof value !== "number" || !Number.isFinite(value) || value === 0) return undefined;
  const decimal = value > 0 ? 1 + value / 100 : 1 + 100 / Math.abs(value);
  return Math.round(decimal * 100) / 100;
}

function attachOdds(match: Match, competition: any): Match {
  const odds = competition?.odds?.[0];
  if (!odds) return match;
  // Fútbol: moneyline.home/away.close.odds ("+370"); NBA: homeTeamOdds.moneyLine.
  const home = americanToDecimal(odds.moneyline?.home?.close?.odds ?? odds.homeTeamOdds?.moneyLine);
  const away = americanToDecimal(odds.moneyline?.away?.close?.odds ?? odds.awayTeamOdds?.moneyLine);
  const draw = americanToDecimal(odds.drawOdds?.moneyLine ?? odds.moneyline?.draw?.close?.odds);
  if (!home && !away) return match;
  const prices: Record<string, number | undefined> = { home, draw, away };
  let prediction = match.prediction;
  if (prediction) {
    const expectedValues: Record<string, number> = {};
    for (const [key, probability] of Object.entries(prediction.probabilities)) {
      const price = prices[key];
      if (price) expectedValues[key] = round4(probability * price - 1);
    }
    const best = Object.entries(expectedValues).sort((a, b) => b[1] - a[1])[0];
    // Regla Kairo (lección 26/12/2026): si el modelo y el mercado difieren
    // más de 10 puntos en ese resultado, no se anuncia valor: es una alarma
    // (bajas, descanso o contexto que el modelo v1 no ve), no una ganga.
    let bestValue = best ? { outcome: best[0], ev: best[1] } : undefined;
    let marketWarning: string | undefined;
    if (best) {
      const modelProb = prediction.probabilities[best[0]];
      const impliedProb = 1 / (prices[best[0]] as number);
      if (Math.abs(modelProb - impliedProb) > 0.1) {
        marketWarning = `Alarma modelo/mercado: el modelo da ${(modelProb * 100).toFixed(1)}% y la cuota implica ${(impliedProb * 100).toFixed(1)}% en ese resultado. Diferencia >10 puntos: no apostar hasta explicarla con datos (bajas, descanso, contexto).`;
        bestValue = undefined;
      }
    }
    prediction = { ...prediction, expectedValues, bestValue, marketWarning };
  }
  return {
    ...match,
    odds: { home, draw, away, provider: odds.provider?.displayName || odds.provider?.name || "ESPN" },
    prediction,
  };
}

// --- fútbol ---
interface TableRow {
  teamId: string;
  played: number;
  points: number;
  goalDiff: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  rank: number;
}

const statValue = (entry: any, name: string): number => {
  const stat = entry?.stats?.find((s: any) => s.name === name);
  return typeof stat?.value === "number" ? stat.value : 0;
};

export async function fetchEspnStandings(league: KairoLeague): Promise<TableRow[]> {
  const data = await cachedJson(`${ESPN_STANDINGS}/soccer/${league.espn}/standings`, 30 * 60_000);
  const rows: TableRow[] = [];
  for (const child of data?.children ?? []) {
    for (const entry of child?.standings?.entries ?? []) {
      rows.push({
        teamId: String(entry.team?.id ?? ""),
        played: statValue(entry, "gamesPlayed"),
        points: statValue(entry, "points"),
        goalDiff: statValue(entry, "pointDifferential"),
        wins: statValue(entry, "wins"),
        draws: statValue(entry, "ties"),
        losses: statValue(entry, "losses"),
        goalsFor: statValue(entry, "pointsFor"),
        goalsAgainst: statValue(entry, "pointsAgainst"),
        rank: statValue(entry, "rank"),
      });
    }
  }
  return rows;
}

/**
 * Modelo v1 (referencia para backtest): solo clasificación actual.
 * El v2 de abajo es el que usa la app.
 */
export function footballPredictionV1(homeName: string, awayName: string, home?: TableRow, away?: TableRow): Prediction | undefined {
  if (!home || !away || home.played <= 0 || away.played <= 0) return undefined;
  const strength = (row: TableRow) => row.points / row.played + 0.18 * (row.goalDiff / row.played);
  const diff = strength(home) - strength(away) + 0.32;
  const [h, d, a] = softmax([diff * 0.65, -0.25 - Math.abs(diff) * 0.15, -diff * 0.65]);
  const probabilities = { home: round4(h), draw: round4(d), away: round4(a) };
  const entries = Object.entries(probabilities) as Array<["home" | "draw" | "away", number]>;
  const [pick, confidence] = entries.sort((x, y) => y[1] - x[1])[0];
  const labels = { home: homeName, draw: "Empate", away: awayName };
  return {
    market: "1X2",
    probabilities,
    pick,
    pickLabel: labels[pick],
    confidence: round4(confidence),
    basis: `Clasificación actual: ${homeName} ${home.points} pts en ${home.played} partidos; ${awayName} ${away.points} pts en ${away.played}. Ventaja local incluida.`,
    model: "kairo-football-v1",
  };
}

/** Resultado previo de un equipo, para forma/descanso sin fuga de futuro. */
export interface PastResult {
  date: string; // ISO
  goalsFor: number;
  goalsAgainst: number;
  venue: "home" | "away";
}

export interface TeamRecent {
  form: string; // últimos 5, del más reciente al más antiguo: W/D/L
  wins: number;
  draws: number;
  losses: number;
  games: number;
  ppg: number;
  gdPerGame: number;
  venueGames: number;
  venuePpg?: number;
  venueGdPerGame?: number;
  restDays?: number;
  gamesLast14: number;
}

/** Resume los últimos 5 resultados anteriores al partido (forma, sede, descanso). */
export function summarizeRecent(results: PastResult[], matchIso: string, venue: "home" | "away"): TeamRecent | undefined {
  const matchTime = new Date(matchIso).getTime();
  const past = results
    .filter((r) => new Date(r.date).getTime() < matchTime)
    .sort((a, b) => b.date.localeCompare(a.date));
  if (past.length === 0) return undefined;
  const last5 = past.slice(0, 5);
  const points = (r: PastResult) => (r.goalsFor > r.goalsAgainst ? 3 : r.goalsFor === r.goalsAgainst ? 1 : 0);
  const venueResults = past.filter((r) => r.venue === venue).slice(0, 5);
  return {
    form: last5.map((r) => (r.goalsFor > r.goalsAgainst ? "W" : r.goalsFor === r.goalsAgainst ? "D" : "L")).join(""),
    wins: last5.filter((r) => r.goalsFor > r.goalsAgainst).length,
    draws: last5.filter((r) => r.goalsFor === r.goalsAgainst).length,
    losses: last5.filter((r) => r.goalsFor < r.goalsAgainst).length,
    games: last5.length,
    ppg: last5.reduce((sum, r) => sum + points(r), 0) / last5.length,
    gdPerGame: last5.reduce((sum, r) => sum + (r.goalsFor - r.goalsAgainst), 0) / last5.length,
    venueGames: venueResults.length,
    venuePpg: venueResults.length >= 3 ? venueResults.reduce((sum, r) => sum + points(r), 0) / venueResults.length : undefined,
    venueGdPerGame:
      venueResults.length >= 3
        ? venueResults.reduce((sum, r) => sum + (r.goalsFor - r.goalsAgainst), 0) / venueResults.length
        : undefined,
    restDays: Math.floor((matchTime - new Date(past[0].date).getTime()) / 86_400_000),
    gamesLast14: past.filter((r) => matchTime - new Date(r.date).getTime() <= 14 * 86_400_000).length,
  };
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/**
 * Modelo fútbol v2: clasificación (75%) + forma últimos 5 con sede (25%),
 * ventaja local y peso del empate por liga, y ajuste por descanso y
 * congestión (partidos en 14 días). Sin cuotas para estimar; la
 * calibración por liga encoge la confianza si el registro lo pide.
 */
export function footballPredictionV2(input: {
  homeName: string;
  awayName: string;
  league: KairoLeague;
  home?: TableRow;
  away?: TableRow;
  homeRecent?: TeamRecent;
  awayRecent?: TeamRecent;
}): Prediction | undefined {
  const { homeName, awayName, league, home, away, homeRecent, awayRecent } = input;
  if (!home || !away || home.played <= 0 || away.played <= 0) return undefined;
  const seasonStrength = (row: TableRow) => row.points / row.played + 0.18 * (row.goalDiff / row.played);
  const formStrength = (recent?: TeamRecent): number | null => {
    if (!recent || recent.games === 0) return null;
    const overall = recent.ppg + 0.18 * recent.gdPerGame;
    if (recent.venuePpg === undefined || recent.venueGdPerGame === undefined) return overall;
    return 0.6 * overall + 0.4 * (recent.venuePpg + 0.18 * recent.venueGdPerGame);
  };
  const blended = (row: TableRow, recent?: TeamRecent): number => {
    const form = formStrength(recent);
    return form === null ? seasonStrength(row) : 0.75 * seasonStrength(row) + 0.25 * form;
  };
  let diff = blended(home, homeRecent) - blended(away, awayRecent) + league.homeAdv;
  const notes: string[] = [];
  if (homeRecent?.restDays !== undefined && awayRecent?.restDays !== undefined) {
    diff += clamp(homeRecent.restDays - awayRecent.restDays, -4, 4) * 0.01;
    notes.push(`descanso ${homeRecent.restDays} vs ${awayRecent.restDays} días`);
  }
  if (homeRecent && awayRecent) {
    diff -= clamp(homeRecent.gamesLast14 - awayRecent.gamesLast14, -2, 2) * 0.015;
    notes.push(`forma ${homeRecent.form || "-"} vs ${awayRecent.form || "-"}`);
  }
  const [h, d, a] = softmax([diff * 0.58, league.drawBase - Math.abs(diff) * 0.15, -diff * 0.58]);
  const raw = { home: round4(h), draw: round4(d), away: round4(a) };
  const { probabilities, shrinkage } = applyCalibration(raw, league.code);
  const entries = Object.entries(probabilities) as Array<["home" | "draw" | "away", number]>;
  const [pick, confidence] = entries.sort((x, y) => y[1] - x[1])[0];
  const labels = { home: homeName, draw: "Empate", away: awayName };
  return {
    market: "1X2",
    probabilities,
    pick,
    pickLabel: labels[pick],
    confidence: round4(confidence),
    basis:
      `Clasificación: ${homeName} ${home.points} pts/${home.played} partidos, ${awayName} ${away.points}/${away.played}. ` +
      (notes.length ? `Forma y descanso: ${notes.join("; ")}. ` : "Sin forma reciente en la fuente. ") +
      `Ventaja local y empate según parámetros de ${league.name}` +
      (shrinkage > 0 ? `; confianza encogida ${(shrinkage * 100).toFixed(0)}% por calibración de la liga.` : "."),
    model: "kairo-football-v2",
  };
}

/** Calendario del equipo en la liga: resultados previos para forma/descanso. */
async function fetchTeamResults(leagueEspn: string, teamId: string): Promise<PastResult[]> {
  const data = await cachedJson(`${ESPN}/soccer/${leagueEspn}/teams/${teamId}/schedule`, 30 * 60_000);
  const results: PastResult[] = [];
  for (const event of data?.events ?? []) {
    const competition = event?.competitions?.[0];
    if (!competition?.status?.type?.completed || !event?.date) continue;
    const mine = competition.competitors?.find((c: any) => String(c.team?.id) === String(teamId));
    const rival = competition.competitors?.find((c: any) => String(c.team?.id) !== String(teamId));
    const gf = typeof mine?.score === "object" ? mine.score.value : Number(mine?.score);
    const ga = typeof rival?.score === "object" ? rival.score.value : Number(rival?.score);
    if (!mine || !rival || Number.isNaN(gf) || Number.isNaN(ga)) continue;
    results.push({ date: event.date, goalsFor: gf, goalsAgainst: ga, venue: mine.homeAway === "home" ? "home" : "away" });
  }
  return results;
}

function statusOf(event: any): { status: string; statusShort: string } {
  const type = event?.status?.type ?? {};
  const name = String(type.name ?? "");
  if (/POSTPONED/.test(name)) return { status: "suspended", statusShort: "PST" };
  if (/CANCELLED|CANCELED/.test(name)) return { status: "suspended", statusShort: "CANC" };
  if (/SUSPENDED|DELAYED/.test(name)) return { status: "suspended", statusShort: "SUSP" };
  if (type.state === "in") return { status: "live", statusShort: /HALFTIME/.test(name) ? "HT" : "LIVE" };
  if (type.state === "post" || type.completed) return { status: "finished", statusShort: "FT" };
  return { status: "scheduled", statusShort: "NS" };
}

function normalizeFootballEvent(event: any, league: KairoLeague, table: TableRow[], recentByTeam: Map<string, PastResult[]>): Match | null {
  const competition = event?.competitions?.[0];
  const competitors = competition?.competitors ?? [];
  const home = competitors.find((c: any) => c.homeAway === "home") ?? competitors[0];
  const away = competitors.find((c: any) => c.homeAway === "away") ?? competitors[1];
  if (!home?.team || !away?.team || !event?.date) return null;
  const { status, statusShort } = statusOf(event);
  const homeRow = table.find((r) => r.teamId === String(home.team.id));
  const awayRow = table.find((r) => r.teamId === String(away.team.id));
  const homeRecent = summarizeRecent(recentByTeam.get(String(home.team.id)) ?? [], event.date, "home");
  const awayRecent = summarizeRecent(recentByTeam.get(String(away.team.id)) ?? [], event.date, "away");
  const match: Match = {
    id: `espn-${league.code}-${event.id}`,
    homeTeam: home.team.displayName,
    awayTeam: away.team.displayName,
    homeTeamId: home.team.id,
    awayTeamId: away.team.id,
    homeLogo: home.team.logo,
    awayLogo: away.team.logo,
    date: madridDate(event.date),
    time: madridTime(event.date),
    stadium: competition?.venue?.fullName,
    league: league.name,
    competitionCode: league.code,
    country: league.country,
    sport: "football",
    status,
    statusShort,
    score: status === "scheduled" ? "" : `${home.score ?? 0} - ${away.score ?? 0}`,
    briefStatus: status === "live" ? event.status?.displayClock : event.status?.type?.description,
    homeForm: homeRecent?.form,
    awayForm: awayRecent?.form,
    prediction: footballPredictionV2({
      homeName: home.team.displayName,
      awayName: away.team.displayName,
      league,
      home: homeRow,
      away: awayRow,
      homeRecent,
      awayRecent,
    }),
  };
  return attachOdds(match, competition);
}

async function footballFromEspn(date: string, query?: string): Promise<MatchResponse> {
  const warnings: string[] = [];
  const onlyLeague = resolveLeague(query);
  const scanner = /^(barro|radar|escaner|escáner|todas|scanner)$/i.test((query ?? "").trim());
  const leagues = onlyLeague ? [onlyLeague] : KAIRO_LEAGUES;
  // La jornada en hora de Madrid puede caer en la fecha anterior de la
  // fuente (partidos de madrugada): se piden dos fechas y se filtra.
  const dates = [shiftDate(date, -1), date];

  const boardJobs = leagues.flatMap((league) =>
    (league.tier === "barro" ? [date] : dates).map((d) => ({ league, d })),
  );
  const boards = await mapLimit(boardJobs, 12, async ({ league, d }) => ({
    league,
    data: await cachedJson(`${ESPN}/soccer/${league.espn}/scoreboard?dates=${compact(d)}`),
  }));

  const eventsByLeague = new Map<string, { league: KairoLeague; events: any[] }>();
  let failures = 0;
  for (const board of boards) {
    if (board.status === "rejected") {
      failures += 1;
      continue;
    }
    const { league, data } = board.value;
    const entry = eventsByLeague.get(league.code) ?? { league, events: [] };
    for (const event of data?.events ?? []) {
      if (event?.date && madridDate(event.date) === date && !entry.events.some((e) => e.id === event.id)) {
        entry.events.push(event);
      }
    }
    eventsByLeague.set(league.code, entry);
  }
  if (failures === boards.length) {
    throw new Error("No se pudo contactar con la fuente de datos (ESPN) ni por el host alternativo. Si abriste la app dentro de un visor que bloquea internet, descárgala y ábrela con Chrome (Añadir a pantalla de inicio). Revisa tu conexión e inténtalo de nuevo.");
  }

  const withMatches = [...eventsByLeague.values()].filter((e) => e.events.length > 0);
  const matches: Match[] = [];
  for (const { league, events } of withMatches) {
    let table: TableRow[] = [];
    try {
      table = await fetchEspnStandings(league);
    } catch {
      warnings.push(`Clasificación de ${league.name} no disponible ahora: esos partidos van sin pronóstico.`);
    }
    // Forma/descanso por equipo (calendario de la liga), en paralelo y con caché.
    const teamIds = [
      ...new Set(
        events.flatMap((event) =>
          (event?.competitions?.[0]?.competitors ?? []).map((c: any) => String(c.team?.id ?? "")).filter(Boolean),
        ),
      ),
    ];
    const recentByTeam = new Map<string, PastResult[]>();
    const recentResults = await mapLimit(teamIds, 8, (id) => fetchTeamResults(league.espn, id));
    recentResults.forEach((result, index) => {
      if (result.status === "fulfilled") recentByTeam.set(teamIds[index], result.value);
    });
    if (recentResults.some((r) => r.status === "rejected")) {
      warnings.push(`Forma reciente de algún equipo de ${league.name} no disponible: esos pronósticos usan solo clasificación.`);
    }
    for (const event of events) {
      const match = normalizeFootballEvent(event, league, table, recentByTeam);
      if (match) matches.push(match);
    }
  }

  let result = matches;
  if (query?.trim() && !onlyLeague && !scanner) {
    const q = normalize(query);
    result = matches.filter((m) => normalize(m.homeTeam).includes(q) || normalize(m.awayTeam).includes(q));
    if (result.length === 0) {
      warnings.push(
        `Sin partidos de «${query}» el ${date} en las ligas cubiertas. Prueba con otra fecha, el nombre de una liga o «barro» para el escáner completo.`,
      );
    }
  }
  if (result.length === 0 && !query?.trim()) {
    warnings.push(`Sin partidos el ${date} en las ligas cubiertas. Prueba con otra fecha: la jornada real aparece en cuanto la fuente la publica.`);
  }
  if (result.some((m) => m.odds)) {
    warnings.push("Cuotas de referencia de la fuente (DraftKings, EE. UU.): pueden no estar en casas españolas. Compara antes de apostar.");
  }
  return {
    groups: groupMatches(result),
    sources: [{ web: { title: "ESPN", uri: "https://www.espn.com/soccer/" } }],
    warnings,
  };
}

// --- NBA ---
function parseRecord(summary?: string): { wins: number; losses: number } | null {
  const match = String(summary ?? "").match(/^(\d+)-(\d+)$/);
  return match ? { wins: Number(match[1]), losses: Number(match[2]) } : null;
}

/** Modelo NBA v1 (referencia): solo balance de temporada. */
export function basketballPredictionV1(homeName: string, awayName: string, home: any, away: any): Prediction | undefined {
  const homeRecord = parseRecord(home?.records?.find((r: any) => r.type === "total")?.summary ?? home?.records?.[0]?.summary);
  const awayRecord = parseRecord(away?.records?.find((r: any) => r.type === "total")?.summary ?? away?.records?.[0]?.summary);
  if (!homeRecord || !awayRecord) return undefined;
  const homeGames = homeRecord.wins + homeRecord.losses;
  const awayGames = awayRecord.wins + awayRecord.losses;
  if (homeGames === 0 || awayGames === 0) return undefined;
  const homeRate = (homeRecord.wins + 2) / (homeGames + 4);
  const awayRate = (awayRecord.wins + 2) / (awayGames + 4);
  const logit = 0.12 + 2.4 * (homeRate - awayRate);
  const homeProb = 1 / (1 + Math.exp(-logit));
  const probabilities = { home: round4(homeProb), away: round4(1 - homeProb) };
  const pick = homeProb >= 0.5 ? "home" : "away";
  return {
    market: "Ganador",
    probabilities,
    pick,
    pickLabel: pick === "home" ? homeName : awayName,
    confidence: round4(Math.max(homeProb, 1 - homeProb)),
    basis: `Balance de temporada: ${homeName} ${homeRecord.wins}-${homeRecord.losses}; ${awayName} ${awayRecord.wins}-${awayRecord.losses}. Ventaja local incluida. Sin checklist de bajas/descanso no hay pick NBA.`,
    model: "kairo-nba-v1",
  };
}

export interface NbaRecent {
  wins: number;
  losses: number;
  games: number;
  pointDiffAvg: number;
  restDays?: number;
  backToBack: boolean;
  gamesLast7: number;
  awayStreak: number; // partidos seguidos fuera hasta hoy (incluye este si es visitante)
}

/** Resume los últimos 10 partidos NBA anteriores: forma, diferencial, descanso, gira. */
export function summarizeNbaRecent(results: PastResult[], matchIso: string, venue: "home" | "away"): NbaRecent | undefined {
  const matchTime = new Date(matchIso).getTime();
  const past = results
    .filter((r) => new Date(r.date).getTime() < matchTime)
    .sort((a, b) => b.date.localeCompare(a.date));
  if (past.length === 0) return undefined;
  const last10 = past.slice(0, 10);
  const restDays = Math.floor((matchTime - new Date(past[0].date).getTime()) / 86_400_000);
  let awayStreak = venue === "away" ? 1 : 0;
  if (venue === "away") {
    for (const r of past) {
      if (r.venue === "away") awayStreak += 1;
      else break;
    }
  }
  return {
    wins: last10.filter((r) => r.goalsFor > r.goalsAgainst).length,
    losses: last10.filter((r) => r.goalsFor < r.goalsAgainst).length,
    games: last10.length,
    pointDiffAvg: last10.reduce((sum, r) => sum + (r.goalsFor - r.goalsAgainst), 0) / last10.length,
    restDays,
    backToBack: restDays <= 1,
    gamesLast7: past.filter((r) => matchTime - new Date(r.date).getTime() <= 7 * 86_400_000).length,
    awayStreak,
  };
}

/**
 * Modelo NBA v2: balance de temporada + forma últimos 10 con diferencial
 * medio, descanso/back-to-back, congestión semanal y gira del visitante.
 * Las bajas siguen sin estar en la fuente: sin checklist no hay pick.
 */
export function basketballPredictionV2(input: {
  homeName: string;
  awayName: string;
  home: any;
  away: any;
  homeRecent?: NbaRecent;
  awayRecent?: NbaRecent;
}): Prediction | undefined {
  const { homeName, awayName, home, away, homeRecent, awayRecent } = input;
  const homeRecord = parseRecord(home?.records?.find((r: any) => r.type === "total")?.summary ?? home?.records?.[0]?.summary);
  const awayRecord = parseRecord(away?.records?.find((r: any) => r.type === "total")?.summary ?? away?.records?.[0]?.summary);
  if (!homeRecord || !awayRecord) return undefined;
  const homeGames = homeRecord.wins + homeRecord.losses;
  const awayGames = awayRecord.wins + awayRecord.losses;
  if (homeGames === 0 || awayGames === 0) return undefined;
  const homeRate = (homeRecord.wins + 2) / (homeGames + 4);
  const awayRate = (awayRecord.wins + 2) / (awayGames + 4);
  let logit = 0.18 + 1.7 * (homeRate - awayRate);
  const notes: string[] = [];
  if (homeRecent && awayRecent) {
    const homeFormRate = (homeRecent.wins + 1) / (homeRecent.games + 2);
    const awayFormRate = (awayRecent.wins + 1) / (awayRecent.games + 2);
    logit += 0.4 * (homeFormRate - awayFormRate);
    logit += 0.008 * clamp(homeRecent.pointDiffAvg - awayRecent.pointDiffAvg, -12, 12);
    if (homeRecent.backToBack) logit -= 0.12;
    if (awayRecent.backToBack) logit += 0.12;
    if (homeRecent.restDays !== undefined && awayRecent.restDays !== undefined) {
      logit += clamp(homeRecent.restDays - awayRecent.restDays, -3, 3) * 0.025;
    }
    logit -= clamp(homeRecent.gamesLast7 - awayRecent.gamesLast7, -2, 2) * 0.03;
    if (awayRecent.awayStreak >= 3) logit += 0.05;
    notes.push(
      `últimos 10: ${homeName} ${homeRecent.wins}-${homeRecent.losses} (${homeRecent.pointDiffAvg >= 0 ? "+" : ""}${homeRecent.pointDiffAvg.toFixed(1)} pts/partido), ` +
        `${awayName} ${awayRecent.wins}-${awayRecent.losses} (${awayRecent.pointDiffAvg >= 0 ? "+" : ""}${awayRecent.pointDiffAvg.toFixed(1)})`,
      `descanso ${homeRecent.restDays ?? "-"} vs ${awayRecent.restDays ?? "-"} días` +
        (homeRecent.backToBack || awayRecent.backToBack
          ? `, back-to-back de ${homeRecent.backToBack ? homeName : awayName}`
          : "") +
        (awayRecent.awayStreak >= 3 ? `, ${awayName} en gira (${awayRecent.awayStreak} seguidos fuera)` : ""),
    );
  }
  const homeProb = 1 / (1 + Math.exp(-logit));
  const raw = { home: round4(homeProb), away: round4(1 - homeProb) };
  const { probabilities, shrinkage } = applyCalibration(raw, "NBA");
  const pick = probabilities.home >= probabilities.away ? "home" : "away";
  return {
    market: "Ganador",
    probabilities,
    pick,
    pickLabel: pick === "home" ? homeName : awayName,
    confidence: round4(Math.max(probabilities.home, probabilities.away)),
    basis:
      `Balance: ${homeName} ${homeRecord.wins}-${homeRecord.losses}, ${awayName} ${awayRecord.wins}-${awayRecord.losses}. ` +
      (notes.length ? `Forma y descanso: ${notes.join("; ")}. ` : "Sin forma reciente en la fuente. ") +
      "Ventaja local incluida" +
      (shrinkage > 0 ? `; confianza encogida ${(shrinkage * 100).toFixed(0)}% por calibración NBA. ` : ". ") +
      "Sin checklist de bajas no hay pick NBA.",
    model: "kairo-nba-v2",
  };
}

/** Calendario NBA del equipo: resultados previos para forma/descanso. */
async function fetchNbaTeamResults(teamId: string): Promise<PastResult[]> {
  const data = await cachedJson(`${ESPN}/basketball/nba/teams/${teamId}/schedule`, 30 * 60_000);
  const results: PastResult[] = [];
  for (const event of data?.events ?? []) {
    const competition = event?.competitions?.[0];
    if (!competition?.status?.type?.completed || !event?.date) continue;
    const mine = competition.competitors?.find((c: any) => String(c.team?.id) === String(teamId));
    const rival = competition.competitors?.find((c: any) => String(c.team?.id) !== String(teamId));
    const gf = typeof mine?.score === "object" ? mine.score.value : Number(mine?.score);
    const ga = typeof rival?.score === "object" ? rival.score.value : Number(rival?.score);
    if (!mine || !rival || Number.isNaN(gf) || Number.isNaN(ga)) continue;
    results.push({ date: event.date, goalsFor: gf, goalsAgainst: ga, venue: mine.homeAway === "home" ? "home" : "away" });
  }
  return results;
}

async function basketballFromEspn(date: string, query?: string): Promise<MatchResponse> {
  const warnings: string[] = [];
  // La noche NBA en Madrid es la tarde/noche anterior en EE. UU.
  const dates = [shiftDate(date, -1), date];
  const boards = await Promise.allSettled(
    dates.map((d) => cachedJson(`${ESPN}/basketball/nba/scoreboard?dates=${compact(d)}`)),
  );
  if (boards.every((b) => b.status === "rejected")) {
    throw new Error("No se pudo contactar con la fuente de datos (ESPN) ni por el host alternativo. Si abriste la app dentro de un visor que bloquea internet, descárgala y ábrela con Chrome (Añadir a pantalla de inicio). Revisa tu conexión e inténtalo de nuevo.");
  }
  const seen = new Set<string>();
  const events: any[] = [];
  for (const board of boards) {
    if (board.status !== "fulfilled") continue;
    for (const event of board.value?.events ?? []) {
      if (!event?.date || madridDate(event.date) !== date || seen.has(String(event.id))) continue;
      seen.add(String(event.id));
      events.push(event);
    }
  }
  // Forma/descanso por equipo (calendario NBA), en paralelo y con caché.
  const teamIds = [
    ...new Set(
      events.flatMap((event) =>
        (event?.competitions?.[0]?.competitors ?? []).map((c: any) => String(c.team?.id ?? "")).filter(Boolean),
      ),
    ),
  ];
  const recentByTeam = new Map<string, PastResult[]>();
  const recentResults = await mapLimit(teamIds, 8, (id) => fetchNbaTeamResults(id));
  recentResults.forEach((result, index) => {
    if (result.status === "fulfilled") recentByTeam.set(teamIds[index], result.value);
  });
  if (recentResults.some((r) => r.status === "rejected")) {
    warnings.push("Forma reciente de algún equipo NBA no disponible: esos pronósticos usan solo el balance.");
  }
  const matches: Match[] = [];
  for (const event of events) {
    {
      const competition = event.competitions?.[0];
      const competitors = competition?.competitors ?? [];
      const home = competitors.find((c: any) => c.homeAway === "home") ?? competitors[0];
      const away = competitors.find((c: any) => c.homeAway === "away") ?? competitors[1];
      if (!home?.team || !away?.team) continue;
      const { status, statusShort } = statusOf(event);
      const match: Match = {
        id: `espn-nba-${event.id}`,
        homeTeam: home.team.displayName,
        awayTeam: away.team.displayName,
        homeTeamId: home.team.id,
        awayTeamId: away.team.id,
        homeLogo: home.team.logo,
        awayLogo: away.team.logo,
        date: madridDate(event.date),
        time: madridTime(event.date),
        stadium: competition?.venue?.fullName,
        league: "NBA",
        competitionCode: "NBA",
        country: "Estados Unidos",
        sport: "basketball",
        status,
        statusShort,
        score: status === "scheduled" ? "" : `${home.score ?? 0} - ${away.score ?? 0}`,
        briefStatus: status === "live" ? event.status?.displayClock : event.status?.type?.description,
        prediction: basketballPredictionV2({
          homeName: home.team.displayName,
          awayName: away.team.displayName,
          home,
          away,
          homeRecent: summarizeNbaRecent(recentByTeam.get(String(home.team.id)) ?? [], event.date, "home"),
          awayRecent: summarizeNbaRecent(recentByTeam.get(String(away.team.id)) ?? [], event.date, "away"),
        }),
      };
      matches.push(attachOdds(match, competition));
    }
  }

  let result = matches;
  if (query?.trim() && !/nba/i.test(query)) {
    const q = normalize(query);
    result = matches.filter((m) => normalize(m.homeTeam).includes(q) || normalize(m.awayTeam).includes(q));
    if (result.length === 0) warnings.push(`Sin partidos NBA de «${query}» el ${date} (hora de Madrid). En baloncesto la fuente cubre la NBA.`);
  }
  if (result.length === 0 && !query?.trim()) {
    warnings.push(`Sin partidos NBA el ${date} en hora de Madrid. La noche NBA suele caer de madrugada: prueba la fecha siguiente.`);
  }
  if (result.some((m) => m.odds)) {
    warnings.push("Cuotas de referencia de la fuente (DraftKings, EE. UU.): pueden no estar en casas españolas. Compara antes de apostar.");
  }
  return {
    groups: groupMatches(result),
    sources: [{ web: { title: "ESPN", uri: "https://www.espn.com/nba/" } }],
    warnings,
  };
}

function groupMatches(matches: Match[]): MatchGroup[] {
  const groups = new Map<string, MatchGroup>();
  for (const match of matches) {
    const key = `${match.country}-${match.league}`;
    if (!groups.has(key)) groups.set(key, { country: match.country, league: match.league, matches: [] });
    groups.get(key)!.matches.push(match);
  }
  for (const group of groups.values()) group.matches.sort((a, b) => a.time.localeCompare(b.time));
  return [...groups.values()];
}

// --- servidor Kairo propio (opción avanzada) ---
async function fromOwnServer(base: string, params: SearchParams): Promise<MatchResponse> {
  const query = new URLSearchParams({ sport: params.sport, date: params.date });
  if (params.query?.trim()) query.set("query", params.query.trim());
  const response = await fetch(`${base}/api/matches?${query.toString()}`);
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || !Array.isArray(data.groups)) {
    throw new Error(data?.error || `El servidor Kairo respondió HTTP ${response.status}.`);
  }
  return data;
}

const LAST_GOOD_KEY = "kairo_last_jornada_v1";

export async function fetchMatches(params: SearchParams): Promise<MatchResponse> {
  let response: MatchResponse;
  try {
    response = await fetchMatchesRaw(params);
    try {
      const store = JSON.parse(localStorage.getItem(LAST_GOOD_KEY) ?? "{}");
      store[`${params.sport}|${params.date}|${params.query ?? ""}`] = {
        savedAt: new Date().toISOString(),
        response,
      };
      localStorage.setItem(LAST_GOOD_KEY, JSON.stringify(store));
    } catch { /* sin almacenamiento: no pasa nada */ }
  } catch (error) {
    try {
      const store = JSON.parse(localStorage.getItem(LAST_GOOD_KEY) ?? "{}");
      const saved = store[`${params.sport}|${params.date}|${params.query ?? ""}`];
      if (saved?.response) {
        saved.response.warnings = [
          `Sin conexión con la fuente ahora: se muestra la última jornada guardada en este dispositivo (${saved.savedAt}). Puede estar desactualizada.`,
          ...(saved.response.warnings ?? []),
        ];
        return saved.response;
      }
    } catch { /* sigue la jornada incrustada */ }
    const embedded = SNAPSHOT[`${params.sport}|${params.date}`];
    if (embedded) {
      const copy: MatchResponse = JSON.parse(JSON.stringify(embedded));
      const query = (params.query ?? "").trim().toLowerCase();
      const scanner = /^(barro|radar|escaner|escáner|todas|scanner)$/.test(query);
      if (query && !scanner) {
        copy.groups = copy.groups.filter(
          (g) => g.league.toLowerCase().includes(query) || g.country.toLowerCase().includes(query),
        );
      }
      const when = new Date(SNAPSHOT_GENERATED_AT).toLocaleString("es-ES", {
        timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit",
        hour: "2-digit", minute: "2-digit",
      });
      copy.warnings = [
        `Estás viendo la jornada guardada dentro de la app (copia del ${when}) porque este visor no deja cargar datos en directo. Para marcadores en vivo, abre la app con Chrome y añádela a pantalla de inicio.`,
        ...(copy.warnings ?? []),
      ];
      return copy;
    }
    throw error;
  }
  // Registro de calibración: guarda el pronóstico previo y cierra terminados.
  try {
    recordAndSettle(response.groups.flatMap((g) => g.matches));
  } catch {
    // La calibración nunca debe romper la jornada.
  }
  return response;
}

async function fetchMatchesRaw(params: SearchParams): Promise<MatchResponse> {
  const base = serverBase();
  if (base) {
    try {
      return await fromOwnServer(base, params);
    } catch (error) {
      const fallback = params.sport === "basketball"
        ? await basketballFromEspn(params.date, params.query)
        : await footballFromEspn(params.date, params.query);
      fallback.warnings = [
        `Tu servidor Kairo no respondió (${error instanceof Error ? error.message : "error"}); se muestra la jornada real de la fuente pública integrada.`,
        ...(fallback.warnings ?? []),
      ];
      return fallback;
    }
  }
  return params.sport === "basketball"
    ? basketballFromEspn(params.date, params.query)
    : footballFromEspn(params.date, params.query);
}

export async function fetchBasketballMatchesOnly(params: SearchParams): Promise<MatchResponse> {
  return fetchMatches({ ...params, sport: "basketball" });
}

export async function fetchLeagueMatchCounts(date: string, sport: Sport, _lang: Language): Promise<Record<string, number>> {
  const data = await fetchMatches({ date, sport, lang: _lang });
  const counts: Record<string, number> = {};
  for (const group of data.groups) counts[group.league] = group.matches.length;
  return counts;
}

const pct = (value?: number): string => (value === undefined ? "—" : `${(value * 100).toFixed(1)}%`);
const evText = (value?: number): string => (value === undefined ? "sin cuota" : `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}% EV`);

/**
 * Informe determinista del motor Kairo. No inventa datos: si no hay
 * pronóstico o cuota, lo dice. Gemini queda solo para texto/imagen opcional.
 */
export async function getMatchInsight(
  match: Match,
  type: "analysis" | "picks" | "summary" | "combined" | "lineups" | "h2h" | "standings",
  _lang: Language,
): Promise<string> {
  if (type === "lineups") return "Alineaciones no disponibles en la fuente actual. No se muestran datos inventados.";
  if (type === "h2h") return "Historial directo no disponible en la fuente actual. El pronóstico usa clasificación o balance de temporada, según el deporte.";
  if (type === "standings") return "Usa la pestaña de clasificación: sale de la misma fuente que la jornada cuando la competición está cubierta.";
  if (type === "combined") {
    return "Combinada del mismo partido no generada: el motor actual solo estima el mercado principal y no inventa cuotas de mercados secundarios.";
  }

  const prediction = match.prediction;
  if (!prediction) {
    return `Sin pronóstico para ${match.homeTeam} vs ${match.awayTeam}: la fuente no devolvió clasificación o balance suficiente. Partido real confirmado en ${match.league}; no se rellena con datos inventados.`;
  }

  const probabilities = Object.entries(prediction.probabilities)
    .map(([key, value]) => {
      const label = key === "home" ? match.homeTeam : key === "away" ? match.awayTeam : "Empate";
      const odds = match.odds?.[key as "home" | "draw" | "away"];
      return `- ${label}: ${pct(value)}${odds ? ` · cuota de referencia ${odds.toFixed(2)} · ${evText(prediction.expectedValues?.[key])}` : " · sin cuota"}`;
    })
    .join("\n");

  const valueLine = prediction.marketWarning
    ? `\n⚠️ ${prediction.marketWarning}`
    : prediction.bestValue
      ? `\nMejor valor contra la cuota de referencia: ${prediction.bestValue.outcome} con ${evText(prediction.bestValue.ev)}. Valor positivo no garantiza acierto y la cuota puede no estar en tu casa.`
      : "\nSin cuota disponible o sin valor calculable: no se afirma ventaja contra el mercado.";

  const gateLine = prediction.confidence >= 0.8
    ? "\nSupera el umbral ≥80% del modelo: aun así exige checklist completa (bajas, descanso, contexto) y cuota que compense antes de ser pick Kairo."
    : "\nNo llega al umbral ≥80% de Kairo: es información del modelo, no un pick. Hoy no forzamos.";

  if (type === "picks") {
    return `[PICK_START]\n🎯 **CONFIANZA:** ${pct(prediction.confidence)}\n⚡ **MERCADO:** ${prediction.market}\n🏆 **SELECCIÓN:** ${prediction.pickLabel}\n💡 **BASE:** ${prediction.basis}\n[PICK_END]\n\nProbabilidades del modelo:\n${probabilities}${valueLine}${gateLine}\n\n+18 · Juega con responsabilidad. Ningún pronóstico es seguro.`;
  }

  return `${match.homeTeam} vs ${match.awayTeam} (${match.league})\n\nProbabilidades del modelo ${prediction.model}:\n${probabilities}\n\nSelección principal: ${prediction.pickLabel} (${pct(prediction.confidence)}).\nBase: ${prediction.basis}${valueLine}${gateLine}\n\n+18 · Juega con responsabilidad. Ningún pronóstico es seguro.`;
}
