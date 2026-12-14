// ─── Configuración de proyecto, plantillas y altas (servidor) ────────────────
// Lee la configuración completa de un proyecto, la aplica a otro (desde una
// plantilla o copiando un proyecto) y monta los cambios de un proyecto nuevo.
// Todo sale como lista de cambios para el carril seguro.

import { db } from "@/lib/firebase-admin";
import { SERVER_NOW, type AdminChange } from "@/lib/admin/changes";
import { flatten, unflatten, type FlatLine, type ImportAccount } from "@/lib/admin/budgetImport";
import { CONFIG_DOC_OF, DEFAULT_DEPARTMENTS, portableApprovals, setupToTemplate, stripMeta, type ProjectSetup, type TemplateBody, type TemplatePart } from "@/lib/admin/templates";
import { ChangeError, type AdminActor } from "./changeEngine";
import { loadLiveBudget, liveToLines, planBudget, type ImportMode } from "./budget";
import { docToPlain } from "./json";

export async function readSetup(projectId: string): Promise<ProjectSetup & { name: string }> {
  const ref = db.doc(`projects/${projectId}`);
  const [p, cfg, team, live] = await Promise.all([ref.get(), ref.collection("config").get(), ref.collection("teamConfig").get(), loadLiveBudget(projectId)]);
  if (!p.exists) throw new ChangeError("Proyecto no encontrado", 404);
  const d = p.data() || {};
  return {
    name: d.name || projectId,
    project: { modules: d.modules || {}, departments: d.departments || [], phase: d.phase, language: d.language },
    config: Object.fromEntries(cfg.docs.map((x) => [x.id, docToPlain(x.data()) || {}])),
    teamConfig: Object.fromEntries(team.docs.map((x) => [x.id, docToPlain(x.data()) || {}])),
    budget: liveToLines(live),
  };
}

export async function readTemplate(templateId: string): Promise<TemplateBody> {
  const t = await db.doc(`adminTemplates/${templateId}`).get();
  if (!t.exists) throw new ChangeError("Plantilla no encontrada", 404);
  return docToPlain(t.data()) as unknown as TemplateBody;
}

const stamp = (actor: AdminActor) => ({ updatedAt: SERVER_NOW, updatedBy: actor.uid, updatedByName: `${actor.name} (Filma)` });

/** Cambios para llevar las partes elegidas de una configuración a un proyecto existente. */
export async function planApplySetup(o: {
  projectId: string; setup: Pick<ProjectSetup, "project" | "config" | "teamConfig" | "budget">; parts: TemplatePart[];
  budgetMode?: ImportMode; actor: AdminActor; label: string;
}): Promise<{ changes: AdminChange[]; warnings: string[] }> {
  const base = `projects/${o.projectId}`;
  const changes: AdminChange[] = [];
  const warnings: string[] = [];
  const has = (p: TemplatePart) => o.parts.includes(p);
  const projectPatch: Record<string, unknown> = {};
  if (has("modules") && o.setup.project.modules) projectPatch.modules = o.setup.project.modules;
  if (has("departments") && o.setup.project.departments?.length) projectPatch.departments = o.setup.project.departments;
  if (Object.keys(projectPatch).length) changes.push({ kind: "merge", path: base, data: projectPatch });
  for (const [part, docId] of Object.entries(CONFIG_DOC_OF) as [TemplatePart, string][]) {
    const data = o.setup.config[docId];
    if (!has(part)) continue;
    if (!data) { warnings.push(`${o.label} no tiene "${docId}": no se cambia`); continue; }
    changes.push({ kind: "set", path: `${base}/config/${docId}`, data: { ...stripMeta(data), ...stamp(o.actor) } });
  }
  if (has("teamConfig")) {
    for (const [id, data] of Object.entries(o.setup.teamConfig)) changes.push({ kind: "set", path: `${base}/teamConfig/${id}`, data: { ...stripMeta(data), ...stamp(o.actor) } });
  }
  if (has("budget") && o.setup.budget.length) {
    const plan = await planBudget({ projectId: o.projectId, accounts: unflatten(o.setup.budget), mode: o.budgetMode || "merge", actor: o.actor, versionName: `Desde ${o.label}` });
    changes.push(...plan.changes);
    warnings.push(...plan.warnings);
  }
  return { changes, warnings };
}

// ─── Proyecto nuevo (asistente y clonado) ────────────────────────────────────

export interface TeamEntry {
  uid: string; role?: string | null; department?: string | null; position?: string | null;
  permissions: { config: boolean; accounting: boolean; team: boolean };
  accountingAccessLevel?: string | null;
}

