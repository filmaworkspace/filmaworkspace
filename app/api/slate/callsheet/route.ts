// POST /api/slate/callsheet { draftId, dayId, sheet, recipients, message }
// Publica la hoja de rodaje de un día (una copia fija en slateCallSheets/{token},
// sin emails) y manda a cada persona su email con su citación y su enlace
// personal para verla en el móvil y confirmar que la ha recibido. Solo quien
// trabaja en el proyecto.
import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/firebase-admin";
import { requireUser } from "@/lib/require-auth";
import { rateLimit } from "@/lib/rate-limit";
import { sendEmailBatch } from "@/lib/emails/send";
import { callSheetHtml, callSheetSubject, callSheetText } from "@/lib/emails/slate-callsheet";
import { displayName } from "@/lib/server/slateMembers";
import type { CallSheet } from "@/lib/slate/callSheet";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_RECIPIENTS = 150;
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");

interface RecipientIn { id: string; kind: "cast" | "crew"; name: string; role: string; email: string; call: string }

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return auth.response;
  if (!(await rateLimit(`slate-callsheet:${auth.uid}`, 20, 60 * 60 * 1000))) {
    return NextResponse.json({ error: "Demasiados envíos seguidos. Prueba en un rato." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body.draftId !== "string" || typeof body.dayId !== "string" || !body.sheet || !Array.isArray(body.recipients)) {
    return NextResponse.json({ error: "Petición no válida" }, { status: 400 });
  }
  if (JSON.stringify(body.sheet).length > 400_000) return NextResponse.json({ error: "La orden es demasiado grande" }, { status: 400 });

  const draftSnap = await db.doc(`budgetingDrafts/${body.draftId}`).get();
  const draft = draftSnap.data();
  if (!draft) return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
  if (draft.ownerUid !== auth.uid && !(draft.members || []).includes(auth.uid)) {
    return NextResponse.json({ error: "No trabajas en este proyecto" }, { status: 403 });
  }
  const dayRef = db.doc(`budgetingDrafts/${body.draftId}/slateItems/${body.dayId}`);
  const daySnap = await dayRef.get();
  if (!daySnap.exists || daySnap.data()?.kind !== "day") return NextResponse.json({ error: "Ese día ya no existe" }, { status: 404 });

  // Destinatarios: con email válido, sin repetir email
  const seen = new Set<string>();
  const recipients: RecipientIn[] = [];
  for (const r of body.recipients as RecipientIn[]) {
    const email = str(r?.email, 200).trim().toLowerCase();
    if (!EMAIL_RE.test(email) || seen.has(email)) continue;
    seen.add(email);
    recipients.push({ id: str(r.id, 60), kind: r.kind === "cast" ? "cast" : "crew", name: str(r.name, 120) || email, role: str(r.role, 120), email, call: str(r.call, 10) });
  }
  if (!recipients.length) return NextResponse.json({ error: "Nadie con email al que enviarla" }, { status: 400 });
  if (recipients.length > MAX_RECIPIENTS) return NextResponse.json({ error: `Máximo ${MAX_RECIPIENTS} personas por envío` }, { status: 400 });

  // Copia publicada, sin emails (los teléfonos sí, como en cualquier hoja)
  const raw = body.sheet as CallSheet;
  const sheet: CallSheet = {
    ...raw,
    project: draft.name || raw.project,
    cast: (raw.cast || []).map((c) => ({ ...c, email: "" })),
    crew: (raw.crew || []).map((c) => ({ ...c, email: "" })),
  };
  const me = await displayName(auth.uid);
  const message = str(body.message, 1500).trim();
  const token = randomBytes(18).toString("base64url");
  const keyed = recipients.map((r) => ({ key: randomBytes(6).toString("base64url"), ...r }));
  const ref = db.collection("slateCallSheets").doc(token);
  await ref.set({
    draftId: body.draftId, dayId: body.dayId, sheet, message,
    recipients: Object.fromEntries(keyed.map(({ key, email, ...r }) => [key, { ...r, emailMasked: email.replace(/^(.).*(@.*)$/, "$1•••$2"), confirmedAt: null }])),
    sentBy: auth.uid, sentByName: me.name, sentAt: FieldValue.serverTimestamp(),
  });

  const base = (process.env.NEXT_PUBLIC_BASE_URL || "https://filmaworkspace.com").replace(/\/$/, "");
  const emails = keyed.map((r) => {
    const props = { sheet, name: r.name, call: r.call, role: r.role, url: `${base}/orden/${token}?p=${r.key}`, sentByName: me.name, message };
    return {
      to: [r.email], subject: callSheetSubject(props), html: callSheetHtml(props), text: callSheetText(props),
      replyTo: me.email || undefined, tags: [{ name: "type", value: "slate-callsheet" }], ownLayout: true,
    };
  });
  try {
    const sent = await sendEmailBatch(emails, { draftId: body.draftId, dayId: body.dayId, token });
    await dayRef.update({ sheetToken: token, sheetSentAt: new Date().toISOString() });
    return NextResponse.json({ ok: true, token, sent });
  } catch (e) {
    console.error("[slate-callsheet]", (e as Error).message);
    // Sin emails no hay envío: se retira la hoja para no dejar el día como enviado
    await ref.delete().catch(() => {});
    return NextResponse.json({ error: "No se han podido enviar los emails. Inténtalo de nuevo en un momento." }, { status: 502 });
  }
}
