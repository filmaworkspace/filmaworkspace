// GET /api/verify/{número} — consulta pública de un documento. Limitada por IP
// para que no se puedan probar números al azar.
import { NextRequest, NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { lookupDoc } from "@/lib/server/verify";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!(await rateLimit(`verify-get:${clientIp(req)}`, 60, 60 * 60 * 1000))) {
    return NextResponse.json({ error: "Demasiadas consultas. Inténtalo dentro de un rato." }, { status: 429 });
  }
  const doc = await lookupDoc(code).catch((e) => { console.error("[verify]", e); return undefined; });
  if (doc === undefined) return NextResponse.json({ error: "No se ha podido consultar" }, { status: 500 });
  if (!doc) return NextResponse.json({ found: false }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ found: true, doc }, { headers: { "Cache-Control": "no-store" } });
}
