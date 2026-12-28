// ─── Verificación de documentos (servidor) ───────────────────────────────────
// Cada PDF que genera Filma se registra en docVerifications/{número de control}
// con la huella SHA-256 del archivo final y lo que dice el documento. Quién lo
// emite (proyecto, productora, persona) lo pone siempre el servidor a partir
// del contexto comprobado, nunca lo que mande el navegador.
//
// Contextos:
//   project   alguien con acceso al proyecto (miembro) o admin
//   filma     admin (facturas y presupuestos de Filma)
//   form      formulario público ya enviado (resguardo de quien lo rellena)
//   sign      Filma Sign: lo registra el servidor al crear la solicitud y la
//             consulta muestra su estado en vivo
//
// Los documentos de Slate no llevan sello: son siempre privados.
//
// La colección no tiene reglas de cliente (Firestore la niega por defecto):
// solo se lee y escribe desde aquí.

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { db } from "@/lib/firebase-admin";
import { isValidVerifyCode, normalizeVerifyCode } from "@/lib/verify/code";
import { DOC_KIND_LABEL, type VerifyContext, type VerifyDocInput, type VerifyLookup } from "@/lib/verify/types";

const COL = "docVerifications";
const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

interface Issuer { kind: VerifyContext["kind"]; scope: string; projectId?: string; projectName: string; producer: string; byName: string; byUid?: string }

export class VerifyError extends Error { constructor(message: string, public status = 400) { super(message); } }

async function producerNames(ids: unknown): Promise<string> {
  const list = Array.isArray(ids) ? (ids as string[]).slice(0, 4) : [];
  const snaps = await Promise.all(list.map((id) => db.doc(`producers/${id}`).get().catch(() => null)));
  return snaps.map((s) => s?.data()?.name).filter(Boolean).join(" · ");
}

/** Comprueba el contexto y devuelve quién emite el documento. */
export async function resolveIssuer(ctx: VerifyContext, uid: string | null): Promise<Issuer> {
  const user = uid ? (await db.doc(`users/${uid}`).get()).data() || {} : {};
  const isAdmin = user.role === "admin";
  const userName = String(user.name || user.email || "");

  switch (ctx.kind) {
    case "project": {
      if (!uid) throw new VerifyError("No autenticado", 401);
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(ctx.projectId || "")) throw new VerifyError("Proyecto no válido");
      const [p, m, up, cp] = await Promise.all([
        db.doc(`projects/${ctx.projectId}`).get(),
        db.doc(`projects/${ctx.projectId}/members/${uid}`).get(),
        db.doc(`userProjects/${uid}/projects/${ctx.projectId}`).get(),
        user.companyId ? db.doc(`companyProjects/${user.companyId}/projects/${ctx.projectId}`).get() : Promise.resolve(null),
      ]);
      if (!p.exists) throw new VerifyError("Proyecto no encontrado", 404);
      if (!m.exists && !up.exists && !cp?.exists && !isAdmin) throw new VerifyError("No tienes acceso a este proyecto", 403);
      const pd = p.data()!;
      return { kind: "project", scope: `p:${ctx.projectId}`, projectId: ctx.projectId, projectName: clip(pd.name || ctx.projectId, 120), producer: await producerNames(pd.producers), byName: clip(m.data()?.name || userName, 120), byUid: uid };
    }
    case "filma": {
      if (!uid || !isAdmin) throw new VerifyError("No autorizado", 403);
      return { kind: "filma", scope: "filma", projectName: "Filma Workspace", producer: "", byName: clip(userName, 120), byUid: uid };
    }
    case "form": {
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(ctx.formId || "")) throw new VerifyError("Formulario no válido");
      const f = await db.doc(`forms/${ctx.formId}`).get();
      if (!f.exists) throw new VerifyError("Formulario no encontrado", 404);
      const fd = f.data()!;
      if (fd.status !== "submitted") throw new VerifyError("El formulario aún no se ha enviado", 409);
      const p = fd.projectId ? await db.doc(`projects/${fd.projectId}`).get() : null;
      const r = fd.responseData || {};
      const who = [r.firstName, r.lastName1].filter(Boolean).join(" ") || fd.prefilled?.requesterName || "";
      return { kind: "form", scope: `f:${ctx.formId}`, projectId: fd.projectId, projectName: clip(p?.data()?.name || fd.projectName || "", 120), producer: await producerNames(p?.data()?.producers), byName: clip(who, 120) };
    }
    default:
      throw new VerifyError("Contexto no válido");
  }
}

