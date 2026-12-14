import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/firebase-admin";
import { requireAdmin } from "@/lib/require-admin";
import { sanitizeAccounts } from "@/lib/admin/budgetImport";
import { applyChangeSet, ChangeError, changeErrorBody } from "@/lib/server/admin/changeEngine";
import { planBudget, versionAccounts, type ImportMode } from "@/lib/server/admin/budget";
import { syncProjectLedger } from "@/lib/server/ledger";

// POST { projectId, action: "import", mode: "replace"|"merge"|"version", accounts, versionName?, fileName?, dryRun?, reason?, confirmPhrase? }
//      { projectId, action: "restoreVersion", versionId, dryRun?, reason?, confirmPhrase? }
// Volcado de presupuesto desde el admin. Simular: cualquier admin. Aplicar:
// Operaciones y contraseña reciente. Todo queda en Cambios y se puede deshacer.

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const dryRun = body.dryRun !== false;
  const admin = await requireAdmin(req, dryRun ? { minLevel: "support" } : { recentAuthMinutes: 5, capability: "import" });
  if (!admin.ok) return admin.response;
  const actor = { uid: admin.uid, name: admin.name, level: admin.level };
  const projectId = typeof body.projectId === "string" ? body.projectId : "";
  try {
    if (!projectId) throw new ChangeError("projectId requerido");
    const project = await db.doc(`projects/${projectId}`).get();
    if (!project.exists) throw new ChangeError("Proyecto no encontrado", 404);
    const pname = project.data()?.name || projectId;

    let plan;
    let summary: string;
    if (body.action === "import") {
      const mode: ImportMode = ["replace", "merge", "version"].includes(body.mode) ? body.mode : "merge";
      const accounts = sanitizeAccounts(body.accounts);
      if (!accounts.length) throw new ChangeError("No hay cuentas que importar");
      plan = await planBudget({ projectId, accounts, mode, actor, versionName: body.versionName, fileName: body.fileName });
      const label = { replace: "reemplaza el presupuesto", merge: "fusiona con el presupuesto", version: "guarda como versión" }[mode];
      summary = `${pname} · importación (${label})${body.fileName ? ` desde ${String(body.fileName).slice(0, 80)}` : ""}`;
    } else if (body.action === "restoreVersion") {
      if (typeof body.versionId !== "string") throw new ChangeError("versionId requerido");
      const v = await versionAccounts(projectId, body.versionId);
      plan = await planBudget({ projectId, accounts: v.accounts, mode: "replace", actor, fromVersionId: body.versionId });
      summary = `${pname} · vuelve a la versión "${v.name}"`;
    } else {
      throw new ChangeError("Acción no válida");
    }

    const res = await applyChangeSet({
      actor, changes: plan.changes, dryRun, reason: body.reason, confirmPhrase: body.confirmPhrase,
      action: body.action === "import" ? "budget_import" : "budget_restore", summary, capability: "import",
      // El reemplazo borra subcuentas sin gasto: es parte del flujo guiado, no un borrado suelto.
      deleteCapability: "import", meta: { stats: plan.stats, versionId: plan.versionId || null },
    });
    if (!dryRun && res.applied) await syncProjectLedger(projectId, { write: true }).catch((e) => console.error("[budget] ledger", e));
    return NextResponse.json({ ...res, warnings: plan.warnings, stats: plan.stats, versionId: plan.versionId });
  } catch (e) {
    const { status, body: b } = changeErrorBody(e);
    return NextResponse.json(b, { status });
  }
}
