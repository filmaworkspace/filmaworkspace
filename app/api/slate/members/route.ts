// POST /api/slate/members { draftId, uid } — el dueño quita a un colaborador,
// o un colaborador se sale (uid = el suyo).
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/firebase-admin";
import { requireUser } from "@/lib/require-auth";
import { removeMember } from "@/lib/server/slateMembers";

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return auth.response;
  const { draftId, uid } = await req.json().catch(() => ({}));
  if (typeof draftId !== "string" || typeof uid !== "string") return NextResponse.json({ error: "Datos no válidos" }, { status: 400 });
  const draft = (await db.doc(`budgetingDrafts/${draftId}`).get()).data();
  if (!draft) return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
  if (draft.ownerUid !== auth.uid && uid !== auth.uid) return NextResponse.json({ error: "No permitido" }, { status: 403 });
  if (uid === draft.ownerUid) return NextResponse.json({ error: "El dueño no puede salir de su proyecto" }, { status: 400 });
  await removeMember(draftId, uid);
  return NextResponse.json({ ok: true });
}
