// Tipos compartidos de la verificación de documentos (cliente y servidor).

export const DOC_KIND_LABEL = {
  po: "Orden de compra", invoice: "Factura", proforma: "Proforma", budget: "Presupuesto", guarantee: "Fianza",
  box: "Gasto de caja", supplier: "Ficha de proveedor", crew: "Ficha de equipo", crewList: "Listado de equipo",
  calendar: "Calendario", ledger: "Libro de cuentas", form: "Resguardo de formulario", payment: "Pago",
  report: "Informe", sign: "Documento firmado (Filma Sign)", filmaInvoice: "Factura de Filma", filmaQuote: "Presupuesto de Filma",
  timesheet: "Registro de jornada", accreditation: "Acreditaciones", document: "Documento",
} as const;
export type DocKind = keyof typeof DOC_KIND_LABEL;

export type VerifyContext =
  | { kind: "project"; projectId: string }
  | { kind: "filma" }
  | { kind: "form"; formId: string };

/** Lo que manda el navegador al registrar un PDF. */
export interface VerifyDocInput {
  code: string;
  sha256: string;
  docKind: DocKind;
  title: string;
  number?: string;
  version?: string;
  pages?: number;
  /** Datos clave que se enseñan al verificar (sin datos personales sensibles). */
  summary?: [string, string][];
}

export interface VerifyLookup {
  code: string;
  status: "valid" | "superseded" | "revoked";
  docKind: DocKind;
  docLabel: string;
  title: string;
  number: string;
  version: string;
  pages: number;
  summary: [string, string][];
  sha256: string | null;
  issuedAt: number | null;
  issuer: { kind: string; projectName: string; producer: string; byName: string };
  superseded: { code: string; issuedAt: number | null; version: string } | null;
  revokedReason: string;
  sign: { status: string; docHash: string; completedAt: number | null; parties: { name: string; role: string; status: string; signedAt: number | null }[] } | null;
}
