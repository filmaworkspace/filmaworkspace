// ─── Cambios del admin: el "carril seguro" (lógica pura) ─────────────────────
// Todo lo que el admin cambia en la base de datos viaja como una lista de
// cambios sobre documentos. El servidor (lib/server/admin/changeEngine) los
// simula, los aplica y guarda el antes y el después de cada documento en la
// auditoría, para poder deshacerlos.
//
// Aquí vive lo que no necesita Firestore: validar rutas, codificar valores
// especiales para viajar en JSON, calcular diferencias, invertir un cambio y
// decidir qué documentos son "dinero cerrado" (doble confirmación).

export type ChangeKind = "set" | "merge" | "delete";

export interface AdminChange {
  kind: ChangeKind;
  /** Ruta completa del documento, p. ej. "projects/ABC/pos/xyz". */
  path: string;
  /** set: el documento entero. merge: solo los campos que cambian. */
  data?: Record<string, unknown>;
}

/** Valores especiales en JSON (el cliente no puede mandar sentinels de Firestore). */
export const DELETE_FIELD = { __delete: true } as const;
export const SERVER_NOW = { __now: true } as const;
export const isDeleteMarker = (v: unknown) => !!v && typeof v === "object" && (v as { __delete?: unknown }).__delete === true && Object.keys(v as object).length === 1;
export const isNowMarker = (v: unknown) => !!v && typeof v === "object" && (v as { __now?: unknown }).__now === true && Object.keys(v as object).length === 1;
export const isTimeValue = (v: unknown): v is { __time: string } => !!v && typeof v === "object" && typeof (v as { __time?: unknown }).__time === "string" && Object.keys(v as object).length === 1;
export const isRefValue = (v: unknown): v is { __ref: string } => !!v && typeof v === "object" && typeof (v as { __ref?: unknown }).__ref === "string" && Object.keys(v as object).length === 1;

// Colecciones raíz que el admin puede tocar con el carril genérico. La
// auditoría, la papelera y los registros de seguridad no se tocan a mano.
const WRITABLE_ROOTS = new Set([
  "projects", "users", "userProjects", "companyProjects", "producers", "invitations",
  "adminTemplates", "announcements", "guides", "budgetingDrafts", "userBudgetingDrafts",
]);
const FORBIDDEN_ROOTS = new Set(["adminAuditLog", "adminTrash", "securityEvents", "appErrors", "emailLog"]);

export function pathError(path: unknown): string | null {
  if (typeof path !== "string" || !path) return "Ruta vacía";
  if (path.length > 600) return "Ruta demasiado larga";
  const parts = path.split("/");
  if (parts.some((p) => !p || p === "." || p === ".." || p.includes("__"))) return `Ruta no válida: "${path}"`;
  if (parts.length < 2 || parts.length % 2 !== 0) return `"${path}" no es la ruta de un documento`;
  if (FORBIDDEN_ROOTS.has(parts[0])) return `"${parts[0]}" no se puede editar a mano`;
  if (!WRITABLE_ROOTS.has(parts[0])) return `"${parts[0]}" no está en las colecciones editables`;
  return null;
}

export function changeError(c: unknown): string | null {
  if (!c || typeof c !== "object") return "Cambio vacío";
  const ch = c as Partial<AdminChange>;
  if (ch.kind !== "set" && ch.kind !== "merge" && ch.kind !== "delete") return "Tipo de cambio no válido";
  const pe = pathError(ch.path);
  if (pe) return pe;
  if (ch.kind !== "delete") {
    if (!ch.data || typeof ch.data !== "object" || Array.isArray(ch.data)) return `Faltan los datos de ${ch.path}`;
    if (Object.keys(ch.data).some((k) => !k || k.startsWith("__"))) return `Campo no válido en ${ch.path}`;
  }
  return null;
}

/** Proyecto al que pertenece una ruta (projects/{id}/…), o null. */
export function projectOfPath(path: string): string | null {
  const parts = path.split("/");
  return parts[0] === "projects" && parts[1] ? parts[1] : null;
}

/** Colección inmediata del documento: "projects/A/pos/x" → "pos". */
export function collectionOfPath(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 2] || "";
}

