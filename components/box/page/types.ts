// Tipos, constantes y utilidades de la página de Cajas.


export interface Box {
  id: string;
  name: string;
  code: string;
  department?: string;
  nextEnvelopeNumber: number;
  createdAt: Date;
  createdBy: string;
  createdByName: string;
}

export interface Envelope {
  id: string;
  boxId: string;
  boxCode: string;
  number: number;
  displayNumber: string;
  status: "open" | "reviewing" | "closed" | "pending_approval";
  // Aprobación (lib/boxApproval)
  approvedAt?: unknown;
  approvalBase?: number;
  rejectionReason?: string;
  rejectedByName?: string;
  approvalSteps?: any[];
  currentApprovalStep?: number;

  totalBase: number;
  totalVat: number;
  totalAmount: number;
  expenseCount: number;
  reviewedCount: number;
  nextInvoiceNumber: number;
  nextTicketNumber: number;
  createdAt: Date;
  createdBy: string;
  createdByName: string;
  closedAt?: Date;
  closedBy?: string;
  closedByName?: string;
}

export interface ExpenseItem {
  baseAmount: number;
  vatRate: number;
  vatAmount: number;
  subAccountCode?: string;
  subAccountDescription?: string;
}

export type ConflictType = "amount_diff" | "invoice_covers_multiple" | "partial_invoice" | "missing_document";

// For invoice_covers_multiple: list of card charges that this invoice covers
export interface LinkedCharge {
  amount: number;
  date: string;
}

export interface BoxExpense {
  id: string;
  envelopeId: string;
  boxId: string;
  boxCode: string;
  number: number;
  displayNumber: string;
  type: "invoice" | "ticket";
  pleoReceiptId: string;
  pleoUrl?: string;
  documentUrl?: string;
  supplier: string;
  supplierTaxId: string;
  supplierNumber: string;
  subAccountCode: string;
  subAccountDescription: string;
  description: string;
  date: Date;
  items: ExpenseItem[];
  baseAmount: number;
  vatAmount: number;
  irpfRate: number;
  irpfAmount: number;
  totalAmount: number;
  pleoAmount?: number;
  status: "pending" | "reviewed" | "accounted";
  reviewedAt?: Date;
  reviewedBy?: string;
  reviewedByName?: string;
  conflictType?: ConflictType | null;
  conflictNote?: string;
  conflictAnnotatedAt?: Date;
  conflictAnnotatedBy?: string;
  conflictAnnotatedByName?: string;
  linkedCharges?: LinkedCharge[];  // for invoice_covers_multiple
  conflictResolvedAt?: Date;
  conflictResolvedBy?: string;
  conflictResolvedByName?: string;
}

export interface BoxSupplier {
  taxId: string;
  name: string;
  originalName: string;
  updatedAt?: Date;
}

export interface AdvanceEntry {
  id: string;
  amount: number;
  method: "bank" | "cash";
  date: string;
  proofUrl?: string;
  proofFileName?: string;
  addedAt: Date;
  addedBy: string;
  addedByName: string;
}

export interface TransferEnvelope {
  id: string;
  number: number;
  displayNumber: string;
  paymentDate: string;
  status: "draft" | "settled" | "pending_approval";
  // Aprobación (lib/boxApproval)
  approvedAt?: unknown;
  approvalBase?: number;
  rejectionReason?: string;
  rejectedByName?: string;
  approvalSteps?: any[];
  currentApprovalStep?: number;

  // Persona del sobre (un sobre = una persona)
  personName: string;
  personDepartment?: string;
  personIban?: string;
  // Anticipos (opcional, puede haber varios — p. ej. 500€ al inicio y otros
  // 200€ más adelante si hace falta antes de liquidar)
  advances: AdvanceEntry[];
  // Totales de gasto
  totalBase: number;
  totalVat: number;
  totalAmount: number;
  expenseCount: number;
  notes?: string;
  createdAt: Date;
  createdBy: string;
  createdByName: string;
  // Liquidación
  settledAt?: Date;
  settledBy?: string;
  settledByName?: string;
  settlementDirection?: "production_to_person" | "person_to_production" | "none";
  settlementAmount?: number;
  settlementReference?: string;
  settlementProofUrl?: string;
  settlementProofFileName?: string;
}

export interface TransferExpenseItem {
  subAccountCode: string;
  subAccountDescription: string;
  description: string;
  baseAmount: number;
  vatRate: number;
  vatAmount: number;
}

export interface TransferExpense {
  id: string;
  envelopeId: string;
  type: "invoice" | "ticket";
  personName: string;
  personDepartment?: string;
  personIban?: string;
  supplier: string;
  supplierTaxId?: string;
  items: TransferExpenseItem[];
  subAccountCode?: string;
  subAccountDescription?: string;
  description?: string;
  date: string;
  baseAmount: number;
  vatAmount: number;
  irpfRate: number;
  irpfAmount: number;
  totalAmount: number;
  attachmentUrl?: string;
  attachmentFileName?: string;
  createdAt: Date;
  createdBy: string;
  createdByName: string;
}

export interface SubAccount {
  id: string;
  code: string;
  description: string;
  accountId: string;
  accountCode: string;
  accountDescription: string;
}


