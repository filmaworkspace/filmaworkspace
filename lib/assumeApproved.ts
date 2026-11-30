// ─── Supuesto «todo aprobado» (informes) ─────────────────────────────────────
// Para sacar el cost sin esperar a las aprobaciones: una copia de los
// documentos en la que todo lo que está en circuito cuenta como aprobado y
// procesado. Solo en memoria, para informes: no se guarda nada.
//
//  · POs pendientes de aprobación → aprobadas (comprometen).
//  · Facturas vivas (no borradores, anuladas ni rechazadas) → aprobadas,
//    codificadas y contabilizadas (realizan).
//  · Caja: gastos pendientes → contabilizados; sobres de transferencia → liquidados.
// Lo que no es un trámite pendiente no cambia: borradores, rechazados y anulados.

import { computeLedger, invoiceAlive, normalizeSettings, type LedgerInput } from "@/lib/budgetLedger";

type D = Record<string, any>;
const NOW = () => new Date();

export function assumePo<T extends D>(po: T): T {
  if (po.status !== "pending") return po;
  return { ...po, status: "approved", approvedAt: po.approvedAt || NOW(), approvalStatus: "approved", assumedApproved: true };
}

export function assumeInvoice<T extends D>(inv: T): T {
  if (!invoiceAlive(inv)) return inv;
  const pendingApproval = !inv.approvedAt || inv.approvalStatus === "pending" || ["pending", "pending_approval"].includes(inv.status);
  const now = NOW();
  return {
    ...inv,
    approvalStatus: "approved",
    approvedAt: inv.approvedAt || now,
    codedAt: inv.codedAt || now,
    accountedAt: inv.accountedAt || now,
    status: ["pending", "pending_approval", "received", "registered"].includes(inv.status) ? "approved" : inv.status,
    assumedApproved: pendingApproval || !inv.codedAt || undefined,
  };
}

const boxDone = <T extends D>(e: T): T => (e.status === "pending" || e.status === "reviewed" ? { ...e, status: "accounted", assumedApproved: true } : e);

export function assumeLedgerInput(input: LedgerInput): LedgerInput {
  return {
    pos: input.pos.map(assumePo),
    invoices: input.invoices.map(assumeInvoice),
    cardExpenses: (input.cardExpenses || []).map(boxDone),
    transferExpenses: input.transferExpenses || [],
    transferEnvelopes: (input.transferEnvelopes || []).map((e) => (e.status === "draft" || e.status === "pending_approval" ? { ...e, status: "settled", assumedApproved: true } : e)),
    cashMovements: (input.cashMovements || []).map(boxDone),
  };
}

/** Libro de presupuesto calculado en el navegador con el supuesto «todo aprobado». */
export async function loadLedgerAssumingApproved(projectId: string) {
  const { collection, doc, getDoc, getDocs } = await import("firebase/firestore");
  const { db } = await import("@/lib/firebase");
  const base = `projects/${projectId}`;
  const read = async (c: string) => { try { return (await getDocs(collection(db, `${base}/${c}`))).docs.map((d) => ({ id: d.id, ...d.data() })); } catch { return []; } };
  const [cfg, pos, invoices, cardExpenses, transferExpenses, transferEnvelopes, cashMovements] = await Promise.all([
    getDoc(doc(db, `${base}/config/cost`)).catch(() => null), read("pos"), read("invoices"), read("cardExpenses"), read("transferExpenses"), read("transferEnvelopes"), read("cashMovements"),
  ]);
  const settings = normalizeSettings(cfg?.exists() ? cfg.data() : null);
  const l = computeLedger(assumeLedgerInput({ pos, invoices, cardExpenses, transferExpenses, transferEnvelopes, cashMovements }), settings);
  return { bySub: l.bySub, totals: l.totals, pos: l.pos, issues: l.issues, settings };
}
