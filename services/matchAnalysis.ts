/**
 * Análisis pre-partido en tres pasos (prompt de Juan) con datos reales de la
 * fuente pública ESPN: clasificación, últimos 10 de cada equipo, H2H,
 * probabilidades 1X2 del motor y BTTS/Over-Under estimados por Poisson con
 * goles recientes casa/fuera. Lo que la fuente no da (xG, tiros, córners,
 * tarjetas, árbitro, clima, alineaciones, bajas en fútbol) va «sin dato».
 */
import type { Match } from "../types";
import { KAIRO_LEAGUES, fetchJsonRobust } from "./engineService";
import { getStandings } from "../api/football";
import { fetchInjuries } from "./propsService";

const ESPN = "https://site.api.espn.com/apis/site/v2/sports";

export interface TeamRecentStats {
  form: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  gfPerGame: number;
  gaPerGame: number;
  bttsRate: number;
  over25Rate: number;
  cleanSheets: number;
  venuePlayed: number;
  venueGf: number;
  venueGa: number;
  restDays: number | null;
  results: Array<{ date: string; rival: string; gf: number; ga: number; venue: string }>;
}

export interface PickCandidate {
  market: string;
  selection: string;
  probability: number;
  odds?: number;
  ev?: number;
  reason: string;
}

export interface MatchAnalysis {
  finished: boolean;
  context: string[];
  squads: Array<{ team: string; lines: string[] }>;
  tactics: string;
  stats: Array<{ team: string; recent: TeamRecentStats | null; standing?: string }>;
  h2h: string[];
  external: string[];
  probabilities: Array<{ label: string; probability: number; odds?: number }>;
  conclusions: string[];
  checklist: Array<{ factor: string; estado: "ok" | "riesgo" | "sin_dato"; detalle: string }>;
  picks: PickCandidate[];
  finalPick: PickCandidate | null;
  finalReason: string;
  promptData: string;
}

interface PastGame {
  date: string;
  rivalId: string;
  rival: string;
  gf: number;
  ga: number;
  venue: "home" | "away";
}

async function fetchSchedule(sportPath: string, teamId: string): Promise<PastGame[]> {
  try {
    const data = await fetchJsonRobust(`${ESPN}/${sportPath}/teams/${teamId}/schedule`);
    const games: PastGame[] = [];
    for (const event of data?.events ?? []) {
      const comp = event?.competitions?.[0];
      if (!comp?.status?.type?.completed || !event?.date) continue;
      const mine = comp.competitors?.find((c: any) => String(c.team?.id) === String(teamId));
      const rival = comp.competitors?.find((c: any) => String(c.team?.id) !== String(teamId));
      const gf = typeof mine?.score === "object" ? mine.score.value : Number(mine?.score);
      const ga = typeof rival?.score === "object" ? rival.score.value : Number(rival?.score);
      if (!mine || !rival || Number.isNaN(gf) || Number.isNaN(ga)) continue;
      games.push({
        date: event.date,
        rivalId: String(rival.team?.id ?? ""),
        rival: rival.team?.displayName ?? "?",
        gf, ga,
        venue: mine.homeAway === "home" ? "home" : "away",
      });
    }
    return games.sort((a, b) => b.date.localeCompare(a.date));
  } catch {
    return [];
  }
}

function summarize(games: PastGame[], venue: "home" | "away", matchDate?: string): TeamRecentStats | null {
  const last10 = games.slice(0, 10);
  if (!last10.length) return null;
  const venueGames = games.filter((g) => g.venue === venue).slice(0, 10);
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
  const restDays = matchDate
    ? Math.max(0, Math.floor((new Date(matchDate).getTime() - new Date(last10[0].date).getTime()) / 86400000) - 1)
    : null;
  return {
    form: last10.slice(0, 5).map((g) => (g.gf > g.ga ? "W" : g.gf === g.ga ? "D" : "L")).join(""),
    played: last10.length,
    wins: last10.filter((g) => g.gf > g.ga).length,
    draws: last10.filter((g) => g.gf === g.ga).length,
    losses: last10.filter((g) => g.gf < g.ga).length,
    gfPerGame: mean(last10.map((g) => g.gf)),
    gaPerGame: mean(last10.map((g) => g.ga)),
    bttsRate: last10.filter((g) => g.gf > 0 && g.ga > 0).length / last10.length,
    over25Rate: last10.filter((g) => g.gf + g.ga > 2.5).length / last10.length,
    cleanSheets: last10.filter((g) => g.ga === 0).length,
    venuePlayed: venueGames.length,
    venueGf: mean(venueGames.map((g) => g.gf)),
    venueGa: mean(venueGames.map((g) => g.ga)),
    restDays,
    results: last10.slice(0, 5).map((g) => ({
      date: g.date.slice(0, 10), rival: g.rival, gf: g.gf, ga: g.ga,
      venue: g.venue === "home" ? "casa" : "fuera",
    })),
  };
}