/** Registra un documento ya generado. */
export async function registerDoc(input: VerifyDocInput, issuer: Issuer, ip: string) {
  const code = normalizeVerifyCode(input.code || "");
  if (!isValidVerifyCode(code)) throw new VerifyError("Número de control no válido");
  if (!/^[0-9A-F]{64}$/.test(String(input.sha256 || ""))) throw new VerifyError("Huella no válida");
  if (!DOC_KIND_LABEL[input.docKind]) throw new VerifyError("Tipo de documento no válido");
  const number = clip(input.number, 60);
  const docKey = number ? `${issuer.scope}|${input.docKind}|${number}` : null;
  const ref = db.collection(COL).doc(code);

  await db.runTransaction(async (tx) => {
    if ((await tx.get(ref)).exists) throw new VerifyError("Número de control repetido. Vuelve a generar el documento.", 409);
    const latest = docKey
      ? await tx.get(db.collection(COL).where("docKey", "==", docKey).where("latest", "==", true).limit(5))
      : null;
    const version = clip(input.version, 20);
    tx.create(ref, {
      code, status: "valid", latest: true, docKey,
      sha256: input.sha256, pages: Math.max(0, Math.min(9999, Number(input.pages) || 0)),
      docKind: input.docKind, title: clip(input.title, 160), number, version,
      summary: (Array.isArray(input.summary) ? input.summary : []).slice(0, 10)
        .map((r) => ({ k: clip(r?.[0], 40), v: clip(r?.[1], 140) })).filter((r) => r.k && r.v),
      issuer: { kind: issuer.kind, projectId: issuer.projectId || null, projectName: issuer.projectName, producer: issuer.producer, byName: issuer.byName, byUid: issuer.byUid || null },
      createdAt: FieldValue.serverTimestamp(), ip: ip.slice(0, 64),
    });
    // Una versión distinta (V01 → V02) deja la anterior como sustituida; otra
    // descarga de la misma versión no.
    latest?.docs.filter((d) => version && d.data().version && d.data().version !== version)
      .forEach((d) => tx.update(d.ref, { latest: false, supersededBy: code, supersededAt: FieldValue.serverTimestamp() }));
  });
  return { code };
}

/** Registro de un documento de Filma Sign (lo llama el servidor al crear la solicitud). */
export async function registerSignDoc(code: string, signRequestId: string, info: { title: string; reference: string | null; projectName: string | null; issuerName: string }) {
  await db.collection(COL).doc(code).create({
    code, status: "valid", latest: true, docKey: null, sha256: null, pages: 0,
    docKind: "sign", title: clip(info.title, 160), number: clip(info.reference, 60), version: "", summary: [],
    issuer: { kind: "sign", projectId: null, projectName: clip(info.projectName || "Filma Sign", 120), producer: "", byName: clip(info.issuerName, 120), byUid: null },
    signRequestId, createdAt: FieldValue.serverTimestamp(),
  });
}

/** Lo que ve cualquiera con el número de control. */
export async function lookupDoc(raw: string): Promise<VerifyLookup | null> {
  const code = normalizeVerifyCode(raw);
  if (!isValidVerifyCode(code)) return null;
  const snap = await db.collection(COL).doc(code).get();
  if (!snap.exists) return null;
  const d = snap.data()!;
  const ms = (t: unknown) => (t instanceof Timestamp ? t.toMillis() : null);
  let superseded: VerifyLookup["superseded"] = null;
  if (d.supersededBy) {
    const n = await db.collection(COL).doc(d.supersededBy).get();
    superseded = { code: d.supersededBy, issuedAt: ms(n.data()?.createdAt), version: n.data()?.version || "" };
  }
  let sign: VerifyLookup["sign"] = null;
  if (d.signRequestId) {
    const r = (await db.doc(`signRequests/${d.signRequestId}`).get()).data();
    if (r) sign = {
      status: r.status, docHash: String(r.docHash || "").toUpperCase(), completedAt: r.completedAt || null,
      parties: (r.parties || []).map((p: { name: string; role: string; status: string; signature?: { signedAt?: number } | null }) => ({
        name: p.name, role: p.role || "", status: p.status, signedAt: p.signature?.signedAt || null,
      })),
    };
  }
  return {
    code, status: d.status === "revoked" ? "revoked" : d.supersededBy ? "superseded" : "valid",
    docKind: d.docKind, docLabel: DOC_KIND_LABEL[d.docKind as keyof typeof DOC_KIND_LABEL] || "Documento",
    title: d.title || "", number: d.number || "", version: d.version || "", pages: d.pages || 0,
    summary: (d.summary || []).map((r: { k: string; v: string }) => [r.k, r.v] as [string, string]), sha256: d.sha256 || null, issuedAt: ms(d.createdAt),
    issuer: { kind: d.issuer?.kind, projectName: d.issuer?.projectName || "", producer: d.issuer?.producer || "", byName: d.issuer?.byName || "" },
    superseded, revokedReason: d.status === "revoked" ? d.revokedReason || "" : "", sign,
  };
}
