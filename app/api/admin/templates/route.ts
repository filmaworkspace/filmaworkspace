import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/firebase-admin";
import { requireAdmin } from "@/lib/require-admin";
import { SERVER_NOW } from "@/lib/admin/changes";
import { setupToTemplate, TEMPLATE_PARTS, type TemplatePart } from "@/lib/admin/templates";
import { applyChangeSet, ChangeError, changeErrorBody } from "@/lib/server/admin/changeEngine";
import { planApplySetup, readSetup, readTemplate } from "@/lib/server/admin/projectSetup";

// Plantillas de proyecto (solo las crea Filma).
// POST { action: "fromProject", projectId, name, description?, parts, includeAmounts }
//      { action: "update", templateId, name?, description? }
//      { action: "delete", templateId }
//      { action: "apply", templateId, projectId, parts, budgetMode? }
// Todas con dryRun / reason / confirmPhrase, por el carril seguro.

export const maxDuration = 300;

const PARTS = new Set(TEMPLATE_PARTS.map((p) => p.id));
const parseParts = (v: unknown): TemplatePart[] => (Array.isArray(v) ? v.filter((x): x is TemplatePart => PARTS.has(x)) : []);

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const dryRun = body.dryRun !== false;
  const capability = body.action === "apply" ? "write" : "templates";
  const admin = await requireAdmin(req, dryRun ? { minLevel: "support" } : { recentAuthMinutes: 5, capability });
  if (!admin.ok) return admin.response;
  const actor = { uid: admin.uid, name: admin.name, level: admin.level };
  const common = { actor, dryRun, reason: body.reason, confirmPhrase: body.confirmPhrase };
  try {
    switch (body.action) {
      case "fromProject": {
        const parts = parseParts(body.parts);
        if (!parts.length) throw new ChangeError("Elige qué partes lleva la plantilla");
        const name = String(body.name || "").trim();
        if (!name) throw new ChangeError("Ponle nombre a la plantilla");
        const setup = await readSetup(String(body.projectId || ""));
        const { template, warnings } = setupToTemplate(setup, { name, description: String(body.description || ""), parts, includeAmounts: !!body.includeAmounts });
        const id = db.collection("adminTemplates").doc().id;
        const res = await applyChangeSet({
          ...common, capability: "templates", silent: true, action: "template_create", summary: `Plantilla "${name}" desde ${setup.name}`,
          changes: [{ kind: "set", path: `adminTemplates/${id}`, data: { ...template, sourceProjectId: body.projectId, sourceProjectName: setup.name, createdAt: SERVER_NOW, createdBy: admin.uid, createdByName: admin.name, updatedAt: SERVER_NOW } }],
        });
        return NextResponse.json({ ...res, warnings, templateId: id });
      }
      case "update": {
        const t = await readTemplate(String(body.templateId || ""));
        const patch: Record<string, unknown> = { updatedAt: SERVER_NOW };
        if (typeof body.name === "string" && body.name.trim()) patch.name = body.name.trim().slice(0, 120);
        if (typeof body.description === "string") patch.description = body.description.trim().slice(0, 500);
        const res = await applyChangeSet({ ...common, capability: "templates", silent: true, action: "template_update", summary: `Plantilla "${t.name}" editada`, changes: [{ kind: "merge", path: `adminTemplates/${body.templateId}`, data: patch }] });
        return NextResponse.json(res);
      }
      case "delete": {
        const t = await readTemplate(String(body.templateId || ""));
        const res = await applyChangeSet({ ...common, capability: "templates", deleteCapability: "templates", silent: true, action: "template_delete", summary: `Plantilla "${t.name}" borrada`, changes: [{ kind: "delete", path: `adminTemplates/${body.templateId}` }] });
        return NextResponse.json(res);
      }
      case "apply": {
        const parts = parseParts(body.parts);
        if (!parts.length) throw new ChangeError("Elige qué partes aplicar");
        const t = await readTemplate(String(body.templateId || ""));
        const projectId = String(body.projectId || "");
        const p = await db.doc(`projects/${projectId}`).get();
        if (!p.exists) throw new ChangeError("Proyecto no encontrado", 404);
        const usable = parts.filter((x) => (t.parts || []).includes(x));
        const plan = await planApplySetup({ projectId, setup: t, parts: usable, budgetMode: body.budgetMode === "replace" ? "replace" : "merge", actor, label: `plantilla "${t.name}"` });
        if (!plan.changes.length) throw new ChangeError("La plantilla no tiene nada de lo elegido");
        const res = await applyChangeSet({
          ...common, action: "template_apply", deleteCapability: "import",
          summary: `${p.data()?.name || projectId} · plantilla "${t.name}" (${usable.map((x) => TEMPLATE_PARTS.find((y) => y.id === x)?.label).join(", ")})`,
          changes: plan.changes,
        });
        return NextResponse.json({ ...res, warnings: plan.warnings });
      }
      default:
        throw new ChangeError("Acción no válida");
    }
  } catch (e) {
    const { status, body: b } = changeErrorBody(e);
    return NextResponse.json(b, { status });
  }
}
