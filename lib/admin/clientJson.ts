// Valores de Firestore (cliente) → JSON plano con { __time } y { __ref }, el
// mismo formato que usa el servidor en la auditoría.

export function toPlainClient(v: unknown): unknown {
  if (v === undefined) return null;
  if (v && typeof v === "object") {
    const o = v as { toDate?: () => Date; seconds?: number; path?: string; firestore?: unknown };
    if (typeof o.toDate === "function") return { __time: o.toDate().toISOString() };
    if (typeof o.path === "string" && o.firestore) return { __ref: o.path };
    if (v instanceof Date) return { __time: v.toISOString() };
    if (Array.isArray(v)) return v.map(toPlainClient);
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = toPlainClient(x);
    return out;
  }
  return v;
}

export const plainDoc = (d: Record<string, unknown> | undefined | null) => (d ? (toPlainClient(d) as Record<string, unknown>) : null);
