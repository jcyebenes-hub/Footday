import fs from "fs";
import { attachOdds, normalizeBasketballGame, normalizeFootballMatch } from "../server/engine";

// Uso: npx tsx scripts/verify-engine.ts pl-matches.json pl-standings.json nba-today.json nba-recent.json
const [plMatchesPath, plStandingsPath, nbaTodayPath, nbaRecentPath] = process.argv.slice(2);
const read = (path: string) => JSON.parse(fs.readFileSync(path, "utf8"));

const pl = read(plMatchesPath);
const standings = read(plStandingsPath);
const table = standings.standings[0].table;
const football = pl.matches.map((m: any) => normalizeFootballMatch(m, table));
console.log(`FÚTBOL Premier League: ${football.length} partidos`);
for (const match of football.slice(0, 3)) {
  const p = match.prediction;
  console.log(`- ${match.time} ${match.homeTeam} vs ${match.awayTeam} | pick ${p?.pickLabel} ${p ? (p.confidence * 100).toFixed(1) : "?"}% | 1X2 ${JSON.stringify(p?.probabilities)}`);
  const sum: number = (Object.values(p?.probabilities ?? {}) as number[]).reduce((a: number, b: number) => a + b, 0);
  if (Math.abs(sum - 1) > 0.001) throw new Error(`Probabilidades 1X2 no suman 1: ${sum}`);
}

// Cuota sintética solo para verificar la fórmula EV = p × cuota − 1.
const first = football[0];
if (!first) throw new Error("Sin partidos de fútbol en el archivo de verificación.");
const withOdds = attachOdds([first], [{
  home_team: first.homeTeam,
  away_team: first.awayTeam,
  bookmakers: [{ title: "Casa de prueba", markets: [{ key: "h2h", outcomes: [
    { name: first.homeTeam, price: 2.1 },
    { name: "Draw", price: 3.4 },
    { name: first.awayTeam, price: 3.2 },
  ] }] }],
}])[0];
console.log(`EV sintético: odds=${JSON.stringify(withOdds.odds)} expectedValues=${JSON.stringify(withOdds.prediction?.expectedValues)}`);

const nbaToday = read(nbaTodayPath);
const nbaRecent = read(nbaRecentPath);
const basketball = nbaToday.data.map((g: any) => normalizeBasketballGame(g, nbaRecent.data));
console.log(`NBA: ${basketball.length} partidos (forma reciente con ${nbaRecent.data.length} resultados)`);
for (const match of basketball.slice(0, 3)) {
  const p = match.prediction;
  console.log(`- ${match.time} ${match.awayTeam} @ ${match.homeTeam} | pick ${p?.pickLabel} ${p ? (p.confidence * 100).toFixed(1) : "?"}% | ${JSON.stringify(p?.probabilities)}`);
}
console.log("VERIFY_ENGINE_OK");
