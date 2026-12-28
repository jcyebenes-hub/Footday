import type { Match, MatchGroup, Prediction } from "../types";

export interface Competition {
  code: string;
  name: string;
  country: string;
  oddsKey?: string;
  aliases: string[];
}

/** Competiciones cubiertas por el plan gratuito de football-data.org que usa Kairo. */
export const COMPETITIONS: Competition[] = [
  { code: "PD", name: "LaLiga", country: "España", oddsKey: "soccer_spain_la_liga", aliases: ["laliga", "la liga", "primera division", "primera división", "spain"] },
  { code: "PL", name: "Premier League", country: "Inglaterra", oddsKey: "soccer_epl", aliases: ["premier", "premier league", "epl", "england"] },
  { code: "SA", name: "Serie A", country: "Italia", oddsKey: "soccer_italy_serie_a", aliases: ["serie a", "italy", "italia"] },
  { code: "BL1", name: "Bundesliga", country: "Alemania", oddsKey: "soccer_germany_bundesliga", aliases: ["bundesliga", "germany", "alemania"] },
  { code: "FL1", name: "Ligue 1", country: "Francia", oddsKey: "soccer_france_ligue_one", aliases: ["ligue 1", "france", "francia"] },
  { code: "DED", name: "Eredivisie", country: "Países Bajos", oddsKey: "soccer_netherlands_eredivisie", aliases: ["eredivisie", "netherlands", "holanda"] },
  { code: "PPL", name: "Primeira Liga", country: "Portugal", oddsKey: "soccer_portugal_primeira_liga", aliases: ["primeira", "portugal", "liga portugal"] },
  { code: "ELC", name: "Championship", country: "Inglaterra", oddsKey: "soccer_efl_champ", aliases: ["championship", "efl"] },
  { code: "CL", name: "Champions League", country: "Europa", oddsKey: "soccer_uefa_champs_league", aliases: ["champions", "champions league", "ucl"] },
  { code: "BSA", name: "Brasileirão Série A", country: "Brasil", oddsKey: "soccer_brazil_campeonato", aliases: ["brasileirao", "brasil", "brazil"] },
];

// Sin CL por defecto para respetar 10 llamadas/minuto: 5 partidos + 5 clasificaciones.
export const DEFAULT_COMPETITIONS = ["PD", "PL", "SA", "BL1", "FL1"];
export const NBA_ODDS_KEY = "basketball_nba";

const normalize = (value: string): string =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

export function resolveCompetition(query?: string): Competition | null {
  if (!query?.trim()) return null;
  const q = normalize(query);
  return COMPETITIONS.find((c) => c.code.toLowerCase() === q || normalize(c.name) === q || c.aliases.some((a) => normalize(a) === q || q.includes(normalize(a)))) ?? null;
}

export function competitionByCode(code?: string): Competition | undefined {
  return COMPETITIONS.find((c) => c.code === code);
}

const madridTime = (iso: string): string =>
  new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Madrid" }).format(new Date(iso));

const round4 = (n: number): number => Math.round(n * 10000) / 10000;

function softmax(values: number[]): number[] {
  const max = Math.max(...values);
  const exps = values.map((v) => Math.exp(v - max));
  const total = exps.reduce((a, b) => a + b, 0);
  return exps.map((v) => v / total);
}

interface TableRow {
  position: number;
  team: { id: number; name: string; crest?: string };
  playedGames: number;
  form?: string | null;
  won: number;
  draw: number;
  lost: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
}

function teamStrength(row?: TableRow): number | null {
  if (!row || row.playedGames <= 0) return null;
  const pointsPerGame = row.points / row.playedGames;
  const goalDiffPerGame = row.goalDifference / row.playedGames;
  return pointsPerGame + 0.18 * goalDiffPerGame;
}

/**
 * Modelo transparente v1: fuerza por puntos/partido y diferencia de goles/partido
 * de la clasificación actual, con ventaja local. No usa cuotas para estimar.
 */
