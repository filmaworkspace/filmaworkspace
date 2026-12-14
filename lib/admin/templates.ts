// ─── Configuración de proyecto y plantillas (lógica pura) ────────────────────
// La "configuración" de un proyecto, como un objeto:
//   project     módulos, departamentos, fase, idioma (en projects/{id})
//   config      documentos de projects/{id}/config (aprobaciones, permisos,
//               coste, proyecto, plan de cuentas…)
//   teamConfig  documentos de projects/{id}/teamConfig (orden de departamentos,
//               formulario, nóminas, aprobaciones de equipo…)
//   budget      estructura del presupuesto (y, si se quiere, importes)
//
// Una plantilla es eso mismo sin nada de personas concretas: solo las crea
// Filma (decisión de producto) y se aplica a proyectos nuevos o existentes.

import type { FlatLine } from "./budgetImport";

export type TemplatePart = "modules" | "departments" | "approvals" | "permissions" | "cost" | "projectSettings" | "planCuentas" | "teamConfig" | "budget";

export const TEMPLATE_PARTS: { id: TemplatePart; label: string; hint: string }[] = [
  { id: "modules", label: "Módulos", hint: "Contabilidad, Equipo, Filma Sign" },
  { id: "departments", label: "Departamentos", hint: "Lista y orden" },
  { id: "approvals", label: "Flujos de aprobación", hint: "POs, facturas y caja (sin personas concretas)" },
  { id: "permissions", label: "Permisos de contabilidad", hint: "Qué puede hacer cada nivel" },
  { id: "cost", label: "Reglas de coste", hint: "Cuándo compromete una PO y realiza una factura" },
  { id: "projectSettings", label: "Ajustes del proyecto", hint: "Episodios y similares" },
  { id: "planCuentas", label: "Plan de cuentas contable", hint: "Cuentas del plan contable" },
  { id: "teamConfig", label: "Configuración de Equipo", hint: "Formulario de alta, nóminas, aprobaciones de equipo" },
  { id: "budget", label: "Estructura del presupuesto", hint: "Cuentas y subcuentas" },
];

/** Qué documento de config corresponde a cada parte. */
export const CONFIG_DOC_OF: Partial<Record<TemplatePart, string>> = {
  approvals: "approvals", permissions: "permissions", cost: "cost", projectSettings: "project", planCuentas: "planCuentas",
};

export interface ProjectSetup {
  project: { modules?: Record<string, boolean>; departments?: string[]; phase?: string; language?: string };
  config: Record<string, Record<string, unknown>>;
  teamConfig: Record<string, Record<string, unknown>>;
  budget: FlatLine[];
}

export interface TemplateBody extends ProjectSetup {
  name: string;
  description: string;
  parts: TemplatePart[];
  includeAmounts: boolean;
}

const META = new Set(["updatedAt", "updatedBy", "updatedByName", "createdAt", "createdBy", "createdByName"]);

/** Quita campos de quién/cuándo (no tienen sentido en otro proyecto). */
export function stripMeta<T extends Record<string, unknown>>(data: T | null | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data || {})) if (!META.has(k)) out[k] = v;
  return out;
}

type Step = Record<string, unknown> & { approverType?: string; approvers?: unknown };

/** Los pasos con "personas concretas" no se pueden llevar a otro proyecto: se vacían y se avisa. */
export function portableApprovals(data: Record<string, unknown>): { data: Record<string, unknown>; warnings: string[] } {
  const warnings: string[] = [];
  const out = stripMeta(data);
  for (const key of ["poApprovals", "invoiceApprovals", "boxApprovals"]) {
    const steps = Array.isArray(out[key]) ? (out[key] as Step[]) : null;
    if (!steps) continue;
    out[key] = steps.map((s, i) => {
      if (s.approverType === "fixed" && Array.isArray(s.approvers) && s.approvers.length) {
        warnings.push(`${key === "poApprovals" ? "POs" : key === "invoiceApprovals" ? "Facturas" : "Caja"}, paso ${i + 1}: aprobadores concretos; en el proyecto destino hay que elegirlos`);
        return { ...s, approvers: [] };
      }
      return s;
    });
  }
  return { data: out, warnings };
}

