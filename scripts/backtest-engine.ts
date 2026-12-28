/**
 * Backtest Kairo v1 vs v2 sin fuga de futuro.
 *
 * Reconstruye cada partido pasado con solo resultados anteriores a su
 * fecha (clasificación/balance, forma, descanso) desde los calendarios
 * por equipo de la fuente pública, y puntúa Brier, log-loss y acierto
 * del pick. Uso: npx tsx scripts/backtest-engine.ts
 */
// @ts-nocheck
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const {
  KAIRO_LEAGUES,
  footballPredictionV1,
  footballPredictionV2,
  basketballPredictionV1,
  basketballPredictionV2,
  summarizeRecent,
  summarizeNbaRecent,
} = await import("../services/engineService");

const ESPN = "https://site.api.espn.com/apis/site/v2/sports";
const getJson = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};
const scoreOf = (c) => (typeof c?.score === "object" ? c.score.value : Number(c?.score));

async function teamResults(path, teamId) {
  const data = await getJson(`${ESPN}/${path}/teams/${teamId}/schedule`);
  const results = [];
  const fixtures = [];
  for (const event of data?.events ?? []) {
    const comp = event?.competitions?.[0];
    if (!comp?.status?.type?.completed || !event?.date) continue;
    const mine = comp.competitors?.find((c) => String(c.team?.id) === String(teamId));
    const rival = comp.competitors?.find((c) => String(c.team?.id) !== String(teamId));
    if (!mine || !rival) continue;
    const gf = scoreOf(mine);
    const ga = scoreOf(rival);
    if (Number.isNaN(gf) || Number.isNaN(ga)) continue;
    results.push({ date: event.date, goalsFor: gf, goalsAgainst: ga, venue: mine.homeAway === "home" ? "home" : "away" });
    if (mine.homeAway === "home") {
      fixtures.push({
        id: String(event.id),
        date: event.date,
        homeId: String(mine.team.id),
        homeName: mine.team.displayName,
        awayId: String(rival.team.id),
        awayName: rival.team.displayName,
        homeGoals: gf,
        awayGoals: ga,
      });
    }
  }
  return { results, fixtures };
}

function metrics(rows) {
  const n = rows.length;
  const brier = rows.reduce((s, r) => s + Object.entries(r.p).reduce((a, [k, p]) => a + (p - (k === r.outcome ? 1 : 0)) ** 2, 0), 0) / n;
  const logLoss = rows.reduce((s, r) => s - Math.log(Math.max(1e-9, r.p[r.outcome])), 0) / n;
  const acc = rows.filter((r) => r.pick === r.outcome).length / n;
  const avgConf = rows.reduce((s, r) => s + r.confidence, 0) / n;
  return { n, brier: +brier.toFixed(4), logLoss: +logLoss.toFixed(4), acierto: +(acc * 100).toFixed(1) + "%", confianzaMedia: +(avgConf * 100).toFixed(1) + "%" };
}

async function backtestFootball(code) {
  const league = KAIRO_LEAGUES.find((l) => l.code === code);
  const standings = await getJson(`https://site.api.espn.com/apis/v2/sports/soccer/${league.espn}/standings`);
  const teamIds = standings.children.flatMap((c) => c.standings.entries.map((e) => String(e.team.id)));
  const byTeam = new Map();
  const fixtures = new Map();
  for (const id of teamIds) {
    const { results, fixtures: fx } = await teamResults(`soccer/${league.espn}`, id);
    byTeam.set(id, results);
    for (const f of fx) fixtures.set(f.id, f);
  }
  const tableBefore = (teamId, iso) => {
    const past = (byTeam.get(teamId) ?? []).filter((r) => r.date < iso);
    return {
      teamId,
      played: past.length,
      points: past.reduce((s, r) => s + (r.goalsFor > r.goalsAgainst ? 3 : r.goalsFor === r.goalsAgainst ? 1 : 0), 0),
      goalDiff: past.reduce((s, r) => s + (r.goalsFor - r.goalsAgainst), 0),
      wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, rank: 0,
    };
  };
  const rowsV1 = [];
  const rowsV2 = [];
  const sorted = [...fixtures.values()].sort((a, b) => a.date.localeCompare(b.date));
  for (const f of sorted) {
    const home = tableBefore(f.homeId, f.date);
    const away = tableBefore(f.awayId, f.date);
    if (home.played < 6 || away.played < 6) continue; // arranque de temporada fuera
    const outcome = f.homeGoals > f.awayGoals ? "home" : f.homeGoals < f.awayGoals ? "away" : "draw";
    const p1 = footballPredictionV1(f.homeName, f.awayName, home, away);
    const p2 = footballPredictionV2({
      homeName: f.homeName, awayName: f.awayName, league, home, away,
      homeRecent: summarizeRecent(byTeam.get(f.homeId) ?? [], f.date, "home"),
      awayRecent: summarizeRecent(byTeam.get(f.awayId) ?? [], f.date, "away"),
    });
    if (p1) rowsV1.push({ p: p1.probabilities, pick: p1.pick, confidence: p1.confidence, outcome });
    if (p2) rowsV2.push({ p: p2.probabilities, pick: p2.pick, confidence: p2.confidence, outcome });
  }
  console.log(`Fútbol ${league.name}: v1`, metrics(rowsV1), "\n             v2", metrics(rowsV2));
}

async function backtestNba(days = 45) {
  const standings = await getJson("https://site.api.espn.com/apis/v2/sports/basketball/nba/standings");
  const teamIds = standings.children.flatMap((c) => c.standings.entries.map((e) => String(e.team.id)));
  const byTeam = new Map();
  const fixtures = new Map();
  for (const id of teamIds) {
    const { results, fixtures: fx } = await teamResults("basketball/nba", id);
    byTeam.set(id, results);
    for (const f of fx) fixtures.set(f.id, f);
  }
  const recordBefore = (teamId, iso) => {
    const past = (byTeam.get(teamId) ?? []).filter((r) => r.date < iso);
    const wins = past.filter((r) => r.goalsFor > r.goalsAgainst).length;
    return { records: [{ type: "total", summary: `${wins}-${past.length - wins}` }], played: past.length };
  };
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  const rowsV1 = [];
  const rowsV2 = [];
  const sorted = [...fixtures.values()].filter((f) => f.date >= cutoff).sort((a, b) => a.date.localeCompare(b.date));
  for (const f of sorted) {
    const home = recordBefore(f.homeId, f.date);
    const away = recordBefore(f.awayId, f.date);
    if (home.played < 10 || away.played < 10) continue;
    const outcome = f.homeGoals > f.awayGoals ? "home" : "away";
    const p1 = basketballPredictionV1(f.homeName, f.awayName, home, away);
    const p2 = basketballPredictionV2({
      homeName: f.homeName, awayName: f.awayName, home, away,
      homeRecent: summarizeNbaRecent(byTeam.get(f.homeId) ?? [], f.date, "home"),
      awayRecent: summarizeNbaRecent(byTeam.get(f.awayId) ?? [], f.date, "away"),
    });
    if (p1) rowsV1.push({ p: p1.probabilities, pick: p1.pick, confidence: p1.confidence, outcome });
    if (p2) rowsV2.push({ p: p2.probabilities, pick: p2.pick, confidence: p2.confidence, outcome });
  }
  console.log(`NBA últimos ${days} días: v1`, metrics(rowsV1), "\n             v2", metrics(rowsV2));
}

await backtestFootball("PL");
await backtestFootball("PD");
await backtestNba(45);
