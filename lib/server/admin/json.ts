// Conversión entre valores de Firestore (servidor) y JSON plano que viaja al
// navegador y se guarda en la auditoría. Fechas → { __time }, referencias →
// { __ref }; al revés, los marcadores vuelven a ser valores de Firestore.

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { db } from "@/lib/firebase-admin";
import { isDeleteMarker, isNowMarker, isRefValue, isTimeValue } from "@/lib/admin/changes";

export type Plain = unknown;

export function toPlain(v: unknown): Plain {
  if (v === undefined) return null;
  if (v && typeof v === "object") {
    if (v instanceof Timestamp) return { __time: v.toDate().toISOString() };
    if (typeof (v as { toDate?: () => Date }).toDate === "function") return { __time: (v as { toDate: () => Date }).toDate().toISOString() };
    if (typeof (v as { path?: string; firestore?: unknown }).path === "string" && (v as { firestore?: unknown }).firestore) return { __ref: (v as { path: string }).path };
    if (Array.isArray(v)) return v.map(toPlain);
    if (v instanceof Date) return { __time: v.toISOString() };
    const out: Record<string, Plain> = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = toPlain(x);
    return out;
  }
  return v;
}

export function docToPlain(data: FirebaseFirestore.DocumentData | undefined | null): Record<string, Plain> | null {
  return data ? (toPlain(data) as Record<string, Plain>) : null;
}

/**
 * JSON → valor de Firestore. `topLevelMerge`: en un merge, { __delete } borra
 * el campo; en otros sitios se ignora (Firestore no lo admite dentro de un set).
 */
export function fromPlain(v: Plain, opts: { allowDelete?: boolean } = {}): unknown {
  if (isNowMarker(v)) return FieldValue.serverTimestamp();
  if (isDeleteMarker(v)) return opts.allowDelete ? FieldValue.delete() : undefined;
  if (isTimeValue(v)) return Timestamp.fromDate(new Date(v.__time));
  if (isRefValue(v)) return db.doc(v.__ref);
  if (Array.isArray(v)) return v.map((x) => fromPlain(x)).filter((x) => x !== undefined);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      const y = fromPlain(x);
      if (y !== undefined) out[k] = y;
    }
    return out;
  }
  return v;
}

/** Datos de un set/merge listos para Firestore. */
export function dataFromPlain(data: Record<string, Plain>, merge: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    const y = merge ? fromPlain(v, { allowDelete: true }) : fromPlain(v);
    if (y !== undefined) out[k] = y;
  }
  return out;
}
