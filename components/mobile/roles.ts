// Quién puede usar el escáner de acreditaciones en el móvil: coordinación de
// producción (rol de proyecto PC, Production Coordinator).
export function canScanAccreditations(member: Record<string, any> | null | undefined) {
  return member?.role === "PC";
}
