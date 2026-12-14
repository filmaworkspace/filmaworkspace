// ─── Importar proveedores y equipo (servidor) ────────────────────────────────
// Cruza los registros con lo que ya tiene el proyecto:
//   proveedores: por NIF/CIF (o nombre fiscal si no hay NIF).
//   equipo:      por email (o nombre y primer apellido).
// mode "add": solo crea los nuevos. mode "upsert": además completa y
// actualiza los que ya existen (nunca borra nada).

import { db } from "@/lib/firebase-admin";
import { SERVER_NOW, type AdminChange } from "@/lib/admin/changes";
import type { RecordKind } from "@/lib/admin/records";
import type { AdminActor } from "./changeEngine";

const capitalize = (s: string) => s.toLowerCase().replace(/(^|[\s\-'/.])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/\b(Sl|Sa|Slu|Sau|Slp|Sc|Cb|Sll)\b/g, (x) => x.toUpperCase());
const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

export interface RecordsPlan { changes: AdminChange[]; warnings: string[]; stats: { created: number; updated: number; skipped: number } }

function supplierDoc(r: Record<string, string | number>, actor: AdminActor) {
  return {
    fiscalName: capitalize(str(r.fiscalName)),
    commercialName: capitalize(str(r.commercialName)),
    country: str(r.country) || "ES",
    taxId: str(r.taxId).toUpperCase(),
    address: { street: str(r.street), number: str(r.number), city: str(r.city), province: str(r.province), postalCode: str(r.postalCode) },
    contact: { name: str(r.contactName), email: str(r.email), phone: str(r.phone) },
    paymentMethod: str(r.paymentMethod) || "transferencia",
    bankAccount: str(r.iban).replace(/\s/g, "").toUpperCase(),
    bic: str(r.bic).toUpperCase(),
    certificates: {
      bankOwnership: { uploaded: false, expiryDate: null, fileName: "", verified: false },
      contractorsCertificate: { uploaded: false, expiryDate: null, fileName: "", verified: false, aeatVerified: false },
    },
    createdAt: SERVER_NOW, createdBy: actor.uid, source: "admin_import",
    hasAssignedPOs: false, hasAssignedInvoices: false,
  };
}

/** Solo los campos que el archivo trae y el proveedor no tiene o tiene distintos. */
function supplierPatch(existing: Record<string, any>, r: Record<string, string | number>) {
  const patch: Record<string, unknown> = {};
  const set = (key: string, value: string, current: unknown) => { if (value && value !== current) patch[key] = value; };
  set("commercialName", capitalize(str(r.commercialName)), existing.commercialName);
  set("bankAccount", str(r.iban).replace(/\s/g, "").toUpperCase(), existing.bankAccount);
  set("bic", str(r.bic).toUpperCase(), existing.bic);
  const addr = { ...(existing.address || {}) };
  let addrChanged = false;
  for (const [k, src] of [["street", "street"], ["number", "number"], ["city", "city"], ["province", "province"], ["postalCode", "postalCode"]] as const) {
    const v = str(r[src]); if (v && v !== addr[k]) { addr[k] = v; addrChanged = true; }
  }
  if (addrChanged) patch.address = addr;
  const contact = { ...(existing.contact || {}) };
  let contactChanged = false;
  for (const [k, src] of [["name", "contactName"], ["email", "email"], ["phone", "phone"]] as const) {
    const v = str(r[src]); if (v && v !== contact[k]) { contact[k] = v; contactChanged = true; }
  }
  if (contactChanged) patch.contact = contact;
  return patch;
}

export async function planRecords(o: { projectId: string; kind: RecordKind; records: Record<string, string | number>[]; mode: "add" | "upsert"; actor: AdminActor }): Promise<RecordsPlan> {
  const base = `projects/${o.projectId}`;
  const changes: AdminChange[] = [];
  const warnings: string[] = [];
  const stats = { created: 0, updated: 0, skipped: 0 };
  const existing = (await db.collection(`${base}/${o.kind}`).get()).docs.map((d) => ({ id: d.id, ref: d.ref, data: d.data() }));

  if (o.kind === "suppliers") {
    const byTax = new Map(existing.filter((e) => e.data.taxId).map((e) => [String(e.data.taxId).toUpperCase().replace(/[\s.\-]/g, ""), e]));
    const byName = new Map(existing.map((e) => [String(e.data.fiscalName || "").toLowerCase().trim(), e]));
    for (const r of o.records) {
      const tax = str(r.taxId).toUpperCase().replace(/[\s.\-]/g, "");
      const hit = (tax && byTax.get(tax)) || byName.get(capitalize(str(r.fiscalName)).toLowerCase());
      if (hit) {
        if (o.mode === "add") { stats.skipped++; continue; }
        const patch = supplierPatch(hit.data, r);
        if (Object.keys(patch).length) { changes.push({ kind: "merge", path: hit.ref.path, data: patch }); stats.updated++; } else stats.skipped++;
        continue;
      }
      changes.push({ kind: "set", path: `${base}/suppliers/${db.collection(`${base}/suppliers`).doc().id}`, data: supplierDoc(r, o.actor) });
      stats.created++;
    }
    return { changes, warnings, stats };
  }

  // Equipo: número correlativo (crewNumber) a partir del mayor que haya.
  const counterRef = db.doc(`${base}/counters/crew`);
  const counter = await counterRef.get();
  let last = Math.max(Number(counter.data()?.last) || 0, ...existing.map((e) => parseInt(e.data.crewNumber || "0", 10) || 0));
  const startLast = last;
  const keyOf = (d: Record<string, any>) => String(d.email || "").toLowerCase().trim() || `${d.firstName} ${d.lastName1}`.toLowerCase().trim();
  const byKey = new Map(existing.map((e) => [keyOf(e.data), e]));
  const byName = new Map(existing.map((e) => [`${e.data.firstName} ${e.data.lastName1}`.toLowerCase().trim(), e]));
  for (const r of o.records) {
    const hit = byKey.get(keyOf(r)) || byName.get(`${r.firstName} ${r.lastName1}`.toLowerCase().trim());
    const fields: Record<string, unknown> = {};
    for (const k of ["firstName", "lastName1", "lastName2", "role", "department", "section", "email", "phone", "company", "character", "startDate"]) if (str(r[k])) fields[k] = str(r[k]);
    if (typeof r.salaryAmount === "number" && r.salaryAmount > 0) fields.salaryAmount = r.salaryAmount;
    if (hit) {
      if (o.mode === "add") { stats.skipped++; continue; }
      const patch = Object.fromEntries(Object.entries(fields).filter(([k, v]) => v !== hit.data[k]));
      if (Object.keys(patch).length) { changes.push({ kind: "merge", path: hit.ref.path, data: { ...patch, updatedAt: SERVER_NOW, updatedBy: o.actor.uid } }); stats.updated++; } else stats.skipped++;
      continue;
    }
    last++;
    changes.push({ kind: "set", path: `${base}/crew/${db.collection(`${base}/crew`).doc().id}`, data: {
      section: "technical", status: "active", ...fields, crewNumber: String(last).padStart(4, "0"), approvalStatus: "draft",
      createdAt: SERVER_NOW, createdBy: o.actor.uid, createdByName: o.actor.name, source: "admin_import",
    } });
    stats.created++;
  }
  if (last > startLast) changes.push({ kind: "set", path: counterRef.path, data: { last } });
  if (stats.created) warnings.push(`Se numeran del ${String(startLast + 1).padStart(4, "0")} al ${String(last).padStart(4, "0")}`);
  return { changes, warnings, stats };
}