export function footballPrediction(match: any, table: TableRow[] = []): Prediction | undefined {
  const homeRow = table.find((r) => r.team.id === match.homeTeam?.id);
  const awayRow = table.find((r) => r.team.id === match.awayTeam?.id);
  const homeStrength = teamStrength(homeRow);
  const awayStrength = teamStrength(awayRow);
  if (homeStrength === null || awayStrength === null) return undefined;

  const diff = homeStrength - awayStrength + 0.32; // ventaja de jugar en casa
  const [home, draw, away] = softmax([diff * 0.65, -0.25 - Math.abs(diff) * 0.15, -diff * 0.65]);
  const probabilities = { home: round4(home), draw: round4(draw), away: round4(away) };
  const entries = Object.entries(probabilities) as Array<["home" | "draw" | "away", number]>;
  const [pick, confidence] = entries.sort((a, b) => b[1] - a[1])[0];
  const labels = { home: match.homeTeam.name, draw: "Empate", away: match.awayTeam.name };
  return {
    market: "1X2",
    probabilities,
    pick,
    pickLabel: labels[pick],
    confidence: round4(confidence),
    basis: `Clasificación actual: ${match.homeTeam.name} ${homeRow!.points} pts en ${homeRow!.playedGames} partidos; ${match.awayTeam.name} ${awayRow!.points} pts en ${awayRow!.playedGames}. Ventaja local incluida.`,
    model: "kairo-football-v1",
  };
}

export function normalizeFootballMatch(raw: any, table: TableRow[] = []): Match {
  const competition = competitionByCode(raw.competition?.code);
  const statusMap: Record<string, string> = {
    SCHEDULED: "scheduled", TIMED: "scheduled", IN_PLAY: "live", PAUSED: "live",
    FINISHED: "finished", POSTPONED: "suspended", SUSPENDED: "suspended", CANCELLED: "suspended",
  };
  const statusShortMap: Record<string, string> = {
    SCHEDULED: "NS", TIMED: "NS", IN_PLAY: "LIVE", PAUSED: "HT", FINISHED: "FT",
    POSTPONED: "PST", SUSPENDED: "SUSP", CANCELLED: "CANC",
  };
  const homeScore = raw.score?.fullTime?.home;
  const awayScore = raw.score?.fullTime?.away;
  return {
    id: `fd-${raw.id}`,
    homeTeam: raw.homeTeam?.name ?? "Local",
    awayTeam: raw.awayTeam?.name ?? "Visitante",
    homeTeamId: raw.homeTeam?.id,
    awayTeamId: raw.awayTeam?.id,
    homeLogo: raw.homeTeam?.crest,
    awayLogo: raw.awayTeam?.crest,
    date: String(raw.utcDate).slice(0, 10),
    time: madridTime(raw.utcDate),
    league: competition?.name ?? raw.competition?.name ?? "Fútbol",
    competitionCode: raw.competition?.code,
    leagueLogo: raw.competition?.emblem,
    country: competition?.country ?? raw.area?.name ?? "",
    sport: "football",
    status: statusMap[raw.status] ?? "scheduled",
    statusShort: statusShortMap[raw.status] ?? "NS",
    score: homeScore === null || homeScore === undefined ? "" : `${homeScore} - ${awayScore}`,
    briefStatus: raw.status,
    prediction: footballPrediction(raw, table),
  };
}

interface RecentStats { wins: number; games: number; pointDiff: number }

function recentStats(teamId: number, games: any[]): RecentStats {
  let wins = 0, played = 0, pointDiff = 0;
  for (const game of games) {
    if (game.status !== "Final") continue;
    const isHome = game.home_team?.id === teamId;
    const isVisitor = game.visitor_team?.id === teamId;
    if (!isHome && !isVisitor) continue;
    const scored = isHome ? game.home_team_score : game.visitor_team_score;
    const conceded = isHome ? game.visitor_team_score : game.home_team_score;
    if (typeof scored !== "number" || typeof conceded !== "number") continue;
    played += 1;
    pointDiff += scored - conceded;
    if (scored > conceded) wins += 1;
  }
  return { wins, games: played, pointDiff: played ? pointDiff / played : 0 };
}

/** Modelo NBA v1: forma de los últimos 14 días con suavizado, diferencial medio y ventaja local. */
export function basketballPrediction(game: any, recentGames: any[] = []): Prediction | undefined {
  const home = recentStats(game.home_team?.id, recentGames);
  const away = recentStats(game.visitor_team?.id, recentGames);
  if (home.games === 0 && away.games === 0) return undefined;
  const homeRate = (home.wins + 2) / (home.games + 4);
  const awayRate = (away.wins + 2) / (away.games + 4);
  const logit = 0.12 + 1.7 * (homeRate - awayRate) + 0.03 * Math.max(-15, Math.min(15, home.pointDiff - away.pointDiff));
  const homeProb = 1 / (1 + Math.exp(-logit));
  const probabilities = { home: round4(homeProb), away: round4(1 - homeProb) };
  const pick = homeProb >= 0.5 ? "home" : "away";
  return {
    market: "Ganador",
    probabilities,
    pick,
    pickLabel: pick === "home" ? game.home_team.full_name : game.visitor_team.full_name,
    confidence: round4(Math.max(homeProb, 1 - homeProb)),
    basis: `Últimos 14 días: ${game.home_team.full_name} ${home.wins}-${home.games - home.wins}; ${game.visitor_team.full_name} ${away.wins}-${away.games - away.wins}. Ventaja local incluida.`,
    model: "kairo-nba-v1",
  };
}

