// POST /api/verify/register { ctx, doc } — registra un PDF recién generado.
// Con sesión para documentos de proyecto y de Filma; sin sesión solo para el
// resguardo de un formulario ya enviado.
import { NextRequest, NextResponse } from "next/server";
import { adminAuth } from "@/lib/firebase-admin";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { registerDoc, resolveIssuer, VerifyError } from "@/lib/server/verify";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body?.ctx || !body?.doc) return NextResponse.json({ error: "Datos no válidos" }, { status: 400 });
  const ip = clientIp(req);

  let uid: string | null = null;
  const m = (req.headers.get("authorization") || "").match(/^Bearer (.+)$/);
  if (m) {
    try {
      const t = await adminAuth.verifyIdToken(m[1]);
      if (t.impersonatedBy) return NextResponse.json({ error: "Modo solo lectura (Ver como)" }, { status: 403 });
      uid = t.uid;
    } catch { return NextResponse.json({ error: "Sesión no válida" }, { status: 401 }); }
  }
  const limitKey = uid ? `verify-reg:${uid}` : `verify-reg-ip:${ip}`;
  if (!(await rateLimit(limitKey, uid ? 600 : 40, 60 * 60 * 1000))) return NextResponse.json({ error: "Demasiadas peticiones" }, { status: 429 });

  try {
    const issuer = await resolveIssuer(body.ctx, uid);
    return NextResponse.json(await registerDoc(body.doc, issuer, ip));
  } catch (e) {
    const status = e instanceof VerifyError ? e.status : 500;
    if (status === 500) console.error("[verify/register]", e);
    return NextResponse.json({ error: status === 500 ? "No se ha podido registrar el documento" : (e as Error).message }, { status });
  }
}
