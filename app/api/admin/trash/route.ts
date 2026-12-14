import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { changeErrorBody, purgeTrash, restoreFromTrash } from "@/lib/server/admin/changeEngine";

// POST { action: "restore", trashId, dryRun?, reason?, confirmPhrase? }
//      { action: "purge", trashIds: string[] }   (solo Superadmin)
// Papelera universal: lo que borra el admin se guarda aquí y se puede restaurar.

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const action = body.action;
  const dryRun = action === "restore" && body.dryRun !== false;
  const admin = await requireAdmin(req, action === "purge"
    ? { recentAuthMinutes: 5, capability: "purge" }
    : dryRun ? { minLevel: "support" } : { recentAuthMinutes: 5 });
  if (!admin.ok) return admin.response;
  const actor = { uid: admin.uid, name: admin.name, level: admin.level };
  try {
    if (action === "restore") {
      if (typeof body.trashId !== "string") return NextResponse.json({ error: "trashId requerido" }, { status: 400 });
      return NextResponse.json(await restoreFromTrash({ actor, trashId: body.trashId, dryRun, reason: body.reason, confirmPhrase: body.confirmPhrase }));
    }
    if (action === "purge") {
      if (!Array.isArray(body.trashIds) || !body.trashIds.length) return NextResponse.json({ error: "trashIds requerido" }, { status: 400 });
      return NextResponse.json(await purgeTrash({ actor, trashIds: body.trashIds }));
    }
    return NextResponse.json({ error: "Acción no válida" }, { status: 400 });
  } catch (e) {
    const { status, body: b } = changeErrorBody(e);
    return NextResponse.json(b, { status });
  }
}
