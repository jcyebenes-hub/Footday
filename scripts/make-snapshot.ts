// Genera services/snapshot.ts con la jornada real de hoy y mañana
// incrustada en la app: si el visor del móvil bloquea la red, los
// partidos se ven igual (con aviso de la hora de la copia).
// Uso: npx tsx scripts/make-snapshot.ts
import { writeFileSync } from "fs";

// @ts-ignore entorno node
globalThis.localStorage = {
  _v: {} as Record<string, string>,
  getItem(k: string) { return this._v[k] ?? null; },
  setItem(k: string, v: string) { this._v[k] = v; },
  removeItem(k: string) { delete this._v[k]; },
};

const { fetchMatches } = await import("../services/engineService");

const madrid = (offset: number) => {
  const d = new Date(Date.now() + offset * 86400000);
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Europe/Madrid",
  }).format(d);
};

const trim = (response: any) => ({
  groups: response.groups.map((g: any) => ({
    country: g.country,
    league: g.league,
    matches: g.matches.map((m: any) => ({
      ...m,
      prediction: m.prediction ? { ...m.prediction, basis: "" } : undefined,
    })),
  })),
  sources: response.sources,
  warnings: [],
});

const snapshot: Record<string, any> = {};
for (const offset of [0, 1]) {
  const date = madrid(offset);
  const football = await fetchMatches({ date, sport: "football", lang: "es", query: "barro" });
  const basketball = await fetchMatches({ date, sport: "basketball", lang: "es" });
  snapshot[`football|${date}`] = trim(football);
  snapshot[`basketball|${date}`] = trim(basketball);
  console.log(
    date,
    "fútbol", football.groups.reduce((n: number, g: any) => n + g.matches.length, 0),
    "NBA", basketball.groups.reduce((n: number, g: any) => n + g.matches.length, 0),
  );
}

const generatedAt = new Date().toISOString();
writeFileSync(
  new URL("../services/snapshot.ts", import.meta.url),
  `// Jornada real incrustada (generada ${generatedAt} con scripts/make-snapshot.ts).\n` +
    `// Si el visor bloquea la red, esta copia se muestra con aviso; con red, manda el directo.\n` +
    `import { MatchResponse } from "../types";\n\n` +
    `export const SNAPSHOT_GENERATED_AT = ${JSON.stringify(generatedAt)};\n\n` +
    `export const SNAPSHOT: Record<string, MatchResponse> = ${JSON.stringify(snapshot)};\n`,
);
console.log("snapshot escrito", generatedAt);
