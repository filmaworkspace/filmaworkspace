import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { sanitizeAccounts } from "@/lib/admin/budgetImport";
import { applyChangeSet, changeErrorBody } from "@/lib/server/admin/changeEngine";
import { planNewProject, type ProjectSpec } from "@/lib/server/admin/projectSetup";
import { syncProjectLedger } from "@/lib/server/ledger";

// POST { spec: ProjectSpec, dryRun?, reason?, confirmPhrase? }
// Asistente de alta y clonado: crea el proyecto con su configuración,
// presupuesto, proveedores y equipo en un solo cambio que se puede deshacer.

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const dryRun = body.dryRun !== false;
  const admin = await requireAdmin(req, dryRun ? { minLevel: "support" } : { recentAuthMinutes: 5, capability: "createProject" });
  if (!admin.ok) return admin.response;
  const actor = { uid: admin.uid, name: admin.name, level: admin.level };
  try {
    const spec = (body.spec || {}) as ProjectSpec;
    spec.budget = spec.budget ? sanitizeAccounts(spec.budget) : null;
    const plan = await planNewProject(spec, actor);
    const res = await applyChangeSet({
      actor, dryRun, reason: body.reason, confirmPhrase: body.confirmPhrase, changes: plan.changes,
      action: spec.source?.kind === "project" ? "project_clone" : "project_create", capability: "createProject", summary: plan.summary,
    });
    if (!dryRun && res.applied) await syncProjectLedger(plan.projectId, { write: true }).catch(() => {});
    return NextResponse.json({ ...res, warnings: plan.warnings, projectId: plan.projectId });
  } catch (e) {
    const { status, body: b } = changeErrorBody(e);
    return NextResponse.json(b, { status });
  }
}
