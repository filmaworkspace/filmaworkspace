// ─── Acciones masivas (servidor) ─────────────────────────────────────────────
// Convierte una acción sobre muchos proyectos o usuarios en cambios. Cada
// cambio lee el estado actual, así que la simulación enseña exactamente qué
// documentos se tocan y cuáles ya estaban así (sin cambios).

import { db } from "@/lib/firebase-admin";
import { SERVER_NOW, type AdminChange } from "@/lib/admin/changes";
import { MAX_BULK_TARGETS, type BulkAction } from "@/lib/admin/bulk";
import { PROJECT_ROLES, type TemplatePart } from "@/lib/admin/templates";
import { ChangeError, type AdminActor } from "./changeEngine";
import { planApplySetup, readTemplate } from "./projectSetup";

const roleOk = (r: unknown) => (typeof r === "string" && (PROJECT_ROLES as readonly string[]).includes(r) ? r : null);
const perms = (p: unknown) => {
  const x = (p || {}) as Record<string, unknown>;
  return { config: !!x.config, accounting: !!x.accounting, team: !!x.team };
};

export async function planBulk(a: BulkAction, ids: string[], actor: AdminActor): Promise<{ changes: AdminChange[]; warnings: string[]; summary: string }> {
  const targets = [...new Set(ids.filter((x) => typeof x === "string" && /^[\w-]+$/.test(x)))];
  if (!targets.length) throw new ChangeError("No hay nada seleccionado");
  if (targets.length > MAX_BULK_TARGETS) throw new ChangeError(`Máximo ${MAX_BULK_TARGETS} a la vez`);
  const changes: AdminChange[] = [];
  const warnings: string[] = [];
  const n = targets.length;

  if (a.target === "projects") {
    const snaps = await db.getAll(...targets.map((id) => db.doc(`projects/${id}`)));
    const live = snaps.filter((s) => s.exists);
    if (live.length < n) warnings.push(`${n - live.length} proyecto(s) no existen y se ignoran`);
    switch (a.action) {
      case "module":
        if (!["accounting", "team", "sign"].includes(a.module)) throw new ChangeError("Módulo no válido");
        live.forEach((s) => changes.push({ kind: "merge", path: s.ref.path, data: { [`modules.${a.module}`]: !!a.on } }));
        return { changes, warnings, summary: `${a.on ? "Activar" : "Desactivar"} ${a.module} en ${live.length} proyectos` };
      case "phase":
        if (!a.phase) throw new ChangeError("Elige la fase");
        live.forEach((s) => changes.push({ kind: "merge", path: s.ref.path, data: { phase: a.phase } }));
        return { changes, warnings, summary: `Fase "${a.phase}" en ${live.length} proyectos` };
      case "freeze":
        live.forEach((s) => {
          if (a.on === false && s.data()?.trashedAt) { warnings.push(`${s.data()?.name}: está en la papelera, no se descongela`); return; }
          changes.push({ kind: "merge", path: s.ref.path, data: a.on ? { frozen: true, frozenAt: SERVER_NOW, frozenBy: actor.uid, frozenReason: "Acción masiva" } : { frozen: false, frozenAt: null, frozenBy: null, frozenReason: null } });
        });
        return { changes, warnings, summary: `${a.on ? "Congelar" : "Descongelar"} ${live.length} proyectos` };
      case "addDepartment":
      case "removeDepartment": {
        const dep = (a.department || "").trim();
        if (!dep) throw new ChangeError("Escribe el departamento");
        live.forEach((s) => {
          const cur: string[] = s.data()?.departments || [];
          const next = a.action === "addDepartment" ? (cur.includes(dep) ? cur : [...cur, dep]) : cur.filter((d) => d !== dep);
          changes.push({ kind: "merge", path: s.ref.path, data: { departments: next } });
        });
        return { changes, warnings, summary: `${a.action === "addDepartment" ? "Añadir" : "Quitar"} el departamento "${dep}" en ${live.length} proyectos` };
      }
      case "template": {
        const t = await readTemplate(a.templateId);
        const parts = (a.parts || []).filter((p) => (t.parts || []).includes(p as TemplatePart)) as TemplatePart[];
        if (!parts.length) throw new ChangeError("Elige qué partes aplicar");
        for (const s of live) {
          const plan = await planApplySetup({ projectId: s.id, setup: t, parts, budgetMode: "merge", actor, label: `plantilla "${t.name}"` });
          changes.push(...plan.changes);
          warnings.push(...plan.warnings.map((w) => `${s.data()?.name}: ${w}`));
        }
        return { changes, warnings, summary: `Plantilla "${t.name}" en ${live.length} proyectos` };
      }
      case "addMember": {
        const u = await db.doc(`users/${a.uid}`).get();
        if (!u.exists) throw new ChangeError("Usuario no encontrado");
        const shared = { role: roleOk(a.role), department: a.department || null, position: null, permissions: perms(a.permissions) };
        live.forEach((s) => {
          changes.push({ kind: "set", path: `${s.ref.path}/members/${a.uid}`, data: { userId: a.uid, name: u.data()?.name || "", email: u.data()?.email || "", ...shared, addedAt: SERVER_NOW } });
          changes.push({ kind: "set", path: `userProjects/${a.uid}/projects/${s.id}`, data: { projectId: s.id, ...shared, addedAt: SERVER_NOW } });
        });
        return { changes, warnings, summary: `Añadir a ${u.data()?.name || a.uid} en ${live.length} proyectos` };
      }
    }
  }

  if (a.target === "users") {
    const snaps = await db.getAll(...targets.map((id) => db.doc(`users/${id}`)));
    const live = snaps.filter((s) => s.exists);
    if (live.length < n) warnings.push(`${n - live.length} usuario(s) no existen y se ignoran`);
    switch (a.action) {
      case "slate":
        live.forEach((s) => changes.push({ kind: "merge", path: s.ref.path, data: { budgetingAccess: !!a.on } }));
        return { changes, warnings, summary: `${a.on ? "Dar" : "Quitar"} el plan de Slate a ${live.length} usuarios` };
      case "company": {
        if (a.companyId && !(await db.doc(`producers/${a.companyId}`).get()).exists) throw new ChangeError("Cuenta no encontrada");
        live.forEach((s) => changes.push({ kind: "merge", path: s.ref.path, data: { companyId: a.companyId || null } }));
        return { changes, warnings, summary: `${a.companyId ? "Asignar a una cuenta" : "Quitar la cuenta"} a ${live.length} usuarios` };
      }
      case "addToProject": {
        const p = await db.doc(`projects/${a.projectId}`).get();
        if (!p.exists) throw new ChangeError("Proyecto no encontrado");
        const shared = { role: roleOk(a.role), department: a.department || null, position: null, permissions: perms(a.permissions) };
        live.forEach((s) => {
          changes.push({ kind: "set", path: `projects/${a.projectId}/members/${s.id}`, data: { userId: s.id, name: s.data()?.name || "", email: s.data()?.email || "", ...shared, addedAt: SERVER_NOW } });
          changes.push({ kind: "set", path: `userProjects/${s.id}/projects/${a.projectId}`, data: { projectId: a.projectId, ...shared, addedAt: SERVER_NOW } });
        });
        return { changes, warnings, summary: `Añadir ${live.length} usuarios a ${p.data()?.name || a.projectId}` };
      }
    }
  }
  throw new ChangeError("Acción no válida");
}
