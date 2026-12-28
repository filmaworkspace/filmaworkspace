"use client";

// ─── Registro de un PDF para que se pueda verificar ──────────────────────────
// Flujo: newVerifyCode() → se dibuja en el PDF → registerPdf(bytes finales).
// La huella se calcula sobre el archivo exacto que se descarga, así la página
// /verificar puede decir si un archivo es idéntico al emitido.

import { auth } from "@/lib/firebase";
import type { VerifyContext, VerifyDocInput } from "./types";

export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const digest = await crypto.subtle.digest("SHA-256", view.slice());
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Registra el archivo final. Si falla, lanza: el documento no debe salir con un número que no se pueda comprobar. */
export async function registerPdf(bytes: ArrayBuffer | Uint8Array, ctx: VerifyContext, doc: Omit<VerifyDocInput, "sha256">) {
  const sha256 = await sha256Hex(bytes);
  const token = await auth.currentUser?.getIdToken().catch(() => undefined);
  const res = await fetch("/api/verify/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ ctx, doc: { ...doc, sha256 } }),
  });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(`No se ha podido registrar el documento para su verificación${e.error ? `: ${e.error}` : ""}. Inténtalo de nuevo.`);
  }
  return sha256;
}

/** Datos clave de un documento del hub para enseñar al verificar. */
export function hubSummary(spec: { meta?: [string, string][]; party?: { title: string; name: string }; totals?: { base: string; rows: [string, string][]; label?: string } }): [string, string][] {
  const out: [string, string][] = [];
  if (spec.party?.name) out.push([spec.party.title || "Tercero", spec.party.name]);
  for (const [k, v] of spec.meta || []) if (v && v !== "—" && out.length < 6) out.push([k, v]);
  if (spec.totals) {
    out.push([spec.totals.label || "Base imponible", spec.totals.base]);
    const total = spec.totals.rows.find(([k]) => /total/i.test(k));
    if (total) out.push(total);
  }
  return out.slice(0, 8);
}

/** Descarga unos bytes como PDF. */
export function downloadBytes(bytes: ArrayBuffer | Uint8Array, fileName: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Registra un jsPDF ya sellado con `code` y lo descarga. */
export async function saveRegistered(pdf: { output(t: "arraybuffer"): ArrayBuffer; getNumberOfPages(): number }, fileName: string, ctx: VerifyContext, doc: Omit<VerifyDocInput, "sha256" | "pages">) {
  const bytes = pdf.output("arraybuffer");
  await registerPdf(bytes, ctx, { ...doc, pages: pdf.getNumberOfPages() });
  downloadBytes(bytes, fileName);
}