/** Plantilla a partir de la configuración de un proyecto. */
export function setupToTemplate(setup: ProjectSetup, o: { name: string; description: string; parts: TemplatePart[]; includeAmounts: boolean }): { template: TemplateBody; warnings: string[] } {
  const warnings: string[] = [];
  const has = (p: TemplatePart) => o.parts.includes(p);
  const config: Record<string, Record<string, unknown>> = {};
  for (const [part, docId] of Object.entries(CONFIG_DOC_OF) as [TemplatePart, string][]) {
    if (!has(part) || !setup.config[docId]) continue;
    if (docId === "approvals") { const r = portableApprovals(setup.config[docId]); config[docId] = r.data; warnings.push(...r.warnings); }
    else config[docId] = stripMeta(setup.config[docId]);
  }
  const teamConfig: Record<string, Record<string, unknown>> = {};
  if (has("teamConfig")) for (const [id, d] of Object.entries(setup.teamConfig)) teamConfig[id] = stripMeta(d);
  return {
    warnings,
    template: {
      name: o.name.trim().slice(0, 120), description: o.description.trim().slice(0, 500), parts: o.parts, includeAmounts: o.includeAmounts,
      project: {
        ...(has("modules") && setup.project.modules ? { modules: setup.project.modules } : {}),
        ...(has("departments") && setup.project.departments ? { departments: setup.project.departments } : {}),
      },
      config, teamConfig,
      budget: has("budget") ? setup.budget.map((l) => ({ ...l, b: o.includeAmounts ? l.b : 0 })) : [],
    },
  };
}

// ─── Comparar configuraciones ────────────────────────────────────────────────

/** Aplana un objeto a rutas "a.b[0].c" → texto, para comparar campo a campo. */
export function flattenConfig(v: unknown, prefix = "", out: Record<string, string> = {}): Record<string, string> {
  if (v && typeof v === "object" && !Array.isArray(v) && !(Object.keys(v).length === 1 && "__time" in (v as object))) {
    const keys = Object.keys(v as object).sort();
    if (!keys.length && prefix) out[prefix] = "{}";
    for (const k of keys) {
      if (!prefix && META.has(k)) continue;
      flattenConfig((v as Record<string, unknown>)[k], prefix ? `${prefix}.${k}` : k, out);
    }
  } else if (Array.isArray(v)) {
    if (!v.length && prefix) out[prefix] = "[]";
    v.forEach((x, i) => flattenConfig(x, `${prefix}[${i}]`, out));
  } else if (prefix) {
    out[prefix] = v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v);
  }
  return out;
}

export interface ConfigDiffRow { path: string; a: string | null; b: string | null }

export function compareSetups(a: Partial<ProjectSetup>, b: Partial<ProjectSetup>): ConfigDiffRow[] {
  const strip = (s: Partial<ProjectSetup>) => ({
    project: s.project || {},
    config: Object.fromEntries(Object.entries(s.config || {}).map(([k, v]) => [k, stripMeta(v)])),
    teamConfig: Object.fromEntries(Object.entries(s.teamConfig || {}).map(([k, v]) => [k, stripMeta(v)])),
  });
  const fa = flattenConfig(strip(a)), fb = flattenConfig(strip(b));
  const keys = [...new Set([...Object.keys(fa), ...Object.keys(fb)])].sort();
  return keys.filter((k) => fa[k] !== fb[k]).map((k) => ({ path: k, a: fa[k] ?? null, b: fb[k] ?? null }));
}

export const DEFAULT_DEPARTMENTS = ["Producción", "Dirección", "Fotografía", "Arte", "Sonido", "Vestuario", "Maquillaje", "Montaje"];

export const PROJECT_ROLES = ["EP", "PM", "Controller", "PC"] as const;
