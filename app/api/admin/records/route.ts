import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/firebase-admin";
import { requireAdmin } from "@/lib/require-admin";
import { sanitizeRecords, type RecordKind } from "@/lib/admin/records";
import { applyChangeSet, ChangeError, changeErrorBody } from "@/lib/server/admin/changeEngine";
import { planRecords } from "@/lib/server/admin/records";

// POST { projectId, kind: "suppliers"|"crew", records, mode: "add"|"upsert", dryRun?, reason?, confirmPhrase?, fileName? }
// Importa proveedores o equipo a un proyecto. Nunca borra.

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const dryRun = body.dryRun !== false;
  const admin = await requireAdmin(req, dryRun ? { minLevel: "support" } : { recentAuthMinutes: 5, capability: "import" });
  if (!admin.ok) return admin.response;
  const actor = { uid: admin.uid, name: admin.name, level: admin.level };
  try {
    const projectId = typeof body.projectId === "string" ? body.projectId : "";
    const kind: RecordKind = body.kind === "crew" ? "crew" : "suppliers";
    const project = projectId ? await db.doc(`projects/${projectId}`).get() : null;
    if (!project?.exists) throw new ChangeError("Proyecto no encontrado", 404);
    const records = sanitizeRecords(kind, body.records);
    if (!records.length) throw new ChangeError("No hay registros que importar");
    const plan = await planRecords({ projectId, kind, records, mode: body.mode === "upsert" ? "upsert" : "add", actor });
    if (!plan.changes.length) return NextResponse.json({ dryRun, previews: [], needsDoubleConfirm: [], projects: [projectId], applied: 0, warnings: ["Nada que importar: ya están todos"], stats: plan.stats });
    const label = kind === "crew" ? "equipo" : "proveedores";
    const res = await applyChangeSet({
      actor, changes: plan.changes, dryRun, reason: body.reason, confirmPhrase: body.confirmPhrase,
      action: kind === "crew" ? "import_crew" : "import_suppliers", capability: "import",
      summary: `${project.data()?.name || projectId} · importación de ${label}: ${plan.stats.created} nuevos, ${plan.stats.updated} actualizados${body.fileName ? ` (${String(body.fileName).slice(0, 80)})` : ""}`,
    });
    return NextResponse.json({ ...res, warnings: plan.warnings, stats: plan.stats });
  } catch (e) {
    const { status, body: b } = changeErrorBody(e);
    return NextResponse.json(b, { status });
  }
}
