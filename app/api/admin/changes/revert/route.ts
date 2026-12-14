import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { changeErrorBody, revertChangeSet } from "@/lib/server/admin/changeEngine";

// POST { auditId, dryRun?: boolean, force?: boolean, reason?: string, confirmPhrase?: string }
// Deshace un conjunto de cambios: deja cada documento como estaba antes. Si
// alguien lo ha vuelto a tocar después, avisa (conflicto) y solo lo pisa con force.

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const dryRun = body.dryRun !== false;
  const admin = await requireAdmin(req, dryRun ? { minLevel: "support" } : { recentAuthMinutes: 5, capability: "revert" });
  if (!admin.ok) return admin.response;
  if (typeof body.auditId !== "string" || !body.auditId) return NextResponse.json({ error: "auditId requerido" }, { status: 400 });
  try {
    const res = await revertChangeSet({
      actor: { uid: admin.uid, name: admin.name, level: admin.level },
      auditId: body.auditId, dryRun, force: !!body.force, reason: body.reason, confirmPhrase: body.confirmPhrase,
    });
    return NextResponse.json(res);
  } catch (e) {
    const { status, body: b } = changeErrorBody(e);
    return NextResponse.json(b, { status });
  }
}
