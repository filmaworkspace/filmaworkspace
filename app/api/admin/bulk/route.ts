import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import type { BulkAction } from "@/lib/admin/bulk";
import { applyChangeSet, changeErrorBody } from "@/lib/server/admin/changeEngine";
import { planBulk } from "@/lib/server/admin/bulk";

// POST { action: BulkAction, ids: string[], dryRun?, reason?, confirmPhrase? }
// Acciones masivas sobre proyectos o usuarios. Simular: cualquier admin.
// Aplicar: Superadmin, con contraseña reciente. Se deshacen desde Cambios.

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const dryRun = body.dryRun !== false;
  const admin = await requireAdmin(req, dryRun ? { minLevel: "support" } : { recentAuthMinutes: 5, capability: "bulk" });
  if (!admin.ok) return admin.response;
  const actor = { uid: admin.uid, name: admin.name, level: admin.level };
  try {
    const plan = await planBulk(body.action as BulkAction, Array.isArray(body.ids) ? body.ids : [], actor);
    const res = await applyChangeSet({
      actor, changes: plan.changes, dryRun, reason: body.reason, confirmPhrase: body.confirmPhrase,
      action: "bulk", capability: "bulk", deleteCapability: "bulk", summary: plan.summary, meta: { bulk: body.action },
    });
    return NextResponse.json({ ...res, warnings: plan.warnings });
  } catch (e) {
    const { status, body: b } = changeErrorBody(e);
    return NextResponse.json(b, { status });
  }
}
