// GET  /api/slate/invite/{id} — datos mínimos de la invitación para la página
//      de aceptar (el id es el token del email; no hace falta sesión).
// POST /api/slate/invite/{id} { action: "accept" | "decline" } — con sesión, y
//      solo si el email de la cuenta es el invitado.
import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, db } from "@/lib/firebase-admin";
import { requireUser } from "@/lib/require-auth";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { addMember } from "@/lib/server/slateMembers";

const mask = (e: string) => e.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => `${a}${"•".repeat(Math.min(6, b.length))}${c}`);

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await rateLimit(`slate-invite-open:${clientIp(req)}`, 60, 60_000))) return NextResponse.json({ error: "Demasiadas peticiones" }, { status: 429 });
  const { id } = await params;
  if (!/^[\w-]{10,40}$/.test(id)) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  const inv = (await db.doc(`slateInvites/${id}`).get()).data();
  if (!inv) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  return NextResponse.json({
    projectName: inv.draftName, projectMeta: inv.projectMeta || "", posterUrl: inv.posterUrl || null,
    invitedByName: inv.invitedByName, email: mask(inv.email), status: inv.status, draftId: inv.status === "accepted" ? inv.draftId : null,
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(req);
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const { action } = await req.json().catch(() => ({}));
  const ref = db.doc(`slateInvites/${id}`);
  const inv = (await ref.get()).data();
  if (!inv) return NextResponse.json({ error: "Invitación no encontrada" }, { status: 404 });
  const email = ((await adminAuth.getUser(auth.uid)).email || "").toLowerCase();
  if (email !== inv.email) return NextResponse.json({ error: `Esta invitación es para ${mask(inv.email)}. Entra con esa cuenta.` }, { status: 403 });
  if (inv.status === "accepted") return NextResponse.json({ draftId: inv.draftId });
  if (inv.status !== "pending") return NextResponse.json({ error: "Esta invitación ya no está activa" }, { status: 410 });

  if (action === "decline") {
    await ref.update({ status: "declined", respondedAt: FieldValue.serverTimestamp() });
    return NextResponse.json({ ok: true });
  }
  try {
    await addMember(inv.draftId, auth.uid);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 410 });
  }
  await ref.update({ status: "accepted", acceptedBy: auth.uid, respondedAt: FieldValue.serverTimestamp() });
  return NextResponse.json({ draftId: inv.draftId });
}
