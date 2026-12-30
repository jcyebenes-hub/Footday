// Compatibilidad de UI tras abandonar API-Football.
// La clasificación real sale de la fuente pública integrada (ESPN), sin
// clave ni servidor: igual que la jornada en services/engineService.ts.
// Alineaciones, eventos, estadísticas, lesiones y H2H no están en la fuente
// actual: se devuelve vacío/null y la UI lo muestra como no disponible.
import { KAIRO_LEAGUES, resolveLeague, fetchJsonRobust } from "../services/engineService";

export interface FootballApiMatch {
  id: number;
  date: string;
  time: string;
  homeTeam: { id: number; name: string; logo: string };
  awayTeam: { id: number; name: string; logo: string };
  league: { id: number; name: string; logo: string; country: string; priority: number };
  status: string;
  statusShort: string;
  score?: { home: number; away: number };
}

export const sortMatches = (matches: FootballApiMatch[]): FootballApiMatch[] => matches;
export const groupMatchesByLeague = (matches: FootballApiMatch[]) => {
  const grouped: Record<string, FootballApiMatch[]> = {};
  for (const match of matches) {
    const key = `${match.league.id}-${match.league.name}`;
    (grouped[key] ??= []).push(match);
  }
  return grouped;
};

export const getMatchesByDate = async (_date: string): Promise<FootballApiMatch[]> => [];
export const getMatchesByLeague = async (_leagueId: number, _season?: number): Promise<FootballApiMatch[]> => [];
export const getMatchPredictions = async (_fixtureId: number): Promise<any | null> => null;
export const getH2HMatches = async (_h2h: string, _limit?: number): Promise<any[] | null> => null;
export const getTeamLastMatches = async (_teamId: number, _limit?: number): Promise<any[] | null> => null;
export const getMatchInjuries = async (_fixtureId: number): Promise<any[] | null> => null;
export const getFixtureDetails = async (_fixtureId: number): Promise<any | null> => null;
export const getMatchLineups = async (_fixtureId: number): Promise<any[] | null> => null;
export const getMatchEvents = async (_fixtureId: number): Promise<any[] | null> => null;
export const getMatchStatistics = async (_fixtureId: number): Promise<any[] | null> => null;
export const getLeagueIdByName = async (_name: string, _country?: string): Promise<number | null> => null;

export const getStandings = async (leagueId: number | string, _date?: string, _season?: number): Promise<any | null> => {
  const league =
    KAIRO_LEAGUES.find((l) => l.code === String(leagueId) || l.name.toLowerCase() === String(leagueId).toLowerCase()) ?? resolveLeague(String(leagueId));
  if (!league) throw new Error("Clasificación no disponible: competición no cubierta por la fuente actual.");
  const data = await fetchJsonRobust(
    `https://site.api.espn.com/apis/v2/sports/soccer/${league.espn}/standings`,
  ).catch(() => null);
  if (!data) throw new Error("Clasificación no disponible ahora en la fuente de datos.");
  const stat = (entry: any, name: string): number => {
    const found = entry?.stats?.find((s: any) => s.name === name);
    return typeof found?.value === "number" ? found.value : 0;
  };
  const table: any[] = [];
  for (const child of data.children ?? []) {
    for (const entry of child?.standings?.entries ?? []) {
      table.push({
        rank: stat(entry, "rank") || table.length + 1,
        team: {
          id: Number(entry.team?.id ?? 0),
          name: entry.team?.displayName ?? "",
          logo: entry.team?.logos?.[0]?.href ?? "",
        },
        points: stat(entry, "points"),
        goalsDiff: stat(entry, "pointDifferential"),
        group: league.name,
        form: "",
        status: "",
        description: "",
        all: {
          played: stat(entry, "gamesPlayed"),
          win: stat(entry, "wins"),
          draw: stat(entry, "ties"),
          lose: stat(entry, "losses"),
          goals: { for: stat(entry, "pointsFor"), against: stat(entry, "pointsAgainst") },
        },
      });
    }
  }
  table.sort((a, b) => a.rank - b.rank);
  if (table.length === 0) throw new Error("Clasificación no disponible ahora en la fuente de datos.");
  return { leagueId: league.code, leagueName: league.name, standings: [table] };
};

export const LEAGUES = {
  LA_LIGA: "PD",
  PREMIER_LEAGUE: "PL",
  SERIE_A: "SA",
  BUNDESLIGA: "BL1",
  LIGUE_1: "FL1",
  CHAMPIONS_LEAGUE: "CL",
};