function poisson(lambda: number, k: number): number {
  let factorial = 1;
  for (let i = 2; i <= k; i++) factorial *= i;
  return (Math.exp(-lambda) * lambda ** k) / factorial;
}

export async function buildMatchAnalysis(match: Match): Promise<MatchAnalysis> {
  const isFootball = match.sport === "football";
  const finished = match.status === "finished";
  const league = KAIRO_LEAGUES.find((l) => l.code === match.competitionCode);
  const sportPath = isFootball ? `soccer/${league?.espn ?? ""}` : "basketball/nba";
  const matchIso = match.date ? `${match.date}T${match.time || "12:00"}:00` : undefined;

  const [homeGames, awayGames, standings, homeInjuries, awayInjuries] = await Promise.all([
    match.homeTeamId ? fetchSchedule(sportPath, String(match.homeTeamId)) : Promise.resolve([]),
    match.awayTeamId ? fetchSchedule(sportPath, String(match.awayTeamId)) : Promise.resolve([]),
    isFootball && match.competitionCode
      ? getStandings(match.competitionCode).catch(() => null)
      : Promise.resolve(null),
    isFootball ? Promise.resolve([] as string[]) : fetchInjuries(match.homeTeam),
    isFootball ? Promise.resolve([] as string[]) : fetchInjuries(match.awayTeam),
  ]);

  const homeRecent = summarize(homeGames, "home", matchIso);
  const awayRecent = summarize(awayGames, "away", matchIso);

  const standingLine = (teamId?: string | number) => {
    const table = standings?.standings?.[0] ?? [];
    const row = table.find((r: any) => String(r.team?.id) === String(teamId));
    if (!row) return undefined;
    return `${row.rank}º · ${row.points} pts · ${row.all.win}G ${row.all.draw}E ${row.all.lose}P · GF ${row.all.goals.for} GC ${row.all.goals.against}`;
  };

  const context: string[] = [
    `${match.league}${match.country ? ` (${match.country})` : ""} · ${match.date ?? ""} ${match.time} · ${finished ? `terminado ${match.score ?? ""}` : match.status === "live" ? "en juego" : "pre-partido"}`,
    `${match.homeTeam}: ${standingLine(match.homeTeamId) ?? "clasificación sin dato"} · racha ${match.homeForm ?? homeRecent?.form ?? "sin dato"}`,
    `${match.awayTeam}: ${standingLine(match.awayTeamId) ?? "clasificación sin dato"} · racha ${match.awayForm ?? awayRecent?.form ?? "sin dato"}`,
    "Fuente: ESPN pública (clasificación y calendarios).",
  ];

  const squadLines = (injuries: string[]) =>
    isFootball
      ? ["🟡 Bajas/dudas: sin dato en la fuente gratuita (revisar parte oficial antes de apostar)."]
      : injuries.length
        ? injuries.map((i) => `🔴 ${i}`)
        : ["🟢 Sin bajas listadas en la fuente."];

  const h2hGames = homeGames.filter((g) => g.rivalId === String(match.awayTeamId)).slice(0, 5);
  const h2h = h2hGames.length
    ? h2hGames.map((g) => `${g.date.slice(0, 10)} · ${match.homeTeam} ${g.venue === "home" ? `${g.gf}-${g.ga}` : `${g.ga}-${g.gf}`} ${match.awayTeam} (${g.venue === "home" ? "casa" : "fuera"} para ${match.homeTeam})`)
    : ["Sin enfrentamientos directos recientes en la fuente."];

  const external: string[] = [
    `Descanso: ${match.homeTeam} ${homeRecent?.restDays ?? "sin dato"} día(s) · ${match.awayTeam} ${awayRecent?.restDays ?? "sin dato"} día(s).`,
    "Clima, árbitro y rotaciones: sin dato en la fuente gratuita.",
  ];

  // Probabilidades: 1X2 del motor; BTTS/Over-Under por Poisson con goles casa/fuera.
  const probs = match.prediction?.probabilities ?? {};
  const pHome = probs.home ?? 0;
  const pDraw = probs.draw ?? 0;
  const pAway = probs.away ?? 0;
  let pBtts: number | null = null;
  let pOver25: number | null = null;
  let pOver15: number | null = null;
  let pUnder35: number | null = null;
  if (isFootball && homeRecent && awayRecent) {
    const lambdaHome = Math.max(0.2, (homeRecent.venueGf + awayRecent.venueGa) / 2);
    const lambdaAway = Math.max(0.2, (awayRecent.venueGf + homeRecent.venueGa) / 2);
    pBtts = (1 - poisson(lambdaHome, 0)) * (1 - poisson(lambdaAway, 0));
    const total = lambdaHome + lambdaAway;
    pOver15 = 1 - poisson(total, 0) - poisson(total, 1);
    pOver25 = pOver15 - poisson(total, 2);
    pUnder35 = 1 - (pOver25 - poisson(total, 3));
  }

  const probabilities: MatchAnalysis["probabilities"] = [
    { label: match.homeTeam, probability: pHome, odds: match.odds?.home },
    ...(isFootball ? [{ label: "Empate", probability: pDraw, odds: match.odds?.draw }] : []),
    { label: match.awayTeam, probability: pAway, odds: match.odds?.away },
    ...(pBtts != null
      ? [
          { label: "Ambos marcan: Sí", probability: pBtts },
          { label: "Ambos marcan: No", probability: 1 - pBtts },
          { label: "Más de 2.5 goles", probability: pOver25 ?? 0 },
          { label: "Menos de 2.5 goles", probability: 1 - (pOver25 ?? 0) },
        ]
      : []),
  ].filter((p) => p.probability > 0);

  const dcOdds = (a?: number, b?: number) => {
    if (!a || !b) return undefined;
    const odds = Math.round((1 / (1 / a + 1 / b)) * 100) / 100;
    return odds > 1.01 ? odds : undefined;
  };

  const candidates: PickCandidate[] = [];
  const add = (market: string, selection: string, probability: number, odds: number | undefined, reason: string) => {
    if (probability > 0.8) {
      candidates.push({
        market, selection, probability, odds,
        ev: odds ? probability * odds - 1 : undefined,
        reason,
      });
    }
  };
  add("1X2", match.homeTeam, pHome, match.odds?.home, "Probabilidad del motor v2");
  add("1X2", match.awayTeam, pAway, match.odds?.away, "Probabilidad del motor v2");
  if (isFootball) {
    add("Doble oportunidad", `${match.homeTeam} o empate (1X)`, pHome + pDraw, dcOdds(match.odds?.home, match.odds?.draw), "Motor v2, doble oportunidad");
    add("Doble oportunidad", `Empate o ${match.awayTeam} (X2)`, pDraw + pAway, dcOdds(match.odds?.draw, match.odds?.away), "Motor v2, doble oportunidad");
    add("Doble oportunidad", `Sin empate (12)`, pHome + pAway, dcOdds(match.odds?.home, match.odds?.away), "Motor v2, doble oportunidad");
    if (pBtts != null) {
      add("Ambos marcan", "Sí", pBtts, undefined, "Poisson con goles casa/fuera últimos 10");
      add("Ambos marcan", "No", 1 - pBtts, undefined, "Poisson con goles casa/fuera últimos 10");
      add("Goles", "Más de 1.5", pOver15 ?? 0, undefined, "Poisson con goles casa/fuera últimos 10");
      add("Goles", "Más de 2.5", pOver25 ?? 0, undefined, "Poisson con goles casa/fuera últimos 10");
      add("Goles", "Menos de 2.5", 1 - (pOver25 ?? 0), undefined, "Poisson con goles casa/fuera últimos 10");
      add("Goles", "Menos de 3.5", pUnder35 ?? 0, undefined, "Poisson con goles casa/fuera últimos 10");
    }
  }
  const picks = finished ? [] : candidates.sort((a, b) => b.probability - a.probability);
  // Pick a realizar: el de mayor probabilidad con EV positivo si hay cuota;
  // si ninguno tiene cuota/EV, el de mayor probabilidad, condicionado a cuota.
  const finalPick = picks.find((p) => p.ev != null && p.ev > 0) ?? null;
  const finalReason = finalPick
    ? "Mayor probabilidad entre los >80% con EV positivo contra la cuota de referencia."
    : picks.length
      ? "Hay mercados >80%, pero ninguno compensa la cuota de referencia (EV negativo o sin cuota): no se realiza."
      : "Nada supera el 80%.";

  const checklist: MatchAnalysis["checklist"] = [
    {
      factor: "Forma últimos 10",
      estado: homeRecent && awayRecent ? "ok" : "sin_dato",
      detalle: homeRecent && awayRecent
        ? `${match.homeTeam} ${homeRecent.wins}G ${homeRecent.draws}E ${homeRecent.losses}P · ${match.awayTeam} ${awayRecent.wins}G ${awayRecent.draws}E ${awayRecent.losses}P`
        : "Sin resultados recientes en la fuente.",
    },
    { factor: "H2H", estado: h2hGames.length ? "ok" : "sin_dato", detalle: h2h[0] },
    {
      factor: "Bajas",
      estado: isFootball ? "sin_dato" : "ok",
      detalle: isFootball
        ? "Sin parte de bajas en la fuente gratuita."
        : [...homeInjuries, ...awayInjuries].join("; ") || "Sin bajas listadas.",
    },
    { factor: "xG / posesión / tiros", estado: "sin_dato", detalle: "La fuente gratuita no da xG ni tiros." },
    { factor: "Córners", estado: "sin_dato", detalle: "Sin dato en la fuente gratuita." },
    { factor: "Tarjetas / árbitro", estado: "sin_dato", detalle: "Sin dato en la fuente gratuita." },
    { factor: "Clima / motivación", estado: "sin_dato", detalle: "Sin dato en la fuente gratuita." },
    { factor: "Tiros a puerta jugadores clave", estado: "sin_dato", detalle: "Sin dato en la fuente gratuita." },
    {
      factor: "Descanso",
      estado: homeRecent?.restDays === 0 || awayRecent?.restDays === 0 ? "riesgo" : "ok",
      detalle: external[0],
    },
  ];

  const conclusions: string[] = [];
  if (match.prediction) {
    conclusions.push(
      `El motor da favorito a ${match.prediction.pickLabel} con ${(match.prediction.confidence * 100).toFixed(0)}% (${match.prediction.basis}).`,
    );
  }
  if (homeRecent && awayRecent) {
    conclusions.push(
      `Ritmo goleador: ${match.homeTeam} ${homeRecent.gfPerGame.toFixed(1)} a favor / ${homeRecent.gaPerGame.toFixed(1)} en contra; ${match.awayTeam} ${awayRecent.gfPerGame.toFixed(1)} / ${awayRecent.gaPerGame.toFixed(1)} (últimos 10).`,
    );
    conclusions.push(
      `BTTS histórico: ${Math.round(homeRecent.bttsRate * 100)}% y ${Math.round(awayRecent.bttsRate * 100)}%; Over 2.5: ${Math.round(homeRecent.over25Rate * 100)}% y ${Math.round(awayRecent.over25Rate * 100)}%.`,
    );
  }
  if (match.prediction?.marketWarning) conclusions.push(`⚠️ ${match.prediction.marketWarning}`);
  if (finished) conclusions.push(`Post-partido: terminó ${match.score ?? ""}. No se genera pick sobre un partido jugado.`);

  const promptData = [
    ...context,
    `Forma ${match.homeTeam}: ${homeRecent ? `${homeRecent.wins}G ${homeRecent.draws}E ${homeRecent.losses}P, GF ${homeRecent.gfPerGame.toFixed(2)}/partido, GC ${homeRecent.gaPerGame.toFixed(2)}, BTTS ${Math.round(homeRecent.bttsRate * 100)}%, Over2.5 ${Math.round(homeRecent.over25Rate * 100)}%` : "sin dato"}`,
    `Forma ${match.awayTeam}: ${awayRecent ? `${awayRecent.wins}G ${awayRecent.draws}E ${awayRecent.losses}P, GF ${awayRecent.gfPerGame.toFixed(2)}/partido, GC ${awayRecent.gaPerGame.toFixed(2)}, BTTS ${Math.round(awayRecent.bttsRate * 100)}%, Over2.5 ${Math.round(awayRecent.over25Rate * 100)}%` : "sin dato"}`,
    `H2H: ${h2h.join(" | ")}`,
    `Probabilidades motor: ${probabilities.map((p) => `${p.label} ${(p.probability * 100).toFixed(1)}%${p.odds ? ` cuota ${p.odds}` : ""}`).join(" · ")}`,
    `Checklist: ${checklist.map((c) => `${c.factor}=${c.estado} (${c.detalle})`).join(" | ")}`,
  ].join("\n");

  return {
    finished,
    context,
    squads: [
      { team: match.homeTeam, lines: squadLines(homeInjuries) },
      { team: match.awayTeam, lines: squadLines(awayInjuries) },
    ],
    tactics: "Táctica y alineaciones probables: sin dato en la fuente gratuita (no se inventan onces).",
    stats: [
      { team: match.homeTeam, recent: homeRecent, standing: standingLine(match.homeTeamId) },
      { team: match.awayTeam, recent: awayRecent, standing: standingLine(match.awayTeamId) },
    ],
    h2h,
    external,
    probabilities,
    conclusions: conclusions.slice(0, 3),
    checklist,
    picks,
    finalPick,
    finalReason,
    promptData,
  };
}
