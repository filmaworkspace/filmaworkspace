// ─── Detección de problemas en gastos de caja ────────────────────────────────
// Reglas puras sobre un gasto ya normalizado (venga de tarjeta, transferencia,
// efectivo o la bandeja). Avisan; no bloquean: quien revisa decide.

import { cleanTaxId, isForeignTaxId, isPersonTaxId, isValidTaxId } from "./ticket";

export type IssueLevel = "error" | "warn";
export type IssueCode =
  | "invalid_tax_id" | "no_tax_id_vat" | "ticket_over_400" | "foreign_vat" | "irpf_missing"
  | "vat_mismatch" | "total_mismatch" | "out_of_dates" | "future_date" | "cash_limit" | "duplicate" | "duplicate_file";

export interface Issue { code: IssueCode; level: IssueLevel; text: string }

export interface CheckLine { baseAmount: number; vatRate: number; vatAmount: number }
export interface CheckExpense {
  id?: string;
  kind?: "card" | "transfer" | "cash" | "inbox";
  documentType?: "ticket" | "invoice";
  supplier?: string;
  supplierTaxId?: string;
  number?: string;
  date?: string;           // AAAA-MM-DD
  lines?: CheckLine[];
  irpfRate?: number;
  irpfAmount?: number;
  total?: number;
  currency?: string;
  /** Solo efectivo: pago en metálico (no justificación de anticipo con ticket de terceros). */
  paidInCash?: boolean;
  fileHash?: string;
}

export interface CheckContext {
  /** Fechas del proyecto o del anticipo (AAAA-MM-DD). */
  from?: string;
  to?: string;
  today?: string;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const TICKET_LIMIT = 400;
/** Ley 11/2021 de prevención del fraude: pagos en efectivo a empresarios o profesionales. */
export const CASH_LIMIT = 1000;
const eur = (n: number) => `${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(n)} €`;

export function checkExpense(e: CheckExpense, ctx: CheckContext = {}): Issue[] {
  const out: Issue[] = [];
  const lines = e.lines || [];
  const base = r2(lines.reduce((s, l) => s + (l.baseAmount || 0), 0));
  const vat = r2(lines.reduce((s, l) => s + (l.vatAmount || 0), 0));
  const total = e.total ?? r2(base + vat - (e.irpfAmount || 0));
  const tax = cleanTaxId(e.supplierTaxId || "");
  const foreign = (e.currency && e.currency !== "EUR") || (tax && isForeignTaxId(tax));

  if (tax && !foreign && !isValidTaxId(tax)) out.push({ code: "invalid_tax_id", level: "error", text: `El NIF ${tax} no es válido (no cuadra su dígito de control)` });

  if (!tax && vat > 0) out.push({ code: "no_tax_id_vat", level: "warn", text: "Sin NIF del proveedor el IVA no es deducible" });

  if (foreign && vat > 0) out.push({ code: "foreign_vat", level: "warn", text: "Gasto en el extranjero: el IVA no es deducible en España" });

  if ((e.documentType || "ticket") === "ticket" && total > TICKET_LIMIT && !foreign) {
    out.push({ code: "ticket_over_400", level: "warn", text: `Ticket de más de ${TICKET_LIMIT} €: hace falta factura completa para deducir el IVA` });
  }

  if (e.documentType === "invoice" && tax && isPersonTaxId(tax) && !(e.irpfAmount || 0) && base > 0) {
    out.push({ code: "irpf_missing", level: "warn", text: "Factura de un profesional (DNI/NIE) sin retención de IRPF" });
  }

  for (const l of lines) {
    if (!l.baseAmount || l.vatRate === undefined) continue;
    const expected = r2(l.baseAmount * l.vatRate / 100);
    if (Math.abs(expected - (l.vatAmount || 0)) > 0.05) {
      out.push({ code: "vat_mismatch", level: "warn", text: `El IVA no cuadra con la base: ${eur(l.baseAmount)} al ${l.vatRate} % son ${eur(expected)}, no ${eur(l.vatAmount || 0)}` });
      break;
    }
  }

  if (e.total !== undefined && lines.length && Math.abs(r2(base + vat - (e.irpfAmount || 0)) - e.total) > 0.05) {
    out.push({ code: "total_mismatch", level: "warn", text: `Base más IVA (${eur(r2(base + vat - (e.irpfAmount || 0)))}) no coincide con el total del documento (${eur(e.total)})` });
  }

  if (e.date) {
    const today = ctx.today || new Date().toISOString().slice(0, 10);
    if (e.date > today) out.push({ code: "future_date", level: "warn", text: "Fecha posterior a hoy" });
    else if ((ctx.from && e.date < ctx.from) || (ctx.to && e.date > ctx.to)) out.push({ code: "out_of_dates", level: "warn", text: "Fecha fuera de las del proyecto o del anticipo" });
  }

  if (e.paidInCash && total >= CASH_LIMIT && tax && !foreign) {
    out.push({ code: "cash_limit", level: "error", text: `Pago en efectivo de ${CASH_LIMIT.toLocaleString("es-ES")} € o más a una empresa o profesional: no está permitido (Ley 11/2021)` });
  }
  return out;
}

/** Duplicados: mismo NIF, nº y total; o el mismo archivo (huella) subido dos veces. */
export function findDuplicates<T extends CheckExpense & { id: string }>(items: T[]): Map<string, Issue[]> {
  const out = new Map<string, Issue[]>();
  const add = (id: string, i: Issue) => out.set(id, [...(out.get(id) || []), i]);
  const byKey = new Map<string, T[]>();
  const byHash = new Map<string, T[]>();
  for (const it of items) {
    const tax = cleanTaxId(it.supplierTaxId || "");
    const num = (it.number || "").trim().toUpperCase();
    if (tax && num) {
      const k = `${tax}|${num}|${r2(it.total || 0)}`;
      byKey.set(k, [...(byKey.get(k) || []), it]);
    }
    if (it.fileHash) byHash.set(it.fileHash, [...(byHash.get(it.fileHash) || []), it]);
  }
  for (const group of byKey.values()) if (group.length > 1) for (const it of group) add(it.id, { code: "duplicate", level: "error", text: `Posible duplicado: mismo proveedor, nº y total que ${group.length - 1 === 1 ? "otro gasto" : `otros ${group.length - 1} gastos`}` });
  for (const group of byHash.values()) if (group.length > 1) for (const it of group) add(it.id, { code: "duplicate_file", level: "error", text: "El mismo archivo ya se subió antes" });
  return out;
}
