"use client";

import { useUser } from "@/contexts/UserContext";
import { adminLevelOf, can, type AdminCapability, type AdminLevel } from "@/lib/admin/levels";

/** Nivel del admin conectado y qué puede hacer (para mostrar u ocultar acciones). */
export function useAdminLevel(): { level: AdminLevel | null; can: (cap: AdminCapability) => boolean } {
  const { user } = useUser();
  const level = adminLevelOf(user ? { role: user.role, adminLevel: user.adminLevel } : null);
  return { level, can: (cap) => can(level, cap) };
}
