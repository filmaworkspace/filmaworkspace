"use client";

import { useCallback } from "react";
import { useAdminData } from "@/components/admin/AdminData";

const COLLECTION_LABEL: Record<string, string> = {
  pos: "PO", invoices: "Factura", payments: "Pago", suppliers: "Proveedor", accounts: "Cuenta", subaccounts: "Subcuenta",
  budgetLines: "Cifra", members: "Miembro", config: "Config", crew: "Equipo", departments: "Departamento",
  teamConfig: "Config. equipo", budgetVersions: "Versión de presupuesto", cardExpenses: "Gasto tarjeta",
  cashMovements: "Movimiento caja", manualEntries: "Apunte", paymentForecasts: "Previsión de pago",
};

/** Etiqueta legible de una ruta: "Proyecto X › PO › abc123". */
export function usePathLabel() {
  const { projects, users, producers } = useAdminData();
  return useCallback((path: string) => {
    const parts = path.split("/");
    const out: string[] = [];
    for (let i = 0; i < parts.length; i += 2) {
      const col = parts[i], id = parts[i + 1];
      if (i === 0 && col === "projects") out.push(projects.find((p) => p.id === id)?.name || id);
      else if (i === 0 && (col === "users" || col === "userProjects")) out.push(users.find((u) => u.id === id)?.name || users.find((u) => u.id === id)?.email || id);
      else if (i === 0 && col === "producers") out.push(producers.find((p) => p.id === id)?.name || id);
      else if (i === 0 && col === "adminTemplates") out.push(`Plantilla ${id}`);
      else out.push(`${COLLECTION_LABEL[col] || col} ${id}`);
    }
    return out.join(" › ");
  }, [projects, users, producers]);
}
