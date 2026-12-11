// ─── Escenarios de plan de rodaje ────────────────────────────────────────────
// Cada proyecto puede tener varias versiones del plan (por ejemplo "Con lluvia"
// o "Sin la localización del faro"). Solo una está activa: sus días son los
// elementos `day` y sus asignaciones viven en cada secuencia, así el resto de
// Slate (presupuesto, DOOD, exportaciones) no tiene que saber nada de esto.
// Cambiar de escenario guarda el plan vivo en el activo y vuelca el elegido.

import { collection, doc, writeBatch, type DocumentReference } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { DayItem, SceneItem, ScheduleItem } from "@/lib/slate/production";

export type PlanSnapshot = Pick<ScheduleItem, "days" | "assignments">;

/** Copia del plan vivo: días y en qué día (y orden) está cada secuencia. */
export function snapshotPlan(days: DayItem[], scenes: SceneItem[]): PlanSnapshot {
  const ids = new Set(days.map((d) => d.id));
  const assignments: PlanSnapshot["assignments"] = {};
  for (const s of scenes) if (s.dayId && ids.has(s.dayId)) assignments[s.id] = { dayId: s.dayId, dayOrder: s.dayOrder ?? 0 };
  return {
    days: [...days].sort((a, b) => a.order - b.order).map(({ kind: _k, ...d }) => ({ ...d, callTime: d.callTime || "", place: d.place || "" })),
    assignments,
  };
}

/** Rango de fechas y número de días de un plan, para mostrarlo en el selector. */
export function planSummary(p: PlanSnapshot) {
  const dates = p.days.map((d) => d.date).filter(Boolean).sort();
  return { days: p.days.length, scenes: Object.keys(p.assignments).length, from: dates[0] || "", to: dates.at(-1) || "" };
}

/** Escrituras para pasar del plan vivo al plan `target` (pura, para poder probarla). */
export function switchWrites(live: { days: DayItem[]; scenes: SceneItem[] }, target: PlanSnapshot) {
  const keep = new Set(target.days.map((d) => d.id));
  const deleteDays = live.days.filter((d) => !keep.has(d.id)).map((d) => d.id);
  const setDays = target.days.map((d) => ({ id: d.id, data: { ...d, id: undefined, kind: "day" as const } }));
  const sceneUpdates: { id: string; patch: { dayId: string | null; dayOrder: number | null } }[] = [];
  for (const s of live.scenes) {
    const a = target.assignments[s.id];
    const dayId = a && keep.has(a.dayId) ? a.dayId : null;
    const dayOrder = dayId ? a.dayOrder : null;
    if ((s.dayId || null) !== dayId || (dayId && (s.dayOrder ?? null) !== dayOrder)) sceneUpdates.push({ id: s.id, patch: { dayId, dayOrder } });
  }
  return { deleteDays, setDays, sceneUpdates };
}

type Op = (b: ReturnType<typeof writeBatch>) => void;
async function commitAll(ops: Op[]) {
  for (let i = 0; i < ops.length; i += 450) {
    const b = writeBatch(db);
    ops.slice(i, i + 450).forEach((op) => op(b));
    await b.commit();
  }
}
const items = (draftId: string) => collection(db, `budgetingDrafts/${draftId}/slateItems`);
const stamp = () => new Date().toISOString();
const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/**
 * Activa `targetId`. Si aún no hay escenarios guardados, el plan vivo se guarda
 * primero como "Principal" para no perderlo.
 */
export async function switchScenario(draftId: string, live: { days: DayItem[]; scenes: SceneItem[] }, scenarios: ScheduleItem[], targetId: string) {
  const target = scenarios.find((s) => s.id === targetId);
  if (!target || target.active) return;
  const current = scenarios.find((s) => s.active);
  const snap = snapshotPlan(live.days, live.scenes);
  const ops: Op[] = [];
  if (current) {
    ops.push((b) => b.update(doc(items(draftId), current.id), { ...snap, active: false, updatedAt: stamp() }));
  } else {
    const ref = doc(items(draftId));
    ops.push((b) => b.set(ref, { kind: "schedule", order: 0, name: "Principal", active: false, ...snap, updatedAt: stamp() }));
  }
  const w = switchWrites(live, target);
  for (const id of w.deleteDays) ops.push((b) => b.delete(doc(items(draftId), id)));
  for (const d of w.setDays) ops.push((b) => b.set(doc(items(draftId), d.id), clean(d.data)));
  for (const u of w.sceneUpdates) ops.push((b) => b.update(doc(items(draftId), u.id), u.patch));
  ops.push((b) => b.update(doc(items(draftId), target.id), { active: true }));
  await commitAll(ops);
}

/** Nuevo escenario (copia del plan vivo o vacío) y lo deja activo. */
export async function createScenario(draftId: string, live: { days: DayItem[]; scenes: SceneItem[] }, scenarios: ScheduleItem[], name: string, mode: "copy" | "empty") {
  const order = scenarios.length ? Math.max(...scenarios.map((s) => s.order ?? 0)) + 1 : 1;
  let plan: PlanSnapshot = { days: [], assignments: {} };
  if (mode === "copy") {
    // Días con ids nuevos: cada escenario es independiente aunque parta de otro
    const snap = snapshotPlan(live.days, live.scenes);
    const ids = new Map(snap.days.map((d) => [d.id, doc(items(draftId)).id]));
    plan = {
      days: snap.days.map((d) => ({ ...d, id: ids.get(d.id)! })),
      assignments: Object.fromEntries(Object.entries(snap.assignments).map(([k, a]) => [k, { ...a, dayId: ids.get(a.dayId)! }])),
    };
  }
  const ref: DocumentReference = doc(items(draftId));
  const b = writeBatch(db);
  b.set(ref, { kind: "schedule", order, name, active: false, ...plan, updatedAt: stamp() });
  await b.commit();
  await switchScenario(draftId, live, [...scenarios, { id: ref.id, kind: "schedule", order, name, active: false, ...plan }], ref.id);
  return ref.id;
}

/** Borra un escenario; si es el activo, antes se pasa a otro. */
export async function deleteScenario(draftId: string, live: { days: DayItem[]; scenes: SceneItem[] }, scenarios: ScheduleItem[], id: string) {
  const s = scenarios.find((x) => x.id === id);
  if (!s) return;
  if (s.active) {
    const other = scenarios.find((x) => x.id !== id);
    if (!other) return;
    await switchScenario(draftId, live, scenarios, other.id);
  }
  const b = writeBatch(db);
  b.delete(doc(items(draftId), id));
  await b.commit();
}
