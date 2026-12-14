// Agentes de soporte de Ventas: además de Soporte y Guías, hacen presupuestos
// y facturas de Filma a sus clientes (admindashboard → Facturación).

export const BILLING_PATH = "/admindashboard/accounts/billing";

export function isSalesAgent(u: { role?: string | null; supportSpecialty?: string | null } | null | undefined): boolean {
  return u?.role === "support_agent" && (u.supportSpecialty === "sales" || u.supportSpecialty === "both");
}
