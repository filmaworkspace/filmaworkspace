// ─── Niveles de admin ────────────────────────────────────────────────────────
// Un admin (users/{uid}.role == "admin") tiene además un nivel:
//
//   support     Soporte: ve todo y ayuda ("Ver como"), no cambia datos.
//   operations  Operaciones: configura proyectos, importa, edita documentos.
//   superadmin  Superadmin: además borra, hace acciones masivas, purga la
//               papelera y gestiona a otros admins.
//
// Los admins que ya existían no tienen el campo: cuentan como superadmin para
// no quitarle a nadie lo que ya podía hacer.

export type AdminLevel = "support" | "operations" | "superadmin";

export const ADMIN_LEVELS: AdminLevel[] = ["support", "operations", "superadmin"];

export const ADMIN_LEVEL_LABEL: Record<AdminLevel, string> = {
  support: "Soporte",
  operations: "Operaciones",
  superadmin: "Superadmin",
};

export const ADMIN_LEVEL_HINT: Record<AdminLevel, string> = {
  support: "Ve todo y ayuda a los usuarios. No cambia datos.",
  operations: "Configura proyectos, importa presupuestos y edita documentos.",
  superadmin: "Todo lo anterior, más borrar, acciones masivas y gestionar admins.",
};

const RANK: Record<AdminLevel, number> = { support: 0, operations: 1, superadmin: 2 };

/** Nivel de un usuario, o null si no es admin. */
export function adminLevelOf(user: { role?: unknown; adminLevel?: unknown } | null | undefined): AdminLevel | null {
  if (!user || user.role !== "admin") return null;
  const l = user.adminLevel;
  return l === "support" || l === "operations" || l === "superadmin" ? l : "superadmin";
}

export function atLeast(level: AdminLevel | null | undefined, min: AdminLevel): boolean {
  return !!level && RANK[level] >= RANK[min];
}

/** Qué puede hacer cada nivel. Una sola tabla para el servidor y la interfaz. */
export type AdminCapability =
  | "view"            // ver el panel
  | "write"           // cambiar datos de proyectos, cuentas y usuarios
  | "money"           // tocar importes de facturas pagadas o POs cerradas (con doble confirmación)
  | "import"          // importar presupuestos, proveedores, equipo
  | "templates"       // crear y editar plantillas de proyecto
  | "createProject"   // asistente de alta y clonado
  | "delete"          // borrar documentos (van a la papelera)
  | "bulk"            // acciones masivas
  | "purge"           // vaciar la papelera definitivamente
  | "manageAdmins"    // cambiar el rol o el nivel de un usuario
  | "revert";         // deshacer cambios desde la auditoría

const MIN_LEVEL: Record<AdminCapability, AdminLevel> = {
  view: "support",
  write: "operations",
  money: "operations",
  import: "operations",
  templates: "operations",
  createProject: "operations",
  delete: "superadmin",
  bulk: "superadmin",
  purge: "superadmin",
  manageAdmins: "superadmin",
  revert: "operations",
};

export function can(level: AdminLevel | null | undefined, cap: AdminCapability): boolean {
  return atLeast(level, MIN_LEVEL[cap]);
}

export const minLevelFor = (cap: AdminCapability): AdminLevel => MIN_LEVEL[cap];
