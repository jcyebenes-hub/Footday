import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import cors from "cors";
import {
  COMPETITIONS,
  DEFAULT_COMPETITIONS,
  NBA_ODDS_KEY,
  attachOdds,
  competitionByCode,
  groupMatches,
  normalizeBasketballGame,
  normalizeFootballMatch,
  resolveCompetition,
} from "./server/engine";
import type { Match } from "./types";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
void __dirname;

// Carga .env local sin imprimir valores. Las claves nunca van al cliente.
function loadDotEnv(): void {
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match || process.env[match[1]]) continue;
    process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
}
loadDotEnv();

const env = (name: string): string | undefined => process.env[name]?.trim() || undefined;

class SourceError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

const cache = new Map<string, { expiresAt: number; value: unknown }>();
async function cached<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value as T;
  const value = await loader();
  cache.set(key, { expiresAt: Date.now() + ttlMs, value });
  return value;
}

async function fetchJson(url: string, headers: Record<string, string>, source: string): Promise<any> {
  let response: Response;
  try {
    response = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  } catch {
    throw new SourceError(`No se pudo contactar con ${source}. Revisa la conexión e inténtalo de nuevo.`);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new SourceError(`${source} rechazó la clave configurada (HTTP ${response.status}). Revisa la variable de entorno del servidor.`, 502);
    }
    if (response.status === 429) {
      throw new SourceError(`${source} alcanzó su límite gratuito de peticiones (HTTP 429). Espera un minuto.`, 429);
    }
    const detail = typeof data?.message === "string" ? `: ${data.message.slice(0, 160)}` : "";
    throw new SourceError(`${source} respondió HTTP ${response.status}${detail}`, 502);
  }
  return data;
}

function requireDate(value: unknown): string {
  const date = String(value ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
    throw new SourceError("Fecha no válida. Usa el formato AAAA-MM-DD.", 400);
  }
  return date;
}

const shiftDate = (date: string, days: number): string => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

async function footballData(pathname: string): Promise<any> {
  const token = env("FOOTBALL_DATA_TOKEN");
  if (!token) {
    throw new SourceError("Falta FOOTBALL_DATA_TOKEN en el servidor. Copia .env.example a .env y pega ahí tu token de football-data.org; no lo pongas en el código ni en el chat.", 503);
  }
  return fetchJson(`https://api.football-data.org/v4${pathname}`, { "X-Auth-Token": token }, "football-data.org");
}

async function balldontlie(pathname: string): Promise<any> {
  const key = env("BALLDONTLIE_API_KEY");
  if (!key) {
    throw new SourceError("Falta BALLDONTLIE_API_KEY en el servidor. Copia .env.example a .env y pega ahí tu clave de BALLDONTLIE; no la pongas en el código ni en el chat.", 503);
  }
  return fetchJson(`https://api.balldontlie.io/v1${pathname}`, { Authorization: `Bearer ${key}` }, "BALLDONTLIE");
}

async function oddsEvents(sportKey: string): Promise<any[]> {
  const key = env("ODDS_API_KEY");
  if (!key) return [];
  const url = `https://api.the-odds-api.com/v4/sports/${sportKey}/odds?apiKey=${encodeURIComponent(key)}&regions=eu&markets=h2h&oddsFormat=decimal`;
  const data = await fetchJson(url, {}, "The Odds API");
  return Array.isArray(data) ? data : [];
}

async function enrichWithOdds(matches: Match[], warnings: string[]): Promise<Match[]> {
  if (!env("ODDS_API_KEY")) {
    warnings.push("Sin ODDS_API_KEY en el servidor: se muestran probabilidades del modelo, pero no cuotas ni valor esperado.");
    return matches;
  }
  const keys = new Set<string>();
  for (const match of matches) {
    const key = match.sport === "basketball" ? NBA_ODDS_KEY : competitionByCode(match.competitionCode)?.oddsKey;
    if (key) keys.add(key);
  }
  let result = matches;
  for (const key of keys) {
    try {
      const events = await cached(`odds:${key}`, 10 * 60_000, () => oddsEvents(key));
      result = attachOdds(result, events);
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : "The Odds API falló; se muestran probabilidades sin cuotas.");
    }
  }
  return result;
}

