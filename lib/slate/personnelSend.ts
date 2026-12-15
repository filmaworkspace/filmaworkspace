// ─── Mesa de personal › Enviar al presupuesto ───────────────────────────────
// Compara lo que la mesa quiere tener en el presupuesto (buildSendPlan) con
// las líneas que ya hay, para enseñar la diferencia antes de enviar, y luego
// escribe solo lo que cambia. Cada línea enviada queda vinculada a la mesa
// por `personnelKey`; si alguien cambia su importe a mano queda
// «desvinculada» y no se pisa salvo que se vuelva a vincular.

import { addDoc, collection, doc, getDoc, increment, serverTimestamp, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { BudgetingAccount, BudgetingDetailLine, BudgetingFringe, BudgetingSubchapter } from "@/lib/budgeting";
import { accountOf, chapterOf } from "@/lib/slate/personnel";
import type { PlannedLine } from "@/lib/slate/personnelRoutes";

export interface BudgetStructure {
  chapters: BudgetingAccount[];
  subsByChapter: Record<string, BudgetingSubchapter[]>;
  linesBySub: Record<string, BudgetingDetailLine[]>;
}

export type DiffStatus = "new" | "adopt" | "update" | "same" | "detached" | "remove";
export const DIFF_LABEL: Record<DiffStatus, string> = {
  new: "Nueva", adopt: "Sustituye", update: "Cambia", same: "Igual", detached: "Desvinculada", remove: "Se quita",
};

export interface DiffItem {
  key: string;
  status: DiffStatus;
  code: string;
  description: string;
  before: number;
  after: number;
  planned?: PlannedLine;
  chapterId?: string;
  subId?: string;
  line?: BudgetingDetailLine;
  /** Hay que crear la cuenta (o el capítulo) de destino. */
  createSub?: boolean;
  createChapter?: boolean;
}

const near = (a: number, b: number) => Math.abs((a || 0) - (b || 0)) < 0.01;
export const personnelFringeId = (pct: number) => `pers_${pct.toFixed(2).replace(".", "_")}`;

function findSub(s: BudgetStructure, code: string): { chapterId: string; sub: BudgetingSubchapter } | null {
  for (const c of s.chapters) for (const sub of s.subsByChapter[c.id] || []) if (sub.code === code) return { chapterId: c.id, sub };
  return null;
}

export function computeSendDiff(plan: PlannedLine[], s: BudgetStructure): DiffItem[] {
  const linked = new Map<string, { chapterId: string; subId: string; line: BudgetingDetailLine }>();
  for (const c of s.chapters) for (const sub of s.subsByChapter[c.id] || []) for (const line of s.linesBySub[sub.id] || []) {
    if (line.personnelKey) linked.set(line.personnelKey, { chapterId: c.id, subId: sub.id, line });
  }
  const codeCount = new Map<string, number>();
  for (const p of plan) codeCount.set(p.code, (codeCount.get(p.code) || 0) + 1);
  const adopted = new Set<string>();
  const out: DiffItem[] = [];
  // Líneas enviadas con una clave que ya no existe (se cambiaron las reglas):
  // si el código coincide con una sola línea del plan, se reutilizan.
  const planKeys = new Set(plan.map((p) => p.key));
  const orphansByCode = new Map<string, string[]>();
  for (const [key, have] of linked) if (!planKeys.has(key)) orphansByCode.set(have.line.code, [...(orphansByCode.get(have.line.code) || []), key]);
  const rekeyed = new Set<string>();

  for (const p of plan) {
    let have = linked.get(p.key);
    if (!have) {
      // Con varias líneas del plan en el mismo código, solo si coincide la descripción.
      const unique = codeCount.get(p.code) === 1;
      const orphan = (orphansByCode.get(p.code) || []).find((k) => !rekeyed.has(k) && (unique || linked.get(k)!.line.description === p.description));
      if (orphan) { rekeyed.add(orphan); have = linked.get(orphan); }
    }
    if (have) {
      const l = have.line;
      const detached = l.personnelSent != null && !near(l.total, l.personnelSent);
      const wantFringe = p.fringePct != null ? personnelFringeId(p.fringePct) : null;
      const hasFringe = (l.fringeIds || []).find((id) => id.startsWith("pers_")) || null;
      const same = l.personnelKey === p.key && near(l.total, p.total) && near(l.units, p.units) && near(l.rate, p.rate) && l.code === p.code && wantFringe === hasFringe;
      out.push({ key: p.key, status: detached ? "detached" : same ? "same" : "update", code: p.code, description: p.description, before: l.total || 0, after: p.total, planned: p, chapterId: have.chapterId, subId: have.subId, line: l });
      continue;
    }
    const subCode = accountOf(p.code);
    const target = findSub(s, subCode);
    if (target) {
      // Si la cuenta ya tiene una línea con ese código (la del puesto en la
      // plantilla del presupuesto), la mesa la ocupa en vez de duplicarla.
      const existing = codeCount.get(p.code) === 1
        ? (s.linesBySub[target.sub.id] || []).find((l) => l.code === p.code && !l.personnelKey && !l.isTextLine && !l.isSubtotal && !adopted.has(l.id))
        : undefined;
      if (existing) {
        adopted.add(existing.id);
        out.push({ key: p.key, status: "adopt", code: p.code, description: p.description, before: existing.total || 0, after: p.total, planned: p, chapterId: target.chapterId, subId: target.sub.id, line: existing });
      } else {
        out.push({ key: p.key, status: "new", code: p.code, description: p.description, before: 0, after: p.total, planned: p, chapterId: target.chapterId, subId: target.sub.id });
      }
      continue;
    }
    const ch = s.chapters.find((c) => c.code === chapterOf(p.code));
    out.push({ key: p.key, status: "new", code: p.code, description: p.description, before: 0, after: p.total, planned: p, chapterId: ch?.id, createSub: true, createChapter: !ch });
  }
  const planned = new Set(plan.map((p) => p.key));
  for (const [key, have] of linked) {
    if (planned.has(key) || rekeyed.has(key)) continue;
    out.push({ key, status: "remove", code: have.line.code, description: have.line.description, before: have.line.total || 0, after: 0, chapterId: have.chapterId, subId: have.subId, line: have.line });
  }
  return out.sort((a, b) => a.code.localeCompare(b.code, "es", { numeric: true }) || a.key.localeCompare(b.key));
}

/** Cambios que faltan por enviar (sin contar las desvinculadas, que no se tocan). */
export const pendingCount = (diff: DiffItem[]) => diff.filter((d) => d.status !== "same" && d.status !== "detached").length;

const CHAPTER_LABEL: Record<string, string> = { ss: "Seguros y cargas sociales", ss_overtime: "Seguros y cargas sociales", overtime: "Personal técnico", salary: "Personal" };
const SUB_LABEL: Record<string, string> = { ss: "Cargas sociales", ss_overtime: "Cargas sociales", overtime: "Horas extra", salary: "Personal" };

export async function applySend(draftId: string, diff: DiffItem[], opts: { relink: Set<string>; fringes: BudgetingFringe[]; structure: BudgetStructure }): Promise<number> {
  const base = `budgetingDrafts/${draftId}/accounts`;
  const chapterIds = new Map(opts.structure.chapters.map((c) => [c.code, c.id]));
  const subIds = new Map<string, { chapterId: string; subId: string }>();
  for (const c of opts.structure.chapters) for (const s of opts.structure.subsByChapter[c.id] || []) subIds.set(s.code, { chapterId: c.id, subId: s.id });
  const maxOrder = (list: { order?: number }[]) => list.reduce((m, x) => Math.max(m, x.order || 0), 0);
  let chOrder = maxOrder(opts.structure.chapters);

  // Fringes de SS efectiva (plantilla «fringes»).
  const wanted = new Map<string, number>();
  for (const d of diff) if (d.planned?.fringePct != null) wanted.set(personnelFringeId(d.planned.fringePct), d.planned.fringePct);
  const nextFringes: BudgetingFringe[] = [
    ...opts.fringes.filter((f) => !f.fromPersonnel),
    ...[...wanted].sort((a, b) => a[1] - b[1]).map(([id, pct]) => ({ id, code: `SS${pct.toFixed(2)}`, label: `Seguridad Social efectiva ${pct.toLocaleString("es-ES", { minimumFractionDigits: 2 })} %`, type: "percent" as const, percent: pct, scope: "subchapter" as const, fromPersonnel: true })),
  ];
  const fringesChanged = JSON.stringify(nextFringes) !== JSON.stringify(opts.fringes);
  if (fringesChanged) await updateDoc(doc(db, "budgetingDrafts", draftId), { fringes: nextFringes, updatedAt: serverTimestamp() });

  const ensureSub = async (code: string, concept: string, label: string): Promise<{ chapterId: string; subId: string }> => {
    const subCode = accountOf(code);
    const have = subIds.get(subCode);
    if (have) return have;
    const chCode = chapterOf(code);
    let chapterId = chapterIds.get(chCode);
    if (!chapterId) {
      // En su sitio por código: justo después del capítulo anterior.
      const prev = [...opts.structure.chapters].filter((c) => c.code.localeCompare(chCode, "es", { numeric: true }) < 0).sort((a, b) => (a.order || 0) - (b.order || 0)).at(-1);
      const order = prev ? (prev.order || 0) + 0.5 : ++chOrder;
      const ref = await addDoc(collection(db, base), { code: chCode, description: CHAPTER_LABEL[concept] || label || `Capítulo ${chCode}`, category: null, createdAt: serverTimestamp(), order });
      chapterId = ref.id;
      chapterIds.set(chCode, chapterId);
    }
    const subs = opts.structure.subsByChapter[chapterId] || [];
    const ref = await addDoc(collection(db, `${base}/${chapterId}/subchapters`), { code: subCode, description: SUB_LABEL[concept] || label || "Personal", createdAt: serverTimestamp(), order: maxOrder(subs) + 1 });
    const v = { chapterId, subId: ref.id };
    subIds.set(subCode, v);
    return v;
  };

  const orderBySub = new Map<string, number>();
  const nextOrder = (subId: string) => {
    const cur = orderBySub.get(subId) ?? maxOrder(opts.structure.linesBySub[subId] || []);
    orderBySub.set(subId, cur + 1);
    return cur + 1;
  };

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
    if (d.status === "same") continue;
    if (d.status === "detached" && !opts.relink.has(d.key)) continue;
    if (d.status === "remove") {
      if (d.chapterId && d.subId && d.line) {
        batch.delete(doc(db, `${base}/${d.chapterId}/subchapters/${d.subId}/detailLines`, d.line.id));
        route(d.line, -(d.line.total || 0));
        pending++; written++;
      }
    } else {
      const p = d.planned!;
      const fringeId = p.fringePct != null ? personnelFringeId(p.fringePct) : null;
      const keepFringes = (d.line?.fringeIds || []).filter((id) => !id.startsWith("pers_"));
      const fields = {
        code: p.code, description: d.line && d.status === "adopt" ? d.line.description || p.description : p.description,
        units: p.units, unit: p.unit, multiplier: 1, rate: p.rate, total: p.total,
        unitsExpr: null, multiplierExpr: null, rateExpr: null, currency: null, fx: 1,
        fringeIds: fringeId ? [...keepFringes, fringeId] : keepFringes,
        personnelKey: p.key, personnelSent: p.total,
        tags: Array.from(new Set([...(d.line?.tags || []), "personal"])),
      };
      if (d.line && d.chapterId && d.subId) {
        batch.update(doc(db, `${base}/${d.chapterId}/subchapters/${d.subId}/detailLines`, d.line.id), fields);
        route(d.line, p.total - (d.line.total || 0));
      } else {
        await flush();
        const t = d.createSub || !d.subId || !d.chapterId ? await ensureSub(p.code, p.concept, p.description) : { chapterId: d.chapterId, subId: d.subId };
        batch.set(doc(collection(db, `${base}/${t.chapterId}/subchapters/${t.subId}/detailLines`)), { ...fields, notes: "", routedTo: null, createdAt: serverTimestamp(), order: nextOrder(t.subId) });
      }
      pending++; written++;
    }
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