// Estado visible de un sobre de tarjeta (incluye la aprobación).
export const cardEnvState = (e: { status: string; approvedAt?: unknown }) =>
  e.status === "open" ? { l: "Abierto", d: "bg-amber-500", t: "text-amber-800" }
  : e.status === "pending_approval" ? { l: "En aprobación", d: "bg-[#2F52E0]", t: "text-[#2F52E0]" }
  : e.status === "reviewing" ? (e.approvedAt ? { l: "Aprobado", d: "bg-emerald-500", t: "text-emerald-800" } : { l: "En revisión", d: "bg-slate-400", t: "text-slate-600" })
  : { l: "Cerrado", d: "bg-emerald-500", t: "text-emerald-800" };

// ─── Constants ───────────────────────────────────────────────────────────────

export const capitalizeSupplierName = (name: string): string => {
  if (!name) return "";
  const lw = ["de", "del", "la", "las", "el", "los", "y", "e", "en", "a", "con", "por", "para"];
  return name.toLowerCase().split(" ").map((w, i) =>
    i > 0 && lw.includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)
  ).join(" ");
};

export const generateCode = (name: string): string => {
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  return name.substring(0, 2).toUpperCase();
};

// ── IBAN helpers ──────────────────────────────────────────────────────────────
export const SPANISH_BANKS: Record<string, string> = {
  "0049": "Santander", "0075": "Banco Popular", "0081": "Banco Sabadell",
  "0128": "Bankinter", "0182": "BBVA", "2038": "Bankia", "2100": "CaixaBank",
  "2085": "Ibercaja", "1465": "ING", "0073": "Openbank", "0238": "Banco Pastor",
  "0487": "Banco Mare Nostrum", "3058": "Cajamar", "2048": "Kutxabank",
  "0030": "Banco Español de Crédito", "1491": "Triodos Bank", "0061": "Banca March",
  "0019": "Deutsche Bank", "0065": "Barclays", "2095": "Abanca", "3025": "Caixa Rural",
  "0234": "Banco Mediolanum", "2080": "Abanca", "2103": "Unicaja", "3035": "Cajasiete",
  "3159": "Caja Rural de Navarra", "0083": "Renta 4", "0186": "Banco Sabadell Atlántico",
  "2013": "NCG Banco", "0131": "Banco Espirito Santo", "0093": "Sabadell",
  "0155": "Banco de Crédito Local", "2045": "Banco Santander Consumer",
  "2046": "Colonya Caixa Pollença", "6000": "Finances i Intercanvis",
  "1000": "Instituto de Crédito Oficial",
};

export const formatIban = (raw: string): string => raw.replace(/\s+/g, "").toUpperCase();

export const detectBank = (iban: string): string | null => {
  const clean = formatIban(iban);
  if (!clean.startsWith("ES") || clean.length !== 24) return null;
  return SPANISH_BANKS[clean.substring(4, 8)] || null;
};

export const validateIban = (iban: string): boolean => {
  const clean = formatIban(iban);
  if (!clean.startsWith("ES") || clean.length !== 24) return false;
  const rearranged = clean.slice(4) + clean.slice(0, 4);
  const numeric = rearranged.split("").map(c => {
    const n = c.charCodeAt(0);
    return n >= 65 && n <= 90 ? String(n - 55) : c;
  }).join("");
  let remainder = 0;
  for (const ch of numeric) { remainder = (remainder * 10 + parseInt(ch)) % 97; }
  return remainder === 1;
};

// ─────────────────────────────────────────────────────────────────────────────

export const STATUS_CONFIG = {
  open:      { bg: "bg-[#F7F7F8]",    text: "text-slate-900",    label: "Abierto"     },
  reviewing: { bg: "bg-amber-50",   text: "text-amber-700",   label: "En revisión" },
  closed:    { bg: "bg-emerald-50", text: "text-emerald-700", label: "Cerrado"     },
};

export const EXPENSE_STATUS_CONFIG = {
  pending:    { bg: "bg-slate-100",  text: "text-slate-600",   label: "Pendiente"     },
  reviewed:   { bg: "bg-[#F7F7F8]",    text: "text-slate-900",    label: "Revisado"      },
  accounted:  { bg: "bg-emerald-50", text: "text-emerald-700", label: "Contabilizado" },
};

export const TRANSFER_STATUS_CONFIG = {
  draft:   { bg: "bg-slate-100",  text: "text-slate-600",   label: "Borrador"  },
  settled: { bg: "bg-emerald-50", text: "text-emerald-700", label: "Liquidado" },
};

export const CONFLICT_CONFIG: Record<ConflictType, {
  icon: string; label: string; description: string; color: string;
  resolvable: boolean; // true = can be fully resolved; false = annotate-only
}> = {
  amount_diff:             { icon: "diff",    label: "Diferencia de importe",       description: "El importe de la factura no coincide con el cargo en Pleo",         color: "amber",  resolvable: false },
  invoice_covers_multiple: { icon: "merge",   label: "Factura cubre varios cargos", description: "Una sola factura agrupa varios movimientos de tarjeta",             color: "blue",   resolvable: false },
  partial_invoice:         { icon: "split",   label: "Factura parcial",             description: "El movimiento de tarjeta corresponde a varias facturas o tickets",  color: "violet", resolvable: false },
  missing_document:        { icon: "missing", label: "Documento ausente",           description: "No hay factura ni ticket adjunto en Pleo para este gasto",          color: "slate",  resolvable: true  },
};

export type MainTab = "hoy" | "bandeja" | "tarjetas" | "transfers" | "cash";

// ─────────────────────────────────────────────────────────────────────────────