// ─── Dinero cerrado ──────────────────────────────────────────────────────────
// Facturas pagadas, POs cerradas y pagos: el admin puede tocarlos (decisión de
// producto), pero con doble confirmación.

export function isClosedMoney(path: string, before: Record<string, unknown> | null): string | null {
  const parts = path.split("/");
  if (parts[0] !== "projects" || parts.length !== 4) return null;
  const col = parts[2];
  const d = before || {};
  if (col === "invoices" && (d.status === "paid" || !!d.paidAt || d.paymentStatus === "paid")) return "factura pagada";
  if (col === "pos" && d.status === "closed") return "PO cerrada";
  if (col === "payments" && before) return "pago";
  return null;
}

/** Frase que hay que escribir en la segunda confirmación. */
export const DOUBLE_CONFIRM_PHRASE = "CONFIRMAR";

// ─── Diferencias ─────────────────────────────────────────────────────────────

type Json = unknown;

export function deepEqual(a: Json, b: Json): boolean {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number") return Number.isNaN(a) && Number.isNaN(b);
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as Json[];
    return a.length === bb.length && a.every((x, i) => deepEqual(x, bb[i]));
  }
  const ka = Object.keys(a as object).filter((k) => (a as Record<string, Json>)[k] !== undefined);
  const kb = Object.keys(b as object).filter((k) => (b as Record<string, Json>)[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => deepEqual((a as Record<string, Json>)[k], (b as Record<string, Json>)[k]));
}

export interface FieldDiff { field: string; before: Json; after: Json }

/** Campos de primer nivel que cambian entre dos versiones de un documento. */
export function diffFields(before: Record<string, Json> | null, after: Record<string, Json> | null): FieldDiff[] {
  const b = before || {}, a = after || {};
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].sort();
  const out: FieldDiff[] = [];
  for (const k of keys) {
    if (!deepEqual(b[k], a[k])) out.push({ field: k, before: b[k] ?? null, after: a[k] ?? null });
  }
  return out;
}

/**
 * Resultado de aplicar un cambio sobre un documento, en JSON plano. Los
 * marcadores se resuelven: __delete quita el campo; __now se muestra como la
 * hora de `now` (el servidor pondrá la suya).
 */
export function projectChange(before: Record<string, Json> | null, change: AdminChange, now = new Date()): Record<string, Json> | null {
  if (change.kind === "delete") return null;
  const resolve = (v: Json): Json => (isNowMarker(v) ? { __time: now.toISOString() } : v);
  if (change.kind === "set") {
    const out: Record<string, Json> = {};
    for (const [k, v] of Object.entries(change.data || {})) if (!isDeleteMarker(v)) out[k] = resolve(v);
    return out;
  }
  const out: Record<string, Json> = { ...(before || {}) };
  for (const [k, v] of Object.entries(change.data || {})) {
    if (k.includes(".")) {
      // Ruta con puntos ("modules.sign"): se aplica dentro del mapa.
      const segs = k.split(".");
      let cur: Record<string, Json> = out;
      for (let i = 0; i < segs.length - 1; i++) {
        const next = cur[segs[i]];
        cur[segs[i]] = next && typeof next === "object" && !Array.isArray(next) ? { ...(next as Record<string, Json>) } : {};
        cur = cur[segs[i]] as Record<string, Json>;
      }
      const last = segs[segs.length - 1];
      if (isDeleteMarker(v)) delete cur[last]; else cur[last] = resolve(v);
      continue;
    }
    if (isDeleteMarker(v)) delete out[k]; else out[k] = resolve(v);
  }
  return out;
}

/** El cambio que deja el documento como estaba (para deshacer). */
export function inverseChange(path: string, before: Record<string, Json> | null): AdminChange {
  return before === null ? { kind: "delete", path } : { kind: "set", path, data: before };
}

/** Texto corto de un valor para listas de cambios. */
export function preview(v: Json, max = 80): string {
  if (v === null || v === undefined) return "—";
  if (isTimeValue(v)) return new Date(v.__time).toLocaleString("es-ES");
  if (isRefValue(v)) return v.__ref;
  if (typeof v === "string") return v.length > max ? v.slice(0, max - 1) + "…" : v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  const s = JSON.stringify(v);
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

/** Trocea una lista en grupos (Firestore admite hasta 500 escrituras por lote). */
export function chunk<T>(xs: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}
