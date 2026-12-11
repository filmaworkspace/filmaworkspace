// GET  /api/slate/callsheet/{token}?p={clave} — hoja publicada (pública por enlace)
// POST /api/slate/callsheet/{token} { p } — la persona confirma que la ha recibido
import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/firebase-admin";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const TOKEN_RE = /^[A-Za-z0-9_-]{20,40}$/;
const KEY_RE = /^[A-Za-z0-9_-]{6,12}$/;

async function load(token: string) {
  if (!TOKEN_RE.test(token)) return null;
  const snap = await db.collection("slateCallSheets").doc(token).get();
  return snap.exists ? { ref: snap.ref, data: snap.data()! } : null;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await rateLimit(`callsheet-view:${clientIp(req)}`, 120, 60 * 60 * 1000))) return NextResponse.json({ error: "Demasiadas peticiones" }, { status: 429 });
  const doc = await load(token);
  if (!doc) return NextResponse.json({ error: "Esta orden no existe o ya no está disponible" }, { status: 404 });
  const p = req.nextUrl.searchParams.get("p") || "";
  const r = KEY_RE.test(p) ? doc.data.recipients?.[p] : null;
  return NextResponse.json({
    sheet: doc.data.sheet,
    message: doc.data.message || "",
    sentByName: doc.data.sentByName || "",
    sentAt: doc.data.sentAt?.toDate?.().toISOString() || null,
    me: r ? { id: r.id, kind: r.kind, name: r.name, role: r.role, call: r.call, confirmed: !!r.confirmedAt } : null,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await rateLimit(`callsheet-confirm:${clientIp(req)}`, 30, 60 * 60 * 1000))) return NextResponse.json({ error: "Demasiadas peticiones" }, { status: 429 });
  const { p } = await req.json().catch(() => ({}));
  if (typeof p !== "string" || !KEY_RE.test(p)) return NextResponse.json({ error: "Enlace no válido" }, { status: 400 });
  const doc = await load(token);
  if (!doc || !doc.data.recipients?.[p]) return NextResponse.json({ error: "Enlace no válido" }, { status: 404 });
  if (!doc.data.recipients[p].confirmedAt) await doc.ref.update({ [`recipients.${p}.confirmedAt`]: FieldValue.serverTimestamp() });
  return NextResponse.json({ ok: true });
}