async function footballMatches(date: string, query?: string): Promise<{ matches: Match[]; warnings: string[] }> {
  const warnings: string[] = [];
  let codes = DEFAULT_COMPETITIONS;
  if (query?.trim()) {
    const competition = resolveCompetition(query);
    if (!competition) {
      throw new SourceError(
        `Competición no cubierta por el plan gratuito actual: «${query}». Disponibles: ${COMPETITIONS.map((c) => c.name).join(", ")}.`,
        400,
      );
    }
    codes = [competition.code];
  }

  // El endpoint global /matches devuelve 0 en el plan gratuito verificado el
  // 2026-12-26; por competición sí devuelve partidos reales.
  const rawMatches: any[] = [];
  const failures: string[] = [];
  for (const code of codes) {
    try {
      const data = await cached(`fd:matches:${date}:${code}`, 5 * 60_000, () =>
        footballData(`/competitions/${code}/matches?dateFrom=${date}&dateTo=${date}`),
      );
      if (Array.isArray(data?.matches)) rawMatches.push(...data.matches);
    } catch (error) {
      failures.push(`${competitionByCode(code)?.name ?? code}: ${error instanceof Error ? error.message : "error desconocido"}`);
    }
  }
  if (failures.length === codes.length) throw new SourceError(failures[0]);
  warnings.push(...failures);

  const tables = new Map<string, any[]>();
  const codesWithMatches = [...new Set(rawMatches.map((m) => m.competition?.code).filter(Boolean))];
  for (const code of codesWithMatches) {
    try {
      const standings = await cached(`fd:standings:${code}`, 30 * 60_000, () => footballData(`/competitions/${code}/standings`));
      const total = standings?.standings?.find((s: any) => s.type === "TOTAL") ?? standings?.standings?.[0];
      tables.set(code, total?.table ?? []);
    } catch (error) {
      warnings.push(`Clasificación de ${competitionByCode(code)?.name ?? code} no disponible: ${error instanceof Error ? error.message : "error desconocido"}`);
    }
  }

  let matches = rawMatches.map((raw) => normalizeFootballMatch(raw, tables.get(raw.competition?.code) ?? []));
  if (matches.some((m) => !m.prediction)) {
    warnings.push("Algunos partidos no tienen pronóstico porque falta su clasificación actual en la fuente.");
  }
  matches = await enrichWithOdds(matches, warnings);
  return { matches, warnings };
}

async function basketballMatches(date: string): Promise<{ matches: Match[]; warnings: string[] }> {
  const warnings: string[] = [];
  const today = await cached(`nba:games:${date}`, 5 * 60_000, () =>
    balldontlie(`/games?dates[]=${date}&per_page=100`),
  );
  const games: any[] = Array.isArray(today?.data) ? today.data : [];

  let recent: any[] = [];
  try {
    recent = await cached(`nba:recent:${date}`, 30 * 60_000, async () => {
      const start = shiftDate(date, -14);
      const end = shiftDate(date, -1);
      const first = await balldontlie(`/games?start_date=${start}&end_date=${end}&per_page=100`);
      const rows: any[] = Array.isArray(first?.data) ? [...first.data] : [];
      const cursor = first?.meta?.next_cursor;
      if (cursor) {
        const second = await balldontlie(`/games?start_date=${start}&end_date=${end}&per_page=100&cursor=${cursor}`);
        if (Array.isArray(second?.data)) rows.push(...second.data);
      }
      return rows;
    });
  } catch (error) {
    warnings.push(`Forma reciente NBA no disponible: ${error instanceof Error ? error.message : "error desconocido"}`);
  }

  let matches = games.map((game) => normalizeBasketballGame(game, recent));
  if (matches.length && matches.some((m) => !m.prediction)) {
    warnings.push("Algunos partidos NBA no tienen pronóstico porque no hay resultados recientes suficientes en la fuente.");
  }
  matches = await enrichWithOdds(matches, warnings);
  return { matches, warnings };
}

