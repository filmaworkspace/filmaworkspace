// ─── Bandeja de entrada de BOX ───────────────────────────────────────────────
// Todo ticket o factura de caja entra por aquí (subida desde el ordenador o
// foto desde la app). Se lee en el navegador, se revisa y se asigna a:
//   · un cargo de tarjeta ya importado que no tiene documento, o un gasto nuevo
//     en un sobre de tarjeta abierto;
//   · un sobre de transferencia (persona) en borrador;
//   · la caja de efectivo: gasto pagado en metálico o justificación de anticipo.
//
// projects/{id}/boxInbox/{docId}

import {
  addDoc, collection, doc, getDocs, runTransaction, Timestamp, updateDoc, where, query,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { db, storage } from "@/lib/firebase";
import { isCostMovement, round2 } from "@/lib/cashBox";
import type { TicketRead } from "./ticket";

export interface InboxLine { subAccountCode: string; subAccountDescription: string; description: string; baseAmount: number; vatRate: number; vatAmount: number }
export interface InboxData {
  documentType: "ticket" | "invoice";
  supplier: string;
  supplierTaxId: string;
  number: string;
  date: string;
  description: string;
  lines: InboxLine[];
  irpfRate: number;
  irpfAmount: number;
  total: number;
  currency: string;
  cardLast4: string;
}
export type AssignKind = "card_charge" | "card_new" | "transfer" | "cash_expense" | "cash_settlement";
export interface InboxItem {
  id: string;
  fileUrl: string;
  filePath: string;
  fileName: string;
  contentType: string;
  fileHash: string;
  status: "new" | "done" | "discarded";
  source: "web" | "app";
  read?: TicketRead | null;
  readError?: string;
  data?: InboxData | null;
  assigned?: { kind: AssignKind; label: string; targetId: string; envelopeId?: string } | null;
  uploadedAt: Date | null;
  uploadedByName: string;
}

export const ASSIGN_LABEL: Record<AssignKind, string> = {
  card_charge: "Cargo de tarjeta",
  card_new: "Gasto de tarjeta",
  transfer: "Sobre de transferencia",
  cash_expense: "Gasto en efectivo",
  cash_settlement: "Justificación de anticipo",
};

export const emptyData = (): InboxData => ({
  documentType: "ticket", supplier: "", supplierTaxId: "", number: "", date: "", description: "",
  lines: [{ subAccountCode: "", subAccountDescription: "", description: "", baseAmount: 0, vatRate: 21, vatAmount: 0 }],
  irpfRate: 0, irpfAmount: 0, total: 0, currency: "EUR", cardLast4: "",
});

export function dataFromRead(r: TicketRead): InboxData {
  const blank = { subAccountCode: "", subAccountDescription: "", description: "" };
  let lines: InboxLine[];
  if (r.vatLines.length) lines = r.vatLines.map((v) => ({ ...blank, baseAmount: v.base, vatRate: v.rate, vatAmount: v.vat }));
  else if (r.total !== null) {
    // Sin desglose: se propone IVA general incluido en el total (se corrige a mano si no).
    const base = round2((r.total + r.irpfAmount) / 1.21);
    lines = [{ ...blank, baseAmount: base, vatRate: 21, vatAmount: round2(r.total + r.irpfAmount - base) }];
  } else lines = emptyData().lines;
  return {
    documentType: r.documentType, supplier: r.supplierName, supplierTaxId: r.supplierTaxId, number: r.number, date: r.date, description: "",
    lines, irpfRate: r.irpfRate, irpfAmount: r.irpfAmount,
    total: r.total ?? round2(lines.reduce((s, l) => s + l.baseAmount + l.vatAmount, 0) - r.irpfAmount),
    currency: r.currency, cardLast4: r.cardLast4,
  };
}

export const dataTotals = (d: InboxData) => {
  const base = round2(d.lines.reduce((s, l) => s + (l.baseAmount || 0), 0));
  const vat = round2(d.lines.reduce((s, l) => s + (l.vatAmount || 0), 0));
  return { base, vat, total: round2(base + vat - (d.irpfAmount || 0)) };
};

export async function sha256(file: Blob): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface Uploader { uid: string; name: string }

/** Sube un archivo a la bandeja. Devuelve también si ya había otro con la misma huella. */
export async function addToInbox(projectId: string, file: File, by: Uploader, source: "web" | "app" = "web") {
  const fileHash = await sha256(file);
  const dup = await getDocs(query(collection(db, `projects/${projectId}/boxInbox`), where("fileHash", "==", fileHash))).catch(() => null);
  const path = `projects/${projectId}/boxInbox/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
  const r = ref(storage, path);
  await uploadBytes(r, file, { contentType: file.type || undefined });
  const fileUrl = await getDownloadURL(r);
  const d = await addDoc(collection(db, `projects/${projectId}/boxInbox`), {
    fileUrl, filePath: path, fileName: file.name, contentType: file.type || "", size: file.size, fileHash,
    status: "new", source, read: null, data: null, assigned: null,
    uploadedAt: Timestamp.now(), uploadedBy: by.uid, uploadedByName: by.name,
  });
  return { id: d.id, duplicateOf: dup?.docs.find((x) => x.data().status !== "discarded")?.id || null };
}

export const fromDoc = (id: string, x: Record<string, any>): InboxItem => ({
  id, fileUrl: x.fileUrl || "", filePath: x.filePath || "", fileName: x.fileName || "", contentType: x.contentType || "", fileHash: x.fileHash || "",
  status: x.status || "new", source: x.source || "web", read: x.read || null, readError: x.readError || "", data: x.data || null,
  assigned: x.assigned || null, uploadedAt: x.uploadedAt?.toDate ? x.uploadedAt.toDate() : null, uploadedByName: x.uploadedByName || "",
});

// ── Asignación ───────────────────────────────────────────────────────────────
const cleanLines = (d: InboxData) => d.lines.filter((l) => l.baseAmount > 0 || l.vatAmount > 0);
const toDateTs = (s: string) => Timestamp.fromDate(s ? new Date(`${s}T12:00:00`) : new Date());

async function markDone(projectId: string, item: InboxItem, data: InboxData, assigned: NonNullable<InboxItem["assigned"]>, by: Uploader) {
  await updateDoc(doc(db, `projects/${projectId}/boxInbox`, item.id), { status: "done", data, assigned, assignedAt: Timestamp.now(), assignedBy: by.uid, assignedByName: by.name });
}

/** Adjunta el documento a un cargo de tarjeta ya importado (sin documento). */
export async function assignToCardCharge(projectId: string, item: InboxItem, data: InboxData, expense: { id: string; displayNumber: string; envelopeId: string; supplier?: string; supplierTaxId?: string; conflictType?: string | null }, by: Uploader) {
  const updates: Record<string, unknown> = { documentUrl: item.fileUrl, inboxId: item.id };
  if (!expense.supplierTaxId && data.supplierTaxId) updates.supplierTaxId = data.supplierTaxId;
  if (!expense.supplier && data.supplier) updates.supplier = data.supplier;
  if (data.number) updates.supplierNumber = data.number;
  if (expense.conflictType === "missing_document") {
    Object.assign(updates, { conflictType: null, conflictNote: "", conflictResolvedAt: Timestamp.now(), conflictResolvedBy: by.uid, conflictResolvedByName: by.name });
  }
  await updateDoc(doc(db, `projects/${projectId}/cardExpenses`, expense.id), updates);
  await markDone(projectId, item, data, { kind: "card_charge", label: expense.displayNumber, targetId: expense.id, envelopeId: expense.envelopeId }, by);
}

/** Gasto nuevo en un sobre de tarjeta abierto (cargo que aún no venía en el extracto). */
export async function assignToCardEnvelope(projectId: string, item: InboxItem, data: InboxData, envelopeId: string, by: Uploader) {
  const t = dataTotals(data);
  const envRef = doc(db, `projects/${projectId}/cardEnvelopes`, envelopeId);
  const expRef = doc(collection(db, `projects/${projectId}/cardExpenses`));
  const displayNumber = await runTransaction(db, async (tx) => {
    const env = await tx.get(envRef);
    const e = env.data();
    if (!e || e.status !== "open") throw new Error("El sobre ya no está abierto");
    const isTicket = data.documentType === "ticket";
    const num = (isTicket ? e.nextTicketNumber : e.nextInvoiceNumber) || 1;
    const dn = `${e.displayNumber}-${isTicket ? "T" : "F"}${String(num).padStart(3, "0")}`;
    const lines = cleanLines(data);
    tx.set(expRef, {
      envelopeId, boxId: e.boxId, boxCode: e.boxCode, number: num, displayNumber: dn, type: data.documentType,
      pleoReceiptId: "", pleoUrl: "", documentUrl: item.fileUrl, inboxId: item.id,
      supplier: data.supplier, supplierTaxId: data.supplierTaxId, supplierNumber: data.number,
      subAccountCode: lines[0]?.subAccountCode || "", subAccountDescription: lines[0]?.subAccountDescription || "",
      description: data.description, date: toDateTs(data.date),
      items: lines.map((l) => ({ baseAmount: l.baseAmount, vatRate: l.vatRate, vatAmount: l.vatAmount, subAccountCode: l.subAccountCode, subAccountDescription: l.subAccountDescription })),
      baseAmount: t.base, vatAmount: t.vat, irpfRate: data.irpfRate, irpfAmount: data.irpfAmount, totalAmount: t.total,
      conflictType: null, conflictNote: "", linkedCharges: [], status: "pending",
      createdAt: Timestamp.now(), createdBy: by.uid, createdByName: by.name,
    });
    tx.update(envRef, {
      totalBase: round2((e.totalBase || 0) + t.base), totalVat: round2((e.totalVat || 0) + t.vat), totalAmount: round2((e.totalAmount || 0) + t.total),
      expenseCount: (e.expenseCount || 0) + 1, [isTicket ? "nextTicketNumber" : "nextInvoiceNumber"]: num + 1,
    });
    return dn;
  });
  await markDone(projectId, item, data, { kind: "card_new", label: displayNumber, targetId: expRef.id, envelopeId }, by);
}

/** Gasto en el sobre de transferencia de una persona (en borrador). */
export async function assignToTransfer(projectId: string, item: InboxItem, data: InboxData, envelopeId: string, by: Uploader) {
  const t = dataTotals(data);
  const envRef = doc(db, `projects/${projectId}/transferEnvelopes`, envelopeId);
  const expRef = doc(collection(db, `projects/${projectId}/transferExpenses`));
  const label = await runTransaction(db, async (tx) => {
    const env = await tx.get(envRef);
    const e = env.data();
    if (!e || e.status !== "draft") throw new Error("El sobre ya está liquidado");
    tx.set(expRef, {
      envelopeId, type: data.documentType, personName: e.personName || "", personDepartment: e.personDepartment || "", personIban: e.personIban || "",
      supplier: data.supplier, supplierTaxId: data.supplierTaxId, supplierNumber: data.number,
      items: cleanLines(data).map((l) => ({ subAccountCode: l.subAccountCode, subAccountDescription: l.subAccountDescription, description: l.description || data.description, baseAmount: l.baseAmount, vatRate: l.vatRate, vatAmount: l.vatAmount })),
      date: data.date, baseAmount: t.base, vatAmount: t.vat, irpfRate: data.irpfRate, irpfAmount: data.irpfAmount, totalAmount: t.total,
      attachmentUrl: item.fileUrl, attachmentFileName: item.fileName, inboxId: item.id,
      createdAt: Timestamp.now(), createdBy: by.uid, createdByName: by.name,
    });
    tx.update(envRef, {
      totalBase: round2((e.totalBase || 0) + t.base), totalVat: round2((e.totalVat || 0) + t.vat), totalAmount: round2((e.totalAmount || 0) + t.total),
      expenseCount: (e.expenseCount || 0) + 1,
    });
    return `${e.displayNumber || ""} · ${e.personName || ""}`.trim();
  });
  await markDone(projectId, item, data, { kind: "transfer", label, targetId: expRef.id, envelopeId }, by);
}

/** Gasto pagado desde la caja de efectivo, o justificación de un anticipo abierto. */
export async function assignToCash(projectId: string, item: InboxItem, data: InboxData, floatId: string, by: Uploader, advance?: { id: string; number: string; personName?: string; personDepartment?: string }) {
  const t = dataTotals(data);
  const floatRef = doc(db, `projects/${projectId}/cashFloats`, floatId);
  const number = await runTransaction(db, async (tx) => {
    const snap = await tx.get(floatRef);
    const n = (snap.data()?.nextNumber as number) || 1;
    tx.update(floatRef, { nextNumber: n + 1 });
    return `${snap.data()?.code || "EF"}-${String(n).padStart(4, "0")}`;
  });
  const type = advance ? "settlement" : "expense";
  const mov: Record<string, unknown> = {
    floatId, type, number, date: data.date || new Date().toISOString().slice(0, 10), amount: t.total,
    supplier: data.supplier, supplierTaxId: data.supplierTaxId, supplierNumber: data.number, documentType: data.documentType,
    description: data.description || (advance ? `Justificación de ${advance.number}` : data.supplier),
    lines: cleanLines(data), attachmentUrl: item.fileUrl, attachmentFileName: item.fileName, inboxId: item.id,
    status: isCostMovement({ type }) ? "pending" : "reviewed",
    createdAt: Timestamp.now(), createdBy: by.uid, createdByName: by.name,
  };
  if (advance) Object.assign(mov, { advanceId: advance.id, personName: advance.personName || "", personDepartment: advance.personDepartment || "" });
  const r = await addDoc(collection(db, `projects/${projectId}/cashMovements`), Object.fromEntries(Object.entries(mov).filter(([, v]) => v !== undefined && v !== "")));
  await markDone(projectId, item, data, { kind: advance ? "cash_settlement" : "cash_expense", label: number, targetId: r.id }, by);
  return number;
}

export async function discardInbox(projectId: string, id: string, by: Uploader, reason = "") {
  await updateDoc(doc(db, `projects/${projectId}/boxInbox`, id), { status: "discarded", discardReason: reason, discardedAt: Timestamp.now(), discardedBy: by.uid, discardedByName: by.name });
}

export async function restoreInbox(projectId: string, id: string) {
  await updateDoc(doc(db, `projects/${projectId}/boxInbox`, id), { status: "new" });
}
