import type { Match } from "../types";

/**
 * Registro de calibración Kairo (en el dispositivo).
 *
 * Cada vez que la app carga una jornada, guarda la primera probabilidad
 * que dio para cada partido programado (no se reescribe: es el pronóstico
 * honesto previo). Cuando ese partido aparece terminado en una carga
 * posterior, se cierra con el resultado real y se calculan por liga:
 * acierto del pick, confianza media, Brier y log-loss.
 *
 * Con 30+ partidos cerrados en una liga, si el modelo va sobrado de
 * confianza (confianza media > acierto), las probabilidades se encogen
 * hacia el reparto uniforme en esa liga. Antes de eso, solo se mide:
 * corregir con muestras pequeñas sería ruido, no calibración.
 */

const KEY = "kairo_calibration_v1";
const MAX_ENTRIES = 2000;

export interface CalibrationEntry {
  matchId: string;
  league: string;
  leagueCode: string;
  date: string;
  homeTeam: string;
  awayTeam: string;
  probabilities: Record<string, number>;
  pick: string;
  confidence: number;
  model: string;
  outcome?: string; // 'home' | 'draw' | 'away' al cerrarse
}

export interface LeagueCalibration {
  league: string;
  leagueCode: string;
  settled: number;
  pending: number;
  pickHitRate?: number;
  avgConfidence?: number;
  brier?: number;
  logLoss?: number;
  shrinkage: number; // 0 = sin ajuste; >0 = encogimiento aplicado
}

function load(): CalibrationEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function save(entries: CalibrationEntry[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(entries.slice(-MAX_ENTRIES)));
  } catch {
    // Sin almacenamiento (modo privado): la app sigue, solo no calibra.
  }
}

const outcomeOf = (match: Match): string | null => {
  if (match.status !== "finished" || !match.score) return null;
  const parts = match.score.split("-").map((p) => Number(p.trim()));
  if (parts.length !== 2 || parts.some((p) => Number.isNaN(p))) return null;
  return parts[0] > parts[1] ? "home" : parts[0] < parts[1] ? "away" : "draw";
};

/** Registra pronósticos nuevos y cierra los terminados. Idempotente. */
export function recordAndSettle(matches: Match[]): void {
  if (matches.length === 0) return;
  const entries = load();
  const byId = new Map(entries.map((e) => [e.matchId, e]));
  let changed = false;
  for (const match of matches) {
    const existing = byId.get(match.id);
    if (existing) {
      if (!existing.outcome) {
        const outcome = outcomeOf(match);
        if (outcome) {
          existing.outcome = outcome;
          changed = true;
        }
      }
      continue;
    }
    if (match.status === "scheduled" && match.prediction) {
      const entry: CalibrationEntry = {
        matchId: match.id,
        league: match.league,
        leagueCode: match.competitionCode ?? match.league,
        date: match.date ?? "",
        homeTeam: match.homeTeam,
        awayTeam: match.awayTeam,
        probabilities: match.prediction.probabilities,
        pick: match.prediction.pick,
        confidence: match.prediction.confidence,
        model: match.prediction.model,
      };
      entries.push(entry);
      byId.set(match.id, entry);
      changed = true;
    }
  }
  if (changed) save(entries);
}

export function leagueCalibration(leagueCode: string): LeagueCalibration {
  const entries = load().filter((e) => e.leagueCode === leagueCode);
  const settled = entries.filter((e) => e.outcome);
  const base: LeagueCalibration = {
    league: entries[0]?.league ?? leagueCode,
    leagueCode,
    settled: settled.length,
    pending: entries.length - settled.length,
    shrinkage: 0,
  };
  if (settled.length === 0) return base;
  const hits = settled.filter((e) => e.pick === e.outcome).length;
  const pickHitRate = hits / settled.length;
  const avgConfidence = settled.reduce((sum, e) => sum + e.confidence, 0) / settled.length;
  const brier =
    settled.reduce((sum, e) => {
      let score = 0;
      for (const [key, p] of Object.entries(e.probabilities)) {
        score += (p - (key === e.outcome ? 1 : 0)) ** 2;
      }
      return sum + score;
    }, 0) / settled.length;
  const logLoss =
    settled.reduce((sum, e) => sum - Math.log(Math.max(1e-9, e.probabilities[e.outcome as string] ?? 1e-9)), 0) /
    settled.length;
  // Ajuste solo con muestra seria y solo si sobra confianza.
  const shrinkage = settled.length >= 30 ? Math.min(0.15, Math.max(0, avgConfidence - pickHitRate)) : 0;
  return { ...base, pickHitRate, avgConfidence, brier, logLoss, shrinkage };
}

export function calibrationSummary(): LeagueCalibration[] {
  const codes = [...new Set(load().map((e) => e.leagueCode))];
  return codes
    .map((code) => leagueCalibration(code))
    .sort((a, b) => b.settled + b.pending - (a.settled + a.pending));
}

/** Encoge probabilidades hacia el uniforme si la liga lo pide (n≥30). */
export function applyCalibration(
  probabilities: Record<string, number>,
  leagueCode: string,
): { probabilities: Record<string, number>; shrinkage: number } {
  const { shrinkage } = leagueCalibration(leagueCode);
  if (shrinkage <= 0) return { probabilities, shrinkage: 0 };
  const keys = Object.keys(probabilities);
  const uniform = 1 / keys.length;
  const adjusted: Record<string, number> = {};
  for (const key of keys) {
    adjusted[key] = Math.round((probabilities[key] * (1 - shrinkage) + uniform * shrinkage) * 10000) / 10000;
  }
  return { probabilities: adjusted, shrinkage };
}