export interface ProjectSpec {
  id?: string;
  name: string;
  description?: string;
  phase?: string;
  language?: string;
  producers: string[];
  modules: { accounting: boolean; team: boolean; sign: boolean };
  departments?: string[];
  source:
    | { kind: "none" }
    | { kind: "template"; templateId: string }
    | { kind: "project"; projectId: string; parts: TemplatePart[]; includeAmounts: boolean; includeSuppliers: boolean; includeMembers: boolean };
  /** Presupuesto de un archivo: sustituye al de la plantilla o el proyecto origen. */
  budget?: ImportAccount[] | null;
  budgetName?: string;
  team: TeamEntry[];
}

const ID_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const shortId = () => Array.from({ length: 6 }, () => ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)]).join("");

export async function planNewProject(spec: ProjectSpec, actor: AdminActor): Promise<{ projectId: string; changes: AdminChange[]; warnings: string[]; summary: string }> {
  const name = (spec.name || "").trim().slice(0, 140);
  if (!name) throw new ChangeError("El nombre es obligatorio");
  const raw = (spec.id || "").trim();
  if (raw && !/^[a-zA-Z0-9_-]{3,40}$/.test(raw)) throw new ChangeError("El ID solo admite letras, números, guiones y guiones bajos (3 a 40)");
  let projectId = raw || shortId();
  for (let i = 0; !raw && i < 5 && (await db.doc(`projects/${projectId}`).get()).exists; i++) projectId = shortId();
  if ((await db.doc(`projects/${projectId}`).get()).exists) throw new ChangeError(`Ya existe un proyecto con el ID "${projectId}"`);

  const warnings: string[] = [];
  const base = `projects/${projectId}`;
  const changes: AdminChange[] = [];
  const producers = (spec.producers || []).filter((x) => typeof x === "string").slice(0, 10);

  // Configuración de partida.
  let setup: ProjectSetup = { project: {}, config: {}, teamConfig: {}, budget: [] };
  let parts: TemplatePart[] = [];
  let sourceLabel = "en blanco";
  let sourceMembers: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  let sourceSuppliers: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  if (spec.source.kind === "template") {
    const t = await readTemplate(spec.source.templateId);
    setup = t; parts = t.parts || [];
    sourceLabel = `plantilla "${t.name}"`;
  } else if (spec.source.kind === "project") {
    const src = spec.source;
    const s = await readSetup(src.projectId);
    parts = src.parts;
    const conv = setupToTemplate(s, { name: s.name, description: "", parts, includeAmounts: src.includeAmounts });
    setup = conv.template;
    if (src.includeMembers) {
      // Con las mismas personas, los aprobadores concretos siguen valiendo, y
      // los datos de la productora (config/company) también se copian.
      const raw: Record<string, Record<string, unknown>> = {};
      for (const [part, docId] of Object.entries(CONFIG_DOC_OF) as [TemplatePart, string][]) if (parts.includes(part) && s.config[docId]) raw[docId] = stripMeta(s.config[docId]);
      if (s.config.company) raw.company = stripMeta(s.config.company);
      setup = { ...setup, config: raw };
    } else {
      // Sin las personas, los aprobadores concretos no sirven.
      warnings.push(...conv.warnings);
    }
    sourceLabel = `copia de "${s.name}"`;
    if (src.includeMembers) sourceMembers = (await db.collection(`projects/${src.projectId}/members`).get()).docs;
    if (src.includeSuppliers) sourceSuppliers = (await db.collection(`projects/${src.projectId}/suppliers`).get()).docs;
  }
  const has = (p: TemplatePart) => parts.includes(p);

  changes.push({ kind: "set", path: base, data: {
    name, description: (spec.description || "").slice(0, 1000), phase: spec.phase || "Desarrollo", producers,
    departments: (spec.departments?.length ? spec.departments : has("departments") && setup.project.departments?.length ? setup.project.departments : DEFAULT_DEPARTMENTS).slice(0, 60),
    language: spec.language === "en" ? "en" : "es", createdAt: SERVER_NOW,
    modules: { accounting: !!spec.modules?.accounting, team: !!spec.modules?.team, sign: !!spec.modules?.sign },
    signBillTo: spec.modules?.sign ? producers[0] || null : null,
    createdBy: actor.uid, createdFrom: spec.source.kind === "none" ? null : sourceLabel,
  } });
  for (const pid of producers) changes.push({ kind: "set", path: `companyProjects/${pid}/projects/${projectId}`, data: { projectId, name, phase: spec.phase || "Desarrollo", addedAt: SERVER_NOW } });

  for (const [docId, data] of Object.entries(setup.config || {})) {
    if (!data) continue;
    const clean = docId === "approvals" && spec.source.kind === "template" ? portableApprovals(data).data : stripMeta(data);
    changes.push({ kind: "set", path: `${base}/config/${docId}`, data: { ...clean, ...stamp(actor) } });
  }
  for (const [id, data] of Object.entries(setup.teamConfig || {})) changes.push({ kind: "set", path: `${base}/teamConfig/${id}`, data: { ...stripMeta(data), ...stamp(actor) } });

  // Presupuesto: el del archivo manda sobre el de la plantilla o el origen.
  const lines: FlatLine[] = spec.budget?.length ? flatten(spec.budget) : setup.budget || [];
  if (lines.length) {
    const accIds = new Map<string, string>();
    for (const l of lines) {
      let accId = accIds.get(l.a);
      if (!accId) {
        accId = db.collection(`${base}/accounts`).doc().id;
        accIds.set(l.a, accId);
        changes.push({ kind: "set", path: `${base}/accounts/${accId}`, data: { code: l.a, description: l.ad, createdAt: SERVER_NOW, createdBy: actor.uid, source: "admin_build" } });
      }
      if (!l.c) continue;
      const subId = db.collection(`${base}/accounts/${accId}/subaccounts`).doc().id;
      changes.push({ kind: "set", path: `${base}/accounts/${accId}/subaccounts/${subId}`, data: { code: l.c, description: l.d, committed: 0, actual: 0, accountId: accId, createdAt: SERVER_NOW, createdBy: actor.uid, source: "admin_build" } });
      changes.push({ kind: "set", path: `${base}/budgetLines/${subId}`, data: { budgeted: Math.round((l.b || 0) * 100) / 100, accountId: accId, code: l.c } });
    }
    changes.push({ kind: "set", path: `${base}/budgetVersions/${db.collection(`${base}/budgetVersions`).doc().id}`, data: {
      name: (spec.budgetName || "").trim() || "Presupuesto inicial", source: "import", mode: "replace", lines,
      total: Math.round(lines.reduce((t, l) => t + (l.b || 0), 0) * 100) / 100, count: lines.filter((l) => l.c).length,
      current: true, createdAt: SERVER_NOW, createdBy: actor.uid, createdByName: actor.name,
    } });
  }

  for (const s of sourceSuppliers) {
    changes.push({ kind: "set", path: `${base}/suppliers/${s.id}`, data: { ...stripMeta(docToPlain(s.data()) || {}), hasAssignedPOs: false, hasAssignedInvoices: false, createdAt: SERVER_NOW, createdBy: actor.uid, source: "admin_clone" } });
  }

  // Equipo: el del asistente manda sobre el copiado del origen.
  const team = new Map<string, Record<string, unknown>>();
  for (const m of sourceMembers) {
    const d = docToPlain(m.data()) || {};
    team.set(m.id, { role: d.role ?? null, department: d.department ?? null, position: d.position ?? null, permissions: d.permissions || { config: false, accounting: false, team: false }, ...(d.accountingAccessLevel ? { accountingAccessLevel: d.accountingAccessLevel } : {}), ...(d.boxAccess !== undefined ? { boxAccess: !!d.boxAccess } : {}) });
  }
  for (const t of spec.team || []) {
    if (typeof t?.uid !== "string" || !t.uid) continue;
    team.set(t.uid, {
      role: t.role || null, department: t.department || null, position: t.position || null,
      permissions: { config: !!t.permissions?.config, accounting: !!t.permissions?.accounting, team: !!t.permissions?.team },
      ...(t.accountingAccessLevel ? { accountingAccessLevel: t.accountingAccessLevel } : {}),
    });
  }
  if (team.size) {
    const users = await db.getAll(...[...team.keys()].map((u) => db.doc(`users/${u}`)));
    users.forEach((u) => {
      const shared = team.get(u.id)!;
      if (!u.exists) { warnings.push(`El usuario ${u.id} no existe: no se añade`); return; }
      const ud = u.data() || {};
      changes.push({ kind: "set", path: `${base}/members/${u.id}`, data: { userId: u.id, name: ud.name || "", email: ud.email || "", ...shared, addedAt: SERVER_NOW } });
      changes.push({ kind: "set", path: `userProjects/${u.id}/projects/${projectId}`, data: { projectId, ...shared, addedAt: SERVER_NOW } });
    });
  }

  const summary = `Alta de "${name}" (${projectId}) · ${sourceLabel}${lines.length ? ` · ${lines.filter((l) => l.c).length} subcuentas` : ""}${team.size ? ` · ${team.size} personas` : ""}`;
  return { projectId, changes, warnings, summary };
}
