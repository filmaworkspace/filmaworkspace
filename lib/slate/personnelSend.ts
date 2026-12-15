// ─── Mesa de personal › Enviar al presupuesto ───────────────────────────────
// La mesa no crea nada en el presupuesto: reparte importes en líneas que ya
// existen. Todo lo que va a un mismo código se junta en una sola asignación
// y se escribe en la línea con ese código; si no hay ninguna, se avisa y no
// se envía. Cada línea rellenada queda vinculada a la mesa por
// `personnelKey`; si alguien cambia su importe a mano queda «desvinculada» y
// no se pisa salvo que se vuelva a vincular. Una línea que la mesa rellenó y
// ya no recibe nada se pone a 0 (no se borra).

import { doc, getDoc, increment, serverTimestamp, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { BudgetingAccount, BudgetingDetailLine, BudgetingFringe, BudgetingSubchapter } from "@/lib/budgeting";
import type { PlannedLine } from "@/lib/slate/personnelRoutes";

export interface BudgetStructure {
  chapters: BudgetingAccount[];
  subsByChapter: Record<string, BudgetingSubchapter[]>;
  linesBySub: Record<string, BudgetingDetailLine[]>;
}

export type DiffStatus = "adopt" | "update" | "same" | "detached" | "clear" | "missing";
export const DIFF_LABEL: Record<DiffStatus, string> = {
  adopt: "Se asigna", update: "Cambia", same: "Igual", detached: "Desvinculada", clear: "Se pone a 0", missing: "No existe",
};

export interface DiffItem {
  key: string;
  status: DiffStatus;
  code: string;
  /** Descripción de la línea del presupuesto (o la propuesta, si no existe). */
  description: string;
  before: number;
  after: number;
  planned?: PlannedLine;
  chapterId?: string;
  subId?: string;
  line?: BudgetingDetailLine;
  /** Hay más de una línea con ese código: se usa la primera. */
  duplicated?: boolean;
}

const near = (a: number, b: number) => Math.abs((a || 0) - (b || 0)) < 0.01;
const r2 = (n: number) => Math.round(n * 100) / 100;
export const personnelFringeId = (pct: number) => `pers_${pct.toFixed(2).replace(".", "_")}`;
export const assignKey = (code: string) => `code:${code}`;

/** Junta lo que va a un mismo código: una asignación por línea del presupuesto. */
export function mergeByCode(plan: PlannedLine[]): PlannedLine[] {
  const by = new Map<string, PlannedLine[]>();
  for (const p of plan) by.set(p.code, [...(by.get(p.code) || []), p]);
  return [...by].map(([code, list]) => {
    if (list.length === 1) return { ...list[0], key: assignKey(code) };
    const total = r2(list.reduce((a, p) => a + p.total, 0));
    const unit = list.every((p) => p.unit === list[0].unit && p.unit !== "Fijo") ? list[0].unit : null;
    const units = unit ? r2(list.reduce((a, p) => a + p.units, 0)) : 1;
    const withPct = list.filter((p) => p.fringePct != null);
    const fringePct = withPct.length
      ? Math.round((withPct.reduce((a, p) => a + p.fringePct! * p.total, 0) / (withPct.reduce((a, p) => a + p.total, 0) || 1)) * 100) / 100
      : undefined;
    return {
      ...list[0], key: assignKey(code), total, unit: unit || "Fijo", units,
      rate: unit && units ? Math.round((total / units) * 10000) / 10000 : total,
      description: list.map((p) => p.description).filter((d, i, a) => a.indexOf(d) === i).join(" + "),
      rowIds: [...new Set(list.flatMap((p) => p.rowIds))],
      ...(fringePct != null ? { fringePct } : {}),
    };
  });
}

export function computeSendDiff(planLines: PlannedLine[], s: BudgetStructure): DiffItem[] {
  const plan = mergeByCode(planLines);
  const byCode = new Map<string, { chapterId: string; subId: string; line: BudgetingDetailLine }[]>();
  const linked: { chapterId: string; subId: string; line: BudgetingDetailLine }[] = [];
  for (const c of s.chapters) for (const sub of s.subsByChapter[c.id] || []) for (const line of s.linesBySub[sub.id] || []) {
    if (line.isTextLine || line.isSubtotal || (line as { isSeparator?: boolean }).isSeparator) continue;
    const at = { chapterId: c.id, subId: sub.id, line };
    byCode.set(line.code, [...(byCode.get(line.code) || []), at]);
    if (line.personnelKey) linked.push(at);
  }
  const out: DiffItem[] = [];
  const used = new Set<string>();
  for (const p of plan) {
    const cands = byCode.get(p.code) || [];
    const have = cands.find((c) => c.line.personnelKey) || cands[0];
    if (!have) {
      out.push({ key: p.key, status: "missing", code: p.code, description: p.description, before: 0, after: p.total, planned: p });
      continue;
    }
    used.add(have.line.id);
    const l = have.line;
    const wasLinked = !!l.personnelKey;
    const detached = wasLinked && l.personnelSent != null && !near(l.total, l.personnelSent);
    const wantFringe = p.fringePct != null ? personnelFringeId(p.fringePct) : null;
    const hasFringe = (l.fringeIds || []).find((id) => id.startsWith("pers_")) || null;
    const same = l.personnelKey === p.key && near(l.total, p.total) && near(l.units, p.units) && near(l.rate, p.rate) && wantFringe === hasFringe;
    out.push({
      key: p.key, status: detached ? "detached" : same ? "same" : wasLinked ? "update" : "adopt",
      code: p.code, description: l.description || p.description, before: l.total || 0, after: p.total, planned: p,
      chapterId: have.chapterId, subId: have.subId, line: l, duplicated: cands.length > 1,
    });
  }
  for (const have of linked) {
    if (used.has(have.line.id)) continue;
    const l = have.line;
    const zero = near(l.total, 0) && !(l.fringeIds || []).some((id) => id.startsWith("pers_"));
    out.push({ key: l.personnelKey!, status: zero ? "same" : "clear", code: l.code, description: l.description, before: l.total || 0, after: 0, chapterId: have.chapterId, subId: have.subId, line: l });
  }
  return out.sort((a, b) => a.code.localeCompare(b.code, "es", { numeric: true }) || a.key.localeCompare(b.key));
}

/** Cambios que faltan por enviar (sin las desvinculadas, que no se tocan, ni lo que no existe). */
export const pendingCount = (diff: DiffItem[]) => diff.filter((d) => d.status !== "same" && d.status !== "detached" && d.status !== "missing").length;

export async function applySend(draftId: string, diff: DiffItem[], opts: { relink: Set<string>; fringes: BudgetingFringe[]; structure: BudgetStructure }): Promise<number> {
  const base = `budgetingDrafts/${draftId}/accounts`;

  // Fringes de SS efectiva (conceptos «fringe»).
  const wanted = new Map<string, number>();
  for (const d of diff) if (d.status !== "missing" && d.planned?.fringePct != null) wanted.set(personnelFringeId(d.planned.fringePct), d.planned.fringePct);
  const nextFringes: BudgetingFringe[] = [
    ...opts.fringes.filter((f) => !f.fromPersonnel),
    ...[...wanted].sort((a, b) => a[1] - b[1]).map(([id, pct]) => ({ id, code: `SS${pct.toFixed(2)}`, label: `Seguridad Social efectiva ${pct.toLocaleString("es-ES", { minimumFractionDigits: 2 })} %`, type: "percent" as const, percent: pct, scope: "subchapter" as const, fromPersonnel: true })),
  ];
  const fringesChanged = JSON.stringify(nextFringes) !== JSON.stringify(opts.fringes);
  if (fringesChanged) await updateDoc(doc(db, "budgetingDrafts", draftId), { fringes: nextFringes, updatedAt: serverTimestamp() });

  let batch = writeBatch(db);
  let pending = 0, written = 0;
  const flush = async () => { if (pending) { await batch.commit(); batch = writeBatch(db); pending = 0; } };
  const routed = new Map<string, number>();
  const route = (line: BudgetingDetailLine | undefined, delta: number) => {
    if (!line?.routedTo || !delta) return;
    const k = `${line.routedTo.chapterId}/${line.routedTo.subchapterId}`;
    routed.set(k, (routed.get(k) || 0) + delta);
  };

  for (const d of diff) {
    if (d.status === "same" || d.status === "missing") continue;
    if (d.status === "detached" && !opts.relink.has(d.key)) continue;
    if (!d.line || !d.chapterId || !d.subId) continue;
    const ref = doc(db, `${base}/${d.chapterId}/subchapters/${d.subId}/detailLines`, d.line.id);
    const keepFringes = (d.line.fringeIds || []).filter((id) => !id.startsWith("pers_"));
    if (d.status === "clear") {
      batch.update(ref, { units: 0, rate: 0, total: 0, unitsExpr: null, rateExpr: null, fringeIds: keepFringes, personnelKey: null, personnelSent: null });
      route(d.line, -(d.line.total || 0));
    } else {
      const p = d.planned!;
      const fringeId = p.fringePct != null ? personnelFringeId(p.fringePct) : null;
      batch.update(ref, {
        units: p.units, unit: p.unit, multiplier: 1, rate: p.rate, total: p.total,
        unitsExpr: null, multiplierExpr: null, rateExpr: null, currency: null, fx: 1,
        fringeIds: fringeId ? [...keepFringes, fringeId] : keepFringes,
        personnelKey: p.key, personnelSent: p.total,
        tags: Array.from(new Set([...(d.line.tags || []), "personal"])),
      });
      route(d.line, p.total - (d.line.total || 0));
    }
    pending++; written++;
    if (pending >= 400) await flush();
  }
  for (const [k, delta] of routed) {
    const [chapterId, subId] = k.split("/");
    const ref = doc(db, `${base}/${chapterId}/subchapters`, subId);
    if ((await getDoc(ref)).exists()) { batch.update(ref, { receivedTotal: increment(delta) }); pending++; }
  }
  await flush();
  await updateDoc(doc(db, "budgetingDrafts", draftId), { updatedAt: serverTimestamp() }).catch(() => {});
  return written + (fringesChanged ? 1 : 0);
}