async function startServer(): Promise<void> {
  const app = express();
  const port = Number(env("PORT") ?? 3000);
  app.use(cors());
  app.use(express.json({ limit: "12mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      app: "Kairo Picks",
      sources: {
        footballData: Boolean(env("FOOTBALL_DATA_TOKEN")),
        balldontlie: Boolean(env("BALLDONTLIE_API_KEY")),
        odds: Boolean(env("ODDS_API_KEY")),
        sportmonks: Boolean(env("SPORTMONKS_API_TOKEN")),
        telegram: Boolean(env("TELEGRAM_BOT_TOKEN") && env("TELEGRAM_CHAT_ID")),
        gemini: Boolean(env("GEMINI_API_KEY")),
      },
    });
  });

  app.get("/api/matches", async (req, res) => {
    try {
      const date = requireDate(req.query.date);
      const sport = String(req.query.sport ?? "football");
      const query = typeof req.query.query === "string" ? req.query.query : undefined;
      if (sport !== "football" && sport !== "basketball") {
        throw new SourceError("Deporte no válido. Usa football o basketball.", 400);
      }
      if (sport === "basketball" && query?.trim() && !/nba/i.test(query)) {
        throw new SourceError("En baloncesto la fuente gratuita actual solo cubre la NBA.", 400);
      }
      const { matches, warnings } = sport === "football"
        ? await footballMatches(date, query)
        : await basketballMatches(date);
      res.json({
        groups: groupMatches(matches),
        sources: [{
          web: sport === "football"
            ? { title: "football-data.org", uri: "https://www.football-data.org" }
            : { title: "BALLDONTLIE", uri: "https://www.balldontlie.io" },
        }],
        warnings,
      });
    } catch (error) {
      const status = error instanceof SourceError ? error.status : 500;
      res.status(status).json({ error: error instanceof Error ? error.message : "Error interno del motor." });
    }
  });

  app.get("/api/standings", async (req, res) => {
    try {
      const competition = resolveCompetition(String(req.query.competition ?? ""));
      if (!competition) throw new SourceError("Competición no cubierta por el plan gratuito actual.", 400);
      const data = await cached(`fd:standings:${competition.code}`, 30 * 60_000, () =>
        footballData(`/competitions/${competition.code}/standings`),
      );
      const total = data?.standings?.find((s: any) => s.type === "TOTAL") ?? data?.standings?.[0];
      const table = (total?.table ?? []).map((row: any) => ({
        rank: row.position,
        team: { id: row.team.id, name: row.team.name, logo: row.team.crest ?? "" },
        points: row.points,
        goalsDiff: row.goalDifference,
        group: competition.name,
        form: row.form ?? "",
        status: "",
        description: "",
        all: {
          played: row.playedGames,
          win: row.won,
          draw: row.draw,
          lose: row.lost,
          goals: { for: row.goalsFor, against: row.goalsAgainst },
        },
      }));
      res.json({ leagueId: competition.code, leagueName: competition.name, standings: [table] });
    } catch (error) {
      const status = error instanceof SourceError ? error.status : 500;
      res.status(status).json({ error: error instanceof Error ? error.message : "Error interno del motor." });
    }
  });

  const telegramConfig = (): { token: string; chatId: string } => {
    const token = env("TELEGRAM_BOT_TOKEN");
    const chatId = env("TELEGRAM_CHAT_ID");
    if (!token || !chatId) {
      throw new SourceError("Telegram no está configurado en el servidor: faltan TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID en .env.", 503);
    }
    return { token, chatId };
  };

  app.post("/api/telegram/message", async (req, res) => {
    try {
      const { token, chatId } = telegramConfig();
      const text = String(req.body?.text ?? "").trim();
      if (!text) throw new SourceError("Falta el texto del mensaje.", 400);
      const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new SourceError(`Telegram rechazó el mensaje (HTTP ${response.status}).`, 502);
      res.json({ ok: true });
    } catch (error) {
      const status = error instanceof SourceError ? error.status : 500;
      res.status(status).json({ error: error instanceof Error ? error.message : "Error enviando a Telegram." });
    }
  });

  app.post("/api/telegram/photo", async (req, res) => {
    try {
      const { token, chatId } = telegramConfig();
      const image = String(req.body?.image ?? "");
      const base64 = image.includes(",") ? image.split(",")[1] : image;
      if (!base64) throw new SourceError("Falta la imagen.", 400);
      const form = new FormData();
      form.append("chat_id", chatId);
      form.append("photo", new Blob([Buffer.from(base64, "base64")], { type: "image/png" }), "kairo-pick.png");
      const response = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw new SourceError(`Telegram rechazó la foto (HTTP ${response.status}).`, 502);
      res.json({ ok: true });
    } catch (error) {
      const status = error instanceof SourceError ? error.status : 500;
      res.status(status).json({ error: error instanceof Error ? error.message : "Error enviando la foto a Telegram." });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.use((_req, res) => res.sendFile(path.join(distPath, "index.html")));
  }

  app.listen(port, "0.0.0.0", () => {
    console.log(`Kairo Picks local en http://localhost:${port}`);
  });
}

startServer().catch((error) => {
  console.error("No se pudo arrancar Kairo Picks:", error instanceof Error ? error.message : error);
  process.exit(1);
});
