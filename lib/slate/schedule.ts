// ─── Modelo del plan de rodaje y del DOOD ────────────────────────────────────
// Cálculos puros (sin Firestore ni PDF) a partir de días, secuencias,
// personajes y localizaciones: numeración del reparto, días con sus
// secuencias y el Day Out of Days con sus códigos.

import type { CharacterItem, DayItem, LocationItem, SceneItem } from "./production";
import { CHARACTER_ROLES, sortScenes } from "./production";

export interface ScheduleInput { days: DayItem[]; scenes: SceneItem[]; characters: CharacterItem[]; locations: LocationItem[] }

/** Reparto numerado como en un plan clásico: por tipo de papel y, dentro, por número de secuencias. */
export function numberCast(characters: CharacterItem[], scenes: SceneItem[]) {
  const count = new Map<string, number>();
  for (const s of scenes) for (const id of s.characterIds) count.set(id, (count.get(id) || 0) + 1);
  return [...characters]
    .filter((c) => count.has(c.id))
    .sort((a, b) => CHARACTER_ROLES.indexOf(a.role) - CHARACTER_ROLES.indexOf(b.role) || (count.get(b.id)! - count.get(a.id)!) || a.order - b.order)
    .map((c, i) => ({ ...c, number: i + 1 }));
}

export interface PlanDay { day: DayItem; index: number; scenes: SceneItem[]; eighths: number }

export function planDays({ days, scenes }: ScheduleInput): PlanDay[] {
  return [...days].sort((a, b) => a.order - b.order).map((day, index) => {
    const list = scenes.filter((s) => s.dayId === day.id).sort((a, b) => (a.dayOrder ?? 0) - (b.dayOrder ?? 0));
    return { day, index, scenes: list, eighths: list.reduce((n, s) => n + (s.eighths || 0), 0) };
  });
}

export const unplannedScenes = ({ days, scenes }: ScheduleInput) =>
  scenes.filter((s) => !s.dayId || !days.some((d) => d.id === s.dayId)).sort(sortScenes);

// ── DOOD ─────────────────────────────────────────────────────────────────────

export type DoodCode = "SW" | "W" | "WF" | "SWF" | "H";

/** Columna del DOOD: un día de rodaje o un día de descanso entre medias (fin de semana, festivo). */
export interface DoodColumn { date: string | null; dayIndex: number | null }

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * Si todos los días tienen fecha, el calendario va del primero al último
 * con los días sin rodaje como descanso. Si falta alguna fecha, solo los
 * días de rodaje en su orden.
 */
export function doodColumns(plan: PlanDay[]): DoodColumn[] {
  if (!plan.length) return [];
  if (plan.some((p) => !p.day.date)) return plan.map((p) => ({ date: p.day.date || null, dayIndex: p.index }));
  const byDate = new Map(plan.map((p) => [p.day.date, p.index]));
  const dates = plan.map((p) => p.day.date).sort();
  const cols: DoodColumn[] = [];
  for (let d = dates[0]; d <= dates[dates.length - 1]; d = addDays(d, 1)) cols.push({ date: d, dayIndex: byDate.has(d) ? byDate.get(d)! : null });
  return cols;
}

export interface DoodRow { id: string; codes: (DoodCode | "" | "rest")[]; start: number; end: number; worked: number; hold: number }

/**
 * Códigos de una fila: SW el primer día, WF el último, W entre medias, SWF
 * si solo trabaja un día y H los días de rodaje entre el primero y el último
 * en que no trabaja (si `holds`).
 */
export function doodRow(id: string, cols: DoodColumn[], worksOn: (dayIndex: number) => boolean, holds = true): DoodRow | null {
  const workCols = cols.map((c, i) => (c.dayIndex !== null && worksOn(c.dayIndex) ? i : -1)).filter((i) => i >= 0);
  if (!workCols.length) return null;
  const first = workCols[0], last = workCols[workCols.length - 1];
  let hold = 0;
  const codes = cols.map((c, i): DoodCode | "" | "rest" => {
    if (c.dayIndex === null) return "rest";
    if (workCols.includes(i)) return first === last ? "SWF" : i === first ? "SW" : i === last ? "WF" : "W";
    if (holds && i > first && i < last) { hold++; return "H"; }
    return "";
  });
  return { id, codes, start: first, end: last, worked: workCols.length, hold };
}
