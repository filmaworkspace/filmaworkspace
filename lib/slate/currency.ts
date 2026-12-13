// ─── Varias monedas en un presupuesto ────────────────────────────────────────
// Cada línea puede llevar su Tarifa en otra moneda (line.currency). El total
// de la línea siempre se guarda ya convertido a la moneda del presupuesto,
// así todas las sumas (Top Sheet, capítulos, exportaciones, envío a
// Contabilidad) siguen funcionando igual. Cuando cambia el cambio de una
// moneda, o se quita, hay que recalcular las líneas que la usan.

import { collection, doc, getDoc, getDocs, increment, query, where, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { computeLineTotal, evaluateFieldExpr, resolveGlobals, type BudgetingDetailLine, type BudgetingDraft } from "@/lib/budgeting";

/**
 * Recalcula las líneas en `code`. Con `rate` aplica el nuevo cambio; con null
 * (moneda quitada) las pasa a la moneda del presupuesto con la misma tarifa.
 * Devuelve cuántas líneas se han tocado.
 */
export async function recomputeCurrencyLines(draftId: string, draft: BudgetingDraft, code: string, rate: number | null): Promise<number> {
  const globals = resolveGlobals(draft.globals || []).values;
  const val = (expr: string | undefined, n: number) => (expr ? evaluateFieldExpr(expr, globals).value : n || 0);
  const accounts = await getDocs(collection(db, `budgetingDrafts/${draftId}/accounts`));
  const touched: { path: string; line: BudgetingDetailLine }[] = [];
  for (const a of accounts.docs) {
    const subs = await getDocs(collection(db, `budgetingDrafts/${draftId}/accounts/${a.id}/subchapters`));
    for (const s of subs.docs) {
      const base = `budgetingDrafts/${draftId}/accounts/${a.id}/subchapters/${s.id}/detailLines`;
      const snap = await getDocs(query(collection(db, base), where("currency", "==", code)));
      snap.docs.forEach((d) => touched.push({ path: `${base}/${d.id}`, line: { id: d.id, ...d.data() } as BudgetingDetailLine }));
    }
  }
  if (touched.length === 0) return 0;

  const deltas = new Map<string, number>();
  let batch = writeBatch(db);
  let n = 0;
  for (const { path, line } of touched) {
    const fx = rate ?? 1;
    const total = computeLineTotal(val(line.unitsExpr, line.units), val(line.multiplierExpr, line.multiplier), val(line.rateExpr, line.rate), fx);
    batch.update(doc(db, path), { total, fx, currency: rate == null ? null : code });
    if (line.routedTo && total !== line.total) {
      const key = `${line.routedTo.chapterId}/${line.routedTo.subchapterId}`;
      deltas.set(key, (deltas.get(key) || 0) + total - (line.total || 0));
    }
    if (++n % 400 === 0) { await batch.commit(); batch = writeBatch(db); }
  }
  for (const [key, delta] of Array.from(deltas.entries())) {
    const [chapterId, subId] = key.split("/");
    const ref = doc(db, `budgetingDrafts/${draftId}/accounts/${chapterId}/subchapters`, subId);
    if ((await getDoc(ref)).exists()) batch.update(ref, { receivedTotal: increment(delta) });
  }
  await batch.commit();
  return touched.length;
}
