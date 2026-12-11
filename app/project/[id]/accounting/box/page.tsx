"use client";
// Cajas: el estado vive en useBoxPage y cada parte de la pantalla en components/box/page.
import { StatementReconcile } from "@/components/box/StatementReconcile";
import Link from "next/link";
import { inter } from "@/lib/fonts";
import { ArrowLeft, ShieldAlert } from "lucide-react";

import { useBoxPage } from "@/components/box/page/useBoxPage";
import { BoxContext } from "@/components/box/page/context";
import { BoxHeader } from "@/components/box/page/BoxHeader";
import { BoxMain } from "@/components/box/page/BoxMain";
import { ExpenseDrawer } from "@/components/box/page/ExpenseDrawer";
import { CardModals } from "@/components/box/page/CardModals";
import { TransferModals } from "@/components/box/page/TransferModals";
import { FormModals } from "@/components/box/page/FormModals";

export default function BoxesPage() {
  const box = useBoxPage();
  const {
    projectId,
    permissionsLoading,
    loading,
    userId,
    userName,
    hasAccess,
    accessError,
    showReconcile,
    setShowReconcile,
    expenses,
    selectedBox,
    selectedEnvelope,
    showToast,
    loadData,
  } = box;

  // ─── Loading / Access ─────────────────────────────────────────────────────────
  if (loading || permissionsLoading) return (
    <div className={"min-h-screen bg-white flex items-center justify-center " + inter.className}>
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-slate-700" />
    </div>
  );

  if (!hasAccess || accessError) return (
    <div className={"min-h-screen bg-white flex items-center justify-center " + inter.className}>
      <div className="text-center max-w-md">
        <div className="hidden">
          <ShieldAlert size={28} className="text-red-500" />
        </div>
        <h2 className="text-[14px] font-semibold text-slate-900 mb-2">Acceso denegado</h2>
        <p className="text-slate-500 mb-6 text-[13px]">{accessError || "No tienes permisos para acceder a este módulo"}</p>
        <Link href={`/project/${projectId}/accounting`}
          className="inline-flex items-center gap-2 px-3 py-1.5 border border-[#E4E4E7] bg-[#F1F1F3] text-slate-900 hover:bg-[#E8E8EB] rounded-md text-[13px] font-medium">
          <ArrowLeft size={16} /> Volver a contabilidad
        </Link>
      </div>
    </div>
  );

  // ═══════════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════════════════════

  return (
    <BoxContext.Provider value={box}>
      <div className={"min-h-screen bg-white " + inter.className}>
        {/* Toast */}
        {selectedEnvelope && selectedBox && (
          <StatementReconcile open={showReconcile} onClose={() => setShowReconcile(false)} projectId={projectId} cardId={selectedBox.id} envelopeId={selectedEnvelope.id}
            userId={userId} userName={userName}
            expenses={expenses.filter((e) => e.envelopeId === selectedEnvelope.id).map((e) => ({
              id: e.id, displayNumber: e.displayNumber, supplier: e.supplier, totalAmount: e.totalAmount, pleoAmount: e.pleoAmount, conflictType: e.conflictType,
              date: e.date instanceof Date ? `${e.date.getFullYear()}-${String(e.date.getMonth() + 1).padStart(2, "0")}-${String(e.date.getDate()).padStart(2, "0")}` : "",
            }))}
            onDone={(msg) => { showToast("success", msg); void loadData(); }} />
        )}
        <BoxHeader />
        <BoxMain />
        <ExpenseDrawer />
        <CardModals />
        <TransferModals />
        <FormModals />
      </div>
    </BoxContext.Provider>
  );
}
