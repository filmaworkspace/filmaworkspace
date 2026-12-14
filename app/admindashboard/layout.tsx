"use client";

// ─── Panel de administración: estructura común ───────────────────────────────
// Menú lateral (AdminShell), datos compartidos (AdminDataProvider), ⌘K y
// control de acceso: admins ven
// todo; los agentes de soporte solo Soporte y Guías, y los de Ventas también
// Facturación (presupuestos y facturas).

import { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useUser } from "@/contexts/UserContext";
import { AdminDataProvider } from "@/components/admin/AdminData";
import AdminShell from "@/components/admin/AdminShell";
import CommandPalette, { useCommandPaletteHotkey } from "@/components/admin/CommandPalette";
import { PageLoading } from "@/components/ds";
import { BILLING_PATH, isSalesAgent } from "@/lib/admin/sales";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useUser();
  const router = useRouter();
  const pathname = usePathname();
  const [cmdk, setCmdk] = useState(false);
  const isAdmin = user?.role === "admin";
  const isAgent = user?.role === "support_agent";
  const agentAllowed = pathname.startsWith("/admindashboard/support") || pathname.startsWith("/admindashboard/guides") ||
    (isSalesAgent(user) && pathname.startsWith(BILLING_PATH));

  useEffect(() => {
    if (isLoading) return;
    if (!user || (!isAdmin && !isAgent) || user.impersonatedBy) { router.replace("/dashboard"); return; }
    if (isAgent && !agentAllowed) router.replace("/admindashboard/support");
  }, [isLoading, user, isAdmin, isAgent, agentAllowed, router]);

  useCommandPaletteHotkey(setCmdk);
  useEffect(() => {
    const open = () => setCmdk(true);
    window.addEventListener("admin:cmdk", open);
    return () => window.removeEventListener("admin:cmdk", open);
  }, []);

  const openSearch = useCallback(() => setCmdk(true), []);

  if (isLoading || !user || (!isAdmin && !isAgent) || (isAgent && !agentAllowed)) return <PageLoading />;

  return (
    <AdminDataProvider>
      <Suspense fallback={<PageLoading />}>
        <AdminShell isAdmin={isAdmin} onSearch={openSearch}>{children}</AdminShell>
      </Suspense>
      <CommandPalette open={cmdk} onClose={() => setCmdk(false)} isAdmin={isAdmin} />
    </AdminDataProvider>
  );
}
