// ─── Proveedores de caja por CIF ─────────────────────────────────────────────
// Al escribir o leer un CIF se busca, por este orden: proveedores de caja del
// proyecto, proveedores del proyecto, y los de los demás proyectos de la
// persona. Además se propone la cuenta con la que se codificó ese CIF la última
// vez («codificación aprendida»). Sin servicios externos.

import { collection, doc, getDoc, getDocs, limit, query, setDoc, Timestamp, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { cleanTaxId, isValidTaxId } from "./ticket";

export type SupplierSource = "box" | "project" | "other_project" | "document";
export interface SupplierHit { taxId: string; name: string; source: SupplierSource; projectName?: string }
export interface LearnedCoding { subAccountCode: string; subAccountDescription: string; date: string; from: string }

export const SOURCE_LABEL: Record<SupplierSource, string> = {
  box: "Proveedor de caja",
  project: "Proveedor del proyecto",
  other_project: "De otro proyecto",
  document: "Leído del ticket",
};

/** Nombre con mayúsculas de cortesía y la forma jurídica en mayúsculas. */
export function tidyName(name: string): string {
  const t = name.replace(/\s+/g, " ").trim();
  if (!t) return "";
  return t.toLowerCase().replace(/(^|[\s\-'(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
    .replace(/\b(S\.?l\.?u?\.?|S\.?a\.?u?\.?|S\.?c\.?p?\.?|C\.?b\.?)$/i, (m) => m.toUpperCase());
}

export async function lookupSupplier(projectId: string, uid: string | null, rawTaxId: string): Promise<SupplierHit | null> {
  const taxId = cleanTaxId(rawTaxId);
  if (!taxId || taxId.length < 5) return null;

  const box = await getDoc(doc(db, `projects/${projectId}/cardSuppliers`, taxId)).catch(() => null);
  if (box?.exists() && box.data().name) return { taxId, name: box.data().name, source: "box" };

  const proj = await getDocs(query(collection(db, `projects/${projectId}/suppliers`), where("taxId", "==", taxId), limit(1))).catch(() => null);
  const p = proj?.docs[0]?.data();
  if (p) return { taxId, name: p.fiscalName || p.commercialName || "", source: "project" };

  if (!uid) return null;
  const ups = await getDocs(collection(db, `userProjects/${uid}/projects`)).catch(() => null);
  const others = (ups?.docs || []).map((d) => d.id).filter((id) => id !== projectId).slice(0, 25);
  const hits = await Promise.all(others.map(async (id) => {
    const [s, b] = await Promise.all([
      getDocs(query(collection(db, `projects/${id}/suppliers`), where("taxId", "==", taxId), limit(1))).catch(() => null),
      getDoc(doc(db, `projects/${id}/cardSuppliers`, taxId)).catch(() => null),
    ]);
    const name = s?.docs[0]?.data().fiscalName || (b?.exists() ? b.data().name : "");
    if (!name) return null;
    const pr = await getDoc(doc(db, "projects", id)).catch(() => null);
    return { taxId, name, source: "other_project" as const, projectName: pr?.data()?.name || "" };
  }));
  return hits.find(Boolean) || null;
}

/** Última cuenta usada con ese CIF en el proyecto (tarjetas, transferencias o efectivo). */
export async function learnedCoding(projectId: string, rawTaxId: string): Promise<LearnedCoding | null> {
  const taxId = cleanTaxId(rawTaxId);
  if (!taxId) return null;
  const [card, trf, cash] = await Promise.all([
    getDocs(query(collection(db, `projects/${projectId}/cardExpenses`), where("supplierTaxId", "==", taxId), limit(20))).catch(() => null),
    getDocs(query(collection(db, `projects/${projectId}/transferExpenses`), where("supplierTaxId", "==", taxId), limit(20))).catch(() => null),
    getDocs(query(collection(db, `projects/${projectId}/cashMovements`), where("supplierTaxId", "==", taxId), limit(20))).catch(() => null),
  ]);
  const cands: LearnedCoding[] = [];
  const dateOf = (v: any) => (typeof v === "string" ? v : v?.toDate ? v.toDate().toISOString().slice(0, 10) : "");
  for (const d of card?.docs || []) {
    const x = d.data(); const it = x.items?.[0];
    const code = it?.subAccountCode || x.subAccountCode;
    if (code) cands.push({ subAccountCode: code, subAccountDescription: it?.subAccountDescription || x.subAccountDescription || "", date: dateOf(x.date), from: "Tarjetas" });
  }
  for (const d of trf?.docs || []) {
    const x = d.data(); const it = x.items?.[0];
    if (it?.subAccountCode) cands.push({ subAccountCode: it.subAccountCode, subAccountDescription: it.subAccountDescription || "", date: dateOf(x.date), from: "Transferencias" });
  }
  for (const d of cash?.docs || []) {
    const x = d.data(); const it = x.lines?.[0];
    if (it?.subAccountCode) cands.push({ subAccountCode: it.subAccountCode, subAccountDescription: it.subAccountDescription || "", date: dateOf(x.date), from: "Efectivo" });
  }
  return cands.sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}

/** Alta (o actualización) del proveedor de caja del proyecto. Sin IBAN ni certificados. */
export async function saveBoxSupplier(projectId: string, rawTaxId: string, name: string, uid: string | null) {
  const taxId = cleanTaxId(rawTaxId);
  if (!taxId || !name.trim()) return;
  await setDoc(doc(db, `projects/${projectId}/cardSuppliers`, taxId), {
    taxId, name: tidyName(name), originalName: name.trim(), validTaxId: isValidTaxId(taxId), updatedAt: Timestamp.now(), updatedBy: uid || "",
  }, { merge: true });
}
