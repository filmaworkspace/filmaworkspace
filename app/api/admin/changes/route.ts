import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { applyChangeSet, changeErrorBody } from "@/lib/server/admin/changeEngine";

// POST { changes: AdminChange[], dryRun?: boolean, reason?: string, confirmPhrase?: string, summary?: string }
// Carril genérico del admin (editor de documentos y ediciones sueltas).
// Simular lo puede hacer cualquier admin; aplicar exige Operaciones y haber
// confirmado la contraseña hace menos de 5 minutos.

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const dryRun = body.dryRun !== false;
  const admin = await requireAdmin(req, dryRun ? { minLevel: "support" } : { recentAuthMinutes: 5 });
  if (!admin.ok) return admin.response;
  try {
    const res = await applyChangeSet({
      actor: { uid: admin.uid, name: admin.name, level: admin.level },
      changes: body.changes,
      dryRun,
      reason: body.reason,
      confirmPhrase: body.confirmPhrase,
      action: typeof body.action === "string" && /^[a-z_]{3,40}$/.test(body.action) ? body.action : "doc_edit",
      summary: typeof body.summary === "string" && body.summary.trim() ? body.summary.trim() : `${Array.isArray(body.changes) ? body.changes.length : 0} documentos editados`,
    });
    return NextResponse.json(res);
  } catch (e) {
    const { status, body: b } = changeErrorBody(e);
    return NextResponse.json(b, { status });
  }
}