export function normalizeBasketballGame(game: any, recentGames: any[] = []): Match {
  const finished = game.status === "Final";
  const live = !finished && /qtr|half|ot/i.test(String(game.status));
  return {
    id: `nba-${game.id}`,
    homeTeam: game.home_team?.full_name ?? "Local",
    awayTeam: game.visitor_team?.full_name ?? "Visitante",
    homeTeamId: game.home_team?.id,
    awayTeamId: game.visitor_team?.id,
    date: String(game.datetime ?? game.date).slice(0, 10),
    time: game.datetime ? madridTime(game.datetime) : "",
    league: "NBA",
    competitionCode: "NBA",
    country: "Estados Unidos",
    sport: "basketball",
    status: finished ? "finished" : live ? "live" : "scheduled",
    statusShort: finished ? "FT" : live ? "LIVE" : "NS",
    score: finished || live ? `${game.home_team_score} - ${game.visitor_team_score}` : "",
    briefStatus: String(game.status),
    prediction: basketballPrediction(game, recentGames),
  };
}

const STOP_WORDS = new Set(["fc", "cf", "sc", "ac", "club", "de", "the", "ud", "cd", "rcd", "sd"]);
const nameTokens = (name: string): string[] => normalize(name).split(" ").filter((t) => t && !STOP_WORDS.has(t));

export function namesMatch(a: string, b: string): boolean {
  const ta = nameTokens(a), tb = nameTokens(b);
  if (!ta.length || !tb.length) return false;
  const joinedA = ta.join(" "), joinedB = tb.join(" ");
  if (joinedA === joinedB || joinedA.includes(joinedB) || joinedB.includes(joinedA)) return true;
  const shared = ta.filter((t) => tb.includes(t));
  return shared.length >= Math.min(ta.length, tb.length) && shared.some((t) => t.length >= 4);
}

/**
 * Añade la mejor cuota disponible por resultado y el valor esperado
 * EV = probabilidad del modelo × cuota − 1. Sin cuota no se inventa valor.
 */
export function attachOdds(matches: Match[], events: any[]): Match[] {
  if (!Array.isArray(events) || events.length === 0) return matches;
  return matches.map((match) => {
    const event = events.find((e) => namesMatch(e.home_team ?? "", match.homeTeam) && namesMatch(e.away_team ?? "", match.awayTeam));
    if (!event?.bookmakers?.length) return match;
    const best: Record<string, { price: number; provider: string }> = {};
    for (const bookmaker of event.bookmakers) {
      const market = bookmaker.markets?.find((m: any) => m.key === "h2h");
      for (const outcome of market?.outcomes ?? []) {
        const key = outcome.name === "Draw" ? "draw" : namesMatch(outcome.name, match.homeTeam) ? "home" : namesMatch(outcome.name, match.awayTeam) ? "away" : null;
        if (!key || typeof outcome.price !== "number") continue;
        if (!best[key] || outcome.price > best[key].price) best[key] = { price: outcome.price, provider: bookmaker.title };
      }
    }
    if (!best.home && !best.away) return match;
    const odds = {
      home: best.home?.price,
      draw: best.draw?.price,
      away: best.away?.price,
      provider: [...new Set(Object.values(best).map((b) => b.provider))].join(" / "),
    };
    let prediction = match.prediction;
    if (prediction) {
      const expectedValues: Record<string, number> = {};
      for (const [key, probability] of Object.entries(prediction.probabilities)) {
        const price = best[key]?.price;
        if (price) expectedValues[key] = round4(probability * price - 1);
      }
      const bestValueEntry = Object.entries(expectedValues).sort((a, b) => b[1] - a[1])[0];
      prediction = {
        ...prediction,
        expectedValues,
        bestValue: bestValueEntry ? { outcome: bestValueEntry[0], ev: bestValueEntry[1] } : undefined,
      };
    }
    return { ...match, odds, prediction };
  });
}

export function groupMatches(matches: Match[]): MatchGroup[] {
  const groups = new Map<string, MatchGroup>();
  for (const match of matches) {
    const key = `${match.country}-${match.league}`;
    if (!groups.has(key)) groups.set(key, { country: match.country, league: match.league, matches: [] });
    groups.get(key)!.matches.push(match);
  }
  for (const group of groups.values()) group.matches.sort((a, b) => a.time.localeCompare(b.time));
  return [...groups.values()];
}
