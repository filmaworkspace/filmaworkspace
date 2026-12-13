// ─── Recalcular líneas guardadas ─────────────────────────────────────────────
// El total de cada línea se guarda ya calculado (y convertido a la moneda del
// presupuesto), así todas las sumas (Top Sheet, capítulos, exportaciones,
// envío a Contabilidad) funcionan igual. Cuando cambia algo de lo que depende
// (el valor de un Global, el cambio de una moneda) hay que recalcular las
// líneas afectadas y mantener al día lo redirigido a otros subcapítulos.

import { collection, doc, getDoc, getDocs, increment, query, where, writeBatch, type Query } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { computeLineTotal, evaluateFieldExpr, lineFx, resolveGlobals, type BudgetingDetailLine, type BudgetingGlobal } from "@/lib/budgeting";

type LinePatch = { fx?: number; currency?: string | null };

async function recomputeLines(
  draftId: string,
  globals: BudgetingGlobal[],
  pick: (base: string) => Query,
  keep: (l: BudgetingDetailLine) => boolean,
  patchOf: (l: BudgetingDetailLine) => LinePatch,
): Promise<number> {
  const gv = resolveGlobals(globals).values;
  const val = (expr: string | undefined, n: number) => (expr ? evaluateFieldExpr(expr, gv).value : n || 0);
  const accounts = await getDocs(collection(db, `budgetingDrafts/${draftId}/accounts`));
  const touched: { path: string; line: BudgetingDetailLine }[] = [];
  for (const a of accounts.docs) {
    const subs = await getDocs(collection(db, `budgetingDrafts/${draftId}/accounts/${a.id}/subchapters`));
    for (const s of subs.docs) {
      const base = `budgetingDrafts/${draftId}/accounts/${a.id}/subchapters/${s.id}/detailLines`;
      const snap = await getDocs(pick(base));
      snap.docs.forEach((d) => {
        const line = { id: d.id, ...d.data() } as BudgetingDetailLine;
        if (!line.isTextLine && keep(line)) touched.push({ path: `${base}/${d.id}`, line });
      });
    }
  }

  const deltas = new Map<string, number>();
  let batch = writeBatch(db);
  let pending = 0, changed = 0;
  for (const { path, line } of touched) {
    const patch = patchOf(line);
    const fx = patch.fx ?? lineFx(line);
    const units = val(line.unitsExpr, line.units), multiplier = val(line.multiplierExpr, line.multiplier), rate = val(line.rateExpr, line.rate);
    const total = computeLineTotal(units, multiplier, rate, fx);
    const same = total === line.total && units === line.units && multiplier === line.multiplier && rate === line.rate;
    if (same && !("currency" in patch)) continue;
    batch.update(doc(db, path), { total, units, multiplier, rate, ...patch });
    changed++;
    if (line.routedTo && total !== line.total) {
      const key = `${line.routedTo.chapterId}/${line.routedTo.subchapterId}`;
      deltas.set(key, (deltas.get(key) || 0) + total - (line.total || 0));
    }
    if (++pending === 400) { await batch.commit(); batch = writeBatch(db); pending = 0; }
  }
  for (const [key, delta] of Array.from(deltas.entries())) {
    const [chapterId, subId] = key.split("/");
    const ref = doc(db, `budgetingDrafts/${draftId}/accounts/${chapterId}/subchapters`, subId);
    if ((await getDoc(ref)).exists()) batch.update(ref, { receivedTotal: increment(delta) });
  }
  await batch.commit();
  return changed;
}

/**
 * Recalcula las líneas en `code`. Con `rate` aplica el nuevo cambio; con null
 * (moneda quitada) las pasa a la moneda del presupuesto con la misma tarifa.
 */
export function recomputeCurrencyLines(draftId: string, draft: { globals?: BudgetingGlobal[] }, code: string, rate: number | null): Promise<number> {
  return recomputeLines(draftId, draft.globals || [], (base) => query(collection(db, base), where("currency", "==", code)), () => true,
    () => (rate == null ? { fx: 1, currency: null } : { fx: rate, currency: code }));
}

/** Recalcula las líneas con fórmula (tras cambiar o borrar Globales). */
export function recomputeFormulaLines(draftId: string, globals: BudgetingGlobal[]): Promise<number> {
  return recomputeLines(draftId, globals, (base) => query(collection(db, base)), (l) => !!(l.unitsExpr || l.multiplierExpr || l.rateExpr), () => ({}));
}
