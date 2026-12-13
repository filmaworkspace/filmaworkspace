// POST /api/slate/budget-share — gestiona los enlaces de solo lectura de un
// presupuesto de Slate. Solo el dueño o un colaborador del borrador.
//   { action: "list", draftId }
//   { action: "create", draftId, mode: "live"|"version", versionId?, showDetail, label?, days? }
//   { action: "revoke", draftId, id }
// Los enlaces viven en budgetShares/{sha256(token)} y solo se tocan desde aquí.
import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { db } from "@/lib/firebase-admin";
import { requireUser } from "@/lib/require-auth";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => ({}));
  const draftId = typeof body.draftId === "string" ? body.draftId : "";
  if (!draftId) return NextResponse.json({ error: "Datos no válidos" }, { status: 400 });
  const draft = (await db.doc(`budgetingDrafts/${draftId}`).get()).data();
  if (!draft) return NextResponse.json({ error: "Presupuesto no encontrado" }, { status: 404 });
  if (draft.ownerUid !== auth.uid && !(draft.members || []).includes(auth.uid)) return NextResponse.json({ error: "No permitido" }, { status: 403 });

  if (body.action === "list") {
    const snap = await db.collection("budgetShares").where("draftId", "==", draftId).get();
    const links = snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id, token: x.token, label: x.label || "", mode: x.mode, versionLabel: x.versionLabel || null, showDetail: !!x.showDetail,
        revoked: !!x.revoked, createdByName: x.createdByName, createdAt: x.createdAt?.toMillis?.() || null,
        expiresAt: x.expiresAt?.toMillis?.() || null, opens: x.opens || 0, lastAccessAt: x.lastAccessAt?.toMillis?.() || null,
      };
    }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return NextResponse.json({ links });
  }

  if (body.action === "create") {
    const mode = body.mode === "version" ? "version" : "live";
    let versionLabel: string | null = null;
    if (mode === "version") {
      if (typeof body.versionId !== "string") return NextResponse.json({ error: "Elige una versión" }, { status: 400 });
      const v = await db.doc(`budgetingDrafts/${draftId}/snapshots/${body.versionId}`).get();
      if (!v.exists) return NextResponse.json({ error: "Esa versión ya no existe" }, { status: 404 });
      versionLabel = v.data()?.label || "Versión";
    }
    const days = Math.min(365, Math.max(0, Number(body.days) || 0));
    const userName = (await db.doc(`users/${auth.uid}`).get()).data()?.name || draft.memberInfo?.[auth.uid]?.name || "";
    const token = randomBytes(24).toString("base64url");
    await db.collection("budgetShares").doc(sha(token)).set({
      token, draftId, draftName: draft.name || "", mode, versionId: mode === "version" ? body.versionId : null, versionLabel,
      showDetail: body.showDetail !== false, label: String(body.label || "").slice(0, 80),
      expiresAt: days ? Timestamp.fromMillis(Date.now() + days * 86_400_000) : null,
      revoked: false, createdBy: auth.uid, createdByName: userName, createdAt: FieldValue.serverTimestamp(), opens: 0,
    });
    return NextResponse.json({ token });
  }

  if (body.action === "revoke") {
    const ref = db.collection("budgetShares").doc(String(body.id || ""));
    const s = await ref.get();
    if (!s.exists || s.data()?.draftId !== draftId) return NextResponse.json({ error: "Enlace no encontrado" }, { status: 404 });
    await ref.update({ revoked: true, revokedAt: FieldValue.serverTimestamp(), revokedBy: auth.uid });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Acción no válida" }, { status: 400 });
}
