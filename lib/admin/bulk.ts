// ─── Acciones masivas (definición compartida) ────────────────────────────────
// Qué se puede hacer a muchos proyectos o usuarios a la vez. El servidor
// (lib/server/admin/bulk) convierte cada una en cambios por el carril seguro;
// solo un Superadmin puede aplicarlas.

export type BulkTarget = "projects" | "users";

export type BulkAction =
  | { target: "projects"; action: "module"; module: "accounting" | "team" | "sign"; on: boolean }
  | { target: "projects"; action: "phase"; phase: string }
  | { target: "projects"; action: "freeze"; on: boolean }
  | { target: "projects"; action: "addDepartment"; department: string }
  | { target: "projects"; action: "removeDepartment"; department: string }
  | { target: "projects"; action: "template"; templateId: string; parts: string[] }
  | { target: "projects"; action: "addMember"; uid: string; role: string | null; department: string | null; permissions: { config: boolean; accounting: boolean; team: boolean } }
  | { target: "users"; action: "slate"; on: boolean }
  | { target: "users"; action: "company"; companyId: string | null }
  | { target: "users"; action: "addToProject"; projectId: string; role: string | null; department: string | null; permissions: { config: boolean; accounting: boolean; team: boolean } };

export const BULK_LABEL: Record<string, string> = {
  module: "Activar o desactivar un módulo",
  phase: "Cambiar la fase",
  freeze: "Congelar o descongelar",
  addDepartment: "Añadir un departamento",
  removeDepartment: "Quitar un departamento",
  template: "Aplicar partes de una plantilla",
  addMember: "Añadir a una persona",
  slate: "Plan de Slate (dar o quitar)",
  company: "Asignar a una cuenta",
  addToProject: "Añadir a un proyecto",
};

export const BULK_ACTIONS: Record<BulkTarget, string[]> = {
  projects: ["module", "phase", "freeze", "addDepartment", "removeDepartment", "template", "addMember"],
  users: ["slate", "company", "addToProject"],
};

export const MAX_BULK_TARGETS = 300;
