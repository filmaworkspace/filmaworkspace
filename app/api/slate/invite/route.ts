// POST /api/slate/invite { draftId, email } — el dueño de un proyecto de
// Slate invita a alguien por email. Crea la invitación y manda el correo con
// la plantilla de Slate.
import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, db } from "@/lib/firebase-admin";
import { requireUser } from "@/lib/require-auth";
import { rateLimit } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/emails/send";
import { slateInviteHtml, slateInviteSubject, slateInviteText } from "@/lib/emails/slate-invite";
import { MAX_MEMBERS, displayName, projectMeta } from "@/lib/server/slateMembers";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return auth.response;
  if (!(await rateLimit(`slate-invite:${auth.uid}`, 30, 60 * 60 * 1000))) {
    return NextResponse.json({ error: "Demasiadas invitaciones seguidas. Prueba en un rato." }, { status: 429 });
  }
  const { draftId, email: raw } = await req.json().catch(() => ({}));
  const email = String(raw || "").trim().toLowerCase();
  if (typeof draftId !== "string" || !draftId || !EMAIL_RE.test(email)) {
    return NextResponse.json({ error: "Email no válido" }, { status: 400 });
  }

  const snap = await db.doc(`budgetingDrafts/${draftId}`).get();
  const draft = snap.data();
  if (!draft) return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
  if (draft.ownerUid !== auth.uid) return NextResponse.json({ error: "Solo quien creó el proyecto puede invitar" }, { status: 403 });

  const me = await displayName(auth.uid);
  if (email === me.email) return NextResponse.json({ error: "Ese es tu propio email" }, { status: 400 });
  const members: string[] = draft.members || [];
  if (members.length >= MAX_MEMBERS) return NextResponse.json({ error: `Máximo ${MAX_MEMBERS} personas por proyecto` }, { status: 400 });

  let existingUid: string | null = null;
  try { existingUid = (await adminAuth.getUserByEmail(email)).uid; } catch { /* sin cuenta todavía */ }
  if (existingUid && members.includes(existingUid)) return NextResponse.json({ error: "Ya trabaja en este proyecto" }, { status: 400 });

  // Si ya hay una pendiente para ese email, se reenvía la misma
  const pending = await db.collection("slateInvites").where("draftId", "==", draftId).where("email", "==", email).where("status", "==", "pending").limit(1).get();
  const ref = pending.empty ? db.collection("slateInvites").doc() : pending.docs[0].ref;
  const { info, meta } = projectMeta(draft);
  await ref.set({
    draftId, draftName: draft.name || "Proyecto", projectMeta: meta, posterUrl: info.posterUrl || null,
    email, invitedBy: auth.uid, invitedByName: me.name, invitedByEmail: me.email,
    status: "pending", createdAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  const base = (process.env.NEXT_PUBLIC_BASE_URL || "https://filmaworkspace.com").replace(/\/$/, "");
  const props = {
    invitedByName: me.name, invitedByEmail: me.email, inviteeEmail: email, projectName: draft.name || "Proyecto",
    projectMeta: meta, logline: info.logline, posterUrl: info.posterUrl, acceptUrl: `${base}/invitacion/slate/${ref.id}`, hasAccount: !!existingUid,
  };
  const { error } = await sendEmail({
    to: [email], subject: slateInviteSubject(props), html: slateInviteHtml(props), text: slateInviteText(props),
    replyTo: me.email || undefined, tags: [{ name: "type", value: "slate-invite" }], ownLayout: true,
  }, undefined, { draftId, inviteId: ref.id });
  if (error) {
    console.error("[slate-invite]", error);
    return NextResponse.json({ error: "No se ha podido enviar el email", id: ref.id }, { status: 502 });
  }
  return NextResponse.json({ id: ref.id });
}
