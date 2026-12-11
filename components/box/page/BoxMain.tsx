"use client";
// Contenido de cada pestaña: Hoy, Bandeja, Efectivo, Tarjetas y Transferencias.
import { errorText } from "@/lib/toast";
import CashBox from "@/components/box/CashBox";
import { Inbox as BoxInbox } from "@/components/box/Inbox";
import { TodayPanel } from "@/components/box/TodayPanel";
import { sendEnvelopeToApproval } from "@/lib/boxApproval";
import { PendingApprovalNotice } from "@/components/accounting/ApprovalFlow";
import { Button, EmptyState, IconButton, Input, Menu, MenuItem, MenuSeparator, Segmented } from "@/components/ds";
import SearchBar from "@/components/SearchBar";
import { matchAmount, matchCode, matchWords } from "@/lib/search";
import { doc } from "firebase/firestore";
import { ref } from "firebase/storage";
import { ArrowLeft, Check, ChevronDown, Eye, Lock, Plus, Scale, Search, Trash2, MoreHorizontal } from "lucide-react";
import { SignInApp } from "@/components/box/SignInApp";
import { type SignDirection, type SignMoment } from "@/lib/box/signatures";
import { type Envelope, cardEnvState, detectBank, CONFLICT_CONFIG } from "./types";
import { useBox } from "./context";

export function BoxMain() {
  const {
    router,
    projectId,
    saving,
    setSaving,
    userId,
    userName,
    projectName,
    mainTab,
    setShowReconcile,
    departments,
    subAccounts,
    searchTerm,
    setSearchTerm,
    envSearch,
    setEnvSearch,
    trfSearch,
    setTrfSearch,
    trfField,
    setTrfField,
    envField,
    setEnvField,
    envStatus,
    setEnvStatus,
    ENV_FIELDS,
    boxes,
    envelopes,
    expenses,
    selectedBox,
    setSelectedBox,
    selectedEnvelope,
    setSelectedEnvelope,
    setShowEditBoxModal,
    setShowDeleteBoxModal,
    setShowCreateEnvelopeModal,
    setShowDeleteEnvelopeModal,
    setShowImportModal,
    setShowReceiptImportModal,
    setReceiptFiles,
    setShowManualExpenseModal,
    setCardExpensesList,
    setEditBoxForm,
    drawerExpense,
    formSubmissions,
    setShowSendBoxFormModal,
    setBoxFormRequesterName,
    setBoxFormMessage,
    setBoxFormTargetEnvelopeId,
    setGeneratedBoxResult,
    setShowVolcarModal,
    showVolcadas,
    setShowVolcadas,
    setVolcarTargetEnvelopeId,
    setVolcarExpenseData,
    setShowVolcarSupplierDropdown,
    transferEnvelopes,
    selectedTransferEnvelope,
    setSelectedTransferEnvelope,
    setShowDeleteTransferEnvelopeModal,
    setShowAddExpenseModal,
    setShowSettleModal,
    setShowAddAdvanceModal,
    setAdvanceForm,
    setExpensesList,
    setSettleForm,
    showToast,
    goTo,
    fmt,
    fmtDate,
    loadData,
    openDrawer,
    canDeleteBox,
    canDeleteEnvelope,
    handleReviewExpense,
    createEmptyCardExpense,
    handleCloseEnvelope,
    canDeleteTransferEnvelope,
    createEmptyExpense,
    handleDeleteExpense,
    getTotalAdvance,
    getSettlementPreview,
    filteredBoxes,
    filteredTransferEnvelopes,
    cardEnvelopes,
    envelopeExpenses,
    currentTransferExpenses,
    pendingFormSubmissions,
  } = useBox();
  return (
    <>
        {/* Main Content */}
        {mainTab === "hoy" ? (
          <TodayPanel projectId={projectId} onGo={goTo} />
        ) : mainTab === "bandeja" ? (
          <BoxInbox projectId={projectId} userId={userId} userName={userName} subAccounts={subAccounts} onToast={showToast} onChanged={loadData} />
        ) : mainTab === "cash" ? (
          <CashBox
            projectId={projectId}
            projectName={projectName}
            userId={userId}
            userName={userName}
            subAccounts={subAccounts.map((s) => ({ code: s.code, description: s.description }))}
            departments={departments}
            onToast={showToast}
          />
        ) : (
        <div className="px-6 pt-6 sm:px-10 pb-8">
          <div className="flex gap-6">

            {/* ── Left Panel ──────────────────────────────────────────────────────── */}
            <div className="w-64 flex-shrink-0">
              <div className="sticky top-[85px]">
                <div className="mb-4">
                  <div className="relative">
                    <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      placeholder={mainTab === "tarjetas" ? "Tarjeta, código o departamento" : "Persona, nº de sobre o departamento"}
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      className="pl-8"
                    />
                  </div>
                </div>

                {mainTab === "tarjetas" ? (
                  <div className="space-y-1">
                    {filteredBoxes.map(box => {
                      const openCount = envelopes.filter(e => e.boxId === box.id && e.status === "open").length;
                      const isSelected = selectedBox?.id === box.id;
                      return (
                        <button key={box.id} onClick={() => { setSelectedBox(box); setSelectedEnvelope(null); }}
                          className={`relative flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left ${isSelected ? "bg-[#F4F4F5]" : "hover:bg-[#FAFAFA]"}`}>
                          {isSelected && <span className="absolute inset-y-1 left-0 w-[2px] rounded bg-slate-900" />}
                          <span className="min-w-0">
                            <span className="block truncate text-[13px] font-medium text-slate-900">{box.name}</span>
                            <span className="block text-xs text-slate-500"><span className="font-mono">{box.code}</span>{box.department ? ` · ${box.department}` : ""}</span>
                          </span>
                          {openCount > 0 && <span className="text-xs tabular-nums text-amber-800" title="Sobres abiertos">{openCount} abierto{openCount > 1 ? "s" : ""}</span>}
                        </button>
                      );
                    })}
                    {filteredBoxes.length === 0 && (
                      <p className="text-center py-8 text-slate-400 text-[13px]">{searchTerm ? "Sin resultados" : "No hay tarjetas"}</p>
                    )}
                  </div>
                ) : (
                  <>
                  {/* Solicitudes recibidas (pendientes de volcar) */}
                  {mainTab === "transfers" && pendingFormSubmissions > 0 && (
                    <div className="mb-4">
                      <p className="mb-2 px-1 text-xs font-medium text-slate-500">
                        Solicitudes recibidas <span className="font-normal text-amber-800">{pendingFormSubmissions}</span>
                      </p>
                      <div className="space-y-1">
                        {formSubmissions.filter((fs) => !fs.importedToEnvelopeId).map((fs) => (
                          <div key={fs.id} className="rounded-md border border-slate-200 p-3 text-left">
                            <div className="flex items-start justify-between gap-1 mb-1">
                              <p className="text-[13px] font-medium text-slate-900 leading-tight">{fs.requesterName}</p>
                              <span className="flex-shrink-0 text-xs text-amber-800">Pendiente</span>
                            </div>
                            <p className="text-xs text-slate-500">
                              {fs.expenseCount} gasto{fs.expenseCount !== 1 ? "s" : ""} · <strong>{new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(fs.totalAmount)} €</strong>
                            </p>
                            <p className="text-xs text-slate-400 mt-0.5">{fs.submittedAt.toLocaleDateString("es-ES")}</p>
                            <button
                              onClick={() => {
                                setShowVolcarModal(fs.id);
                                setVolcarTargetEnvelopeId(fs.targetEnvelopeId && transferEnvelopes.some(e => e.id === fs.targetEnvelopeId && e.status === "draft") ? fs.targetEnvelopeId : "");
                                const today = new Date().toISOString().slice(0, 10);
                                setVolcarExpenseData(fs.expenses.map((exp) => {
                                  const total = Number(exp.amount) || 0;
                                  const vatRate = 21;
                                  const baseAmount = Math.round((total / (1 + vatRate / 100)) * 100) / 100;
                                  return {
                                    supplier: "", // el proveedor de la factura/ticket, NO el solicitante
                                    supplierTaxId: "",
                                    type: "ticket" as "invoice" | "ticket",
                                    date: today,
                                    irpfRate: 0,
                                    items: [{ id: crypto.randomUUID(), subAccountCode: "", subAccountDescription: "", baseAmount, vatRate, showSubAccountDropdown: false, subAccountSearch: "" }],
                                  };
                                }));
                                setShowVolcarSupplierDropdown(null);
                              }}
                              className="mt-2 w-full rounded-md border border-[#E4E4E7] bg-[#F1F1F3] px-2 py-1.5 text-xs font-medium text-slate-900 hover:bg-[#E8E8EB]">
                              Volcar a sobre →
                            </button>
                          </div>
                        ))}
                      </div>
                      <div className="border-t border-slate-100 mt-3 mb-3" />
                    </div>
                  )}

                  {/* Solicitudes volcadas (histórico, colapsado) */}
                  {mainTab === "transfers" && formSubmissions.some((fs) => fs.importedToEnvelopeId) && (
                    <div className="mb-4">
                      <button
                        onClick={() => setShowVolcadas(!showVolcadas)}
                        className="w-full flex items-center justify-between px-1 mb-2"
                      >
                        <p className="text-xs font-medium text-slate-500">
                          Solicitudes volcadas
                          <span className="ml-1.5 text-slate-300">{formSubmissions.filter((fs) => fs.importedToEnvelopeId).length}</span>
                        </p>
                        <ChevronDown size={12} className={`text-slate-400 transition-transform ${showVolcadas ? "rotate-180" : ""}`} />
                      </button>
                      {showVolcadas && (
                        <div className="space-y-1">
                          {formSubmissions.filter((fs) => fs.importedToEnvelopeId).map((fs) => (
                            <div key={fs.id} className="rounded-md border border-slate-200 p-3 text-left">
                              <div className="flex items-start justify-between gap-1 mb-1">
                                <p className="text-[13px] font-medium text-slate-900 leading-tight">{fs.requesterName}</p>
                                <span className="flex-shrink-0 text-xs text-emerald-800">Volcado</span>
                              </div>
                              <p className="text-xs text-slate-500">
                                {fs.expenseCount} gasto{fs.expenseCount !== 1 ? "s" : ""} · <strong>{new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(fs.totalAmount)} €</strong>
                              </p>
                              <p className="text-xs text-slate-400 mt-0.5">{fs.submittedAt.toLocaleDateString("es-ES")}</p>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="border-t border-slate-100 mt-3 mb-3" />
                    </div>
                  )}
                  <div className="space-y-1">
                    {filteredTransferEnvelopes.map(envelope => {
                      const isSelected = selectedTransferEnvelope?.id === envelope.id;
                      return (
                        <button key={envelope.id} onClick={() => setSelectedTransferEnvelope(envelope)}
                          className={`relative flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left ${isSelected ? "bg-[#F4F4F5]" : "hover:bg-[#FAFAFA]"}`}>
                          {isSelected && <span className="absolute inset-y-1 left-0 w-[2px] rounded bg-slate-900" />}
                          <span className="min-w-0">
                            <span className="block truncate text-[13px] font-medium text-slate-900">{envelope.personName || "Sin persona"}</span>
                            <span className="block text-xs text-slate-500"><span className="font-mono">{envelope.displayNumber}</span> · {envelope.expenseCount} gastos</span>
                          </span>
                          <span className={`inline-flex items-center gap-1.5 text-xs ${envelope.status === "settled" ? "text-emerald-800" : envelope.status === "pending_approval" ? "text-[#2F52E0]" : "text-amber-800"}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${envelope.status === "settled" ? "bg-emerald-500" : envelope.status === "pending_approval" ? "bg-[#2F52E0]" : "bg-amber-500"}`} />{envelope.status === "settled" ? "Liquidado" : envelope.status === "pending_approval" ? "En aprobación" : envelope.approvedAt ? "Aprobado" : "Abierto"}
                          </span>
                        </button>
                      );
                    })}
                    {filteredTransferEnvelopes.length === 0 && (
                      <p className="text-center py-8 text-slate-400 text-[13px]">{searchTerm ? "Sin resultados" : "No hay sobres"}</p>
                    )}
                  </div>
                  </>
                )}
              </div>
            </div>

            {/* ── Right Panel ─────────────────────────────────────────────────────── */}
            <div className="flex-1 min-w-0">

              {mainTab === "tarjetas" ? (
                !selectedBox ? (
                  <EmptyState title={boxes.length === 0 ? "Aún no hay tarjetas" : "Elige una tarjeta"} />
                ) : !selectedEnvelope ? (
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
                          {selectedBox.name}
                          <span className="rounded border border-slate-200 bg-[#F7F7F8] px-1.5 font-mono text-[11px] font-normal text-slate-600">{selectedBox.code}</span>
                        </h2>
                        {selectedBox.department && <p className="text-xs text-slate-500">{selectedBox.department}</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <Menu trigger={(t) => <IconButton label="Más acciones de la tarjeta" onClick={t}><MoreHorizontal size={15} /></IconButton>}>
                          {(close) => (
                            <>
                              <MenuItem onClick={() => { close(); setEditBoxForm({ name: selectedBox.name, code: selectedBox.code }); setShowEditBoxModal(true); }}>Editar tarjeta</MenuItem>
                              {canDeleteBox(selectedBox) && (<><MenuSeparator /><MenuItem danger onClick={() => { close(); setShowDeleteBoxModal(true); }}>Eliminar tarjeta</MenuItem></>)}
                            </>
                          )}
                        </Menu>
                        <Button variant="primary" onClick={() => setShowCreateEnvelopeModal(true)}><Plus size={14} /> Nuevo sobre</Button>
                      </div>
                    </div>
                    {cardEnvelopes.length === 0 ? (
                      <EmptyState title="Esta tarjeta aún no tiene sobres" />
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="tbl w-full min-w-[720px] border-collapse text-[13px]">
                          <thead>
                            <tr className="border-b border-slate-200 bg-[#FAFAFA] text-[11px] text-slate-500">
                              <th scope="col" className="px-4 py-2 text-left font-medium">Sobre</th>
                              <th scope="col" className="px-3 py-2 text-left font-medium">Estado</th>
                              <th scope="col" className="px-3 py-2 text-right font-medium">Gastos</th>
                              <th scope="col" className="px-3 py-2 text-left font-medium">Por revisar</th>
                              <th scope="col" className="px-3 py-2 text-right font-medium">Total</th>
                              <th scope="col" className="px-3 py-2 text-right font-medium">Abierto</th>
                              <th scope="col" className="w-12 py-2 pr-3" />
                            </tr>
                          </thead>
                          <tbody>
                            {cardEnvelopes.map((envelope) => {
                              const envExpenses = expenses.filter((e) => e.envelopeId === envelope.id);
                              const pendingCount = envExpenses.filter((e) => e.status === "pending").length;
                              const conflictCount = envExpenses.filter((e) => !!e.conflictType).length;
                              const st = cardEnvState(envelope);
                              return (
                                <tr key={envelope.id} onClick={() => setSelectedEnvelope(envelope)} className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-[#FAFAFA]">
                                  <td className="px-4 py-1.5 font-mono text-xs font-medium">{envelope.displayNumber}</td>
                                  <td className="px-3 py-1.5 text-xs"><span className={`inline-flex items-center gap-1.5 ${st.t}`}><span className={`h-1.5 w-1.5 rounded-full ${st.d}`} />{st.l}</span></td>
                                  <td className="px-3 py-1.5 text-right tabular-nums">{envelope.expenseCount}</td>
                                  <td className="px-3 py-1.5 text-xs">
                                    {pendingCount > 0 ? <span className="text-amber-800">{pendingCount} pendientes</span> : <span className="text-slate-400">—</span>}
                                    {conflictCount > 0 && <span className="text-red-700"> · {conflictCount} con incidencia</span>}
                                  </td>
                                  <td className="px-3 py-1.5 text-right tabular-nums text-xs font-medium">{fmt(envelope.totalAmount)}</td>
                                  <td className="px-3 py-1.5 text-right tabular-nums text-slate-500">{fmtDate(envelope.createdAt)}</td>
                                  <td className="py-1.5 pr-3 text-right" onClick={(e) => e.stopPropagation()}>
                                    {canDeleteEnvelope(envelope) && envelope.status !== "closed" && (
                                      <Menu trigger={(t) => <IconButton label="Acciones del sobre" onClick={t} className="-my-1"><MoreHorizontal size={15} /></IconButton>}>
                                        {(close) => <MenuItem danger onClick={() => { close(); setShowDeleteEnvelopeModal(envelope); }}>Eliminar sobre</MenuItem>}
                                      </Menu>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Envelope detail */
                  (() => {
                    const q = envSearch.trim();
                    const visible = envelopeExpenses.filter((e) => {
                      if (envStatus === "pending" && e.status !== "pending") return false;
                      if (envStatus === "reviewed" && e.status === "pending") return false;
                      if (envStatus === "conflict" && !e.conflictType) return false;
                      if (envStatus === "nodoc" && e.documentUrl) return false;
                      if (!q) return true;
                      const byNumber = matchCode(q, e.displayNumber);
                      const bySupplier = matchWords(q, e.supplier) || matchCode(q, e.supplierTaxId);
                      const byConcept = matchWords(q, e.description);
                      const byAccount = matchCode(q, e.subAccountCode) || matchWords(q, e.subAccountDescription);
                      const byAmount = matchAmount(q, e.totalAmount, e.baseAmount) === true;
                      return envField === "number" ? byNumber : envField === "supplier" ? bySupplier : envField === "account" ? byAccount : envField === "amount" ? byAmount : byNumber || bySupplier || byConcept || byAccount || byAmount;
                    });
                    const tot = visible.reduce((s, e) => ({ base: s.base + e.baseAmount, vat: s.vat + e.vatAmount, total: s.total + e.totalAmount }), { base: 0, vat: 0, total: 0 });
                    const open = selectedEnvelope.status === "open";
                    const pendingN = envelopeExpenses.filter((e) => e.status === "pending").length;
                    const est = cardEnvState(selectedEnvelope);
                    return (
                      <div className="flex flex-col gap-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex flex-col gap-1">
                            <button onClick={() => setSelectedEnvelope(null)} className="inline-flex w-fit items-center gap-1 text-xs text-slate-500 hover:text-slate-900"><ArrowLeft size={12} /> {selectedBox.name}</button>
                            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
                              <span className="font-mono">{selectedEnvelope.displayNumber}</span>
                              <span className={`inline-flex items-center gap-1.5 text-xs font-normal ${est.t}`}><span className={`h-1.5 w-1.5 rounded-full ${est.d}`} />{est.l}</span>
                            </h2>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Menu trigger={(t) => <IconButton label="Más acciones del sobre" onClick={t}><MoreHorizontal size={15} /></IconButton>}>
                              {(close) => (
                                <>
                                  <MenuItem onClick={() => { close(); router.push(`/project/${projectId}/accounting/document-center?doc=card-env:${selectedEnvelope.id}`); }}>Ver en documentación</MenuItem>
                                  {open && <MenuItem onClick={() => { close(); setShowImportModal(true); }}>Importar Excel de la tarjeta</MenuItem>}
                                  {open && <MenuItem onClick={() => { close(); setShowReconcile(true); }}>Conciliar extracto</MenuItem>}
                                  {open && envelopeExpenses.length > 0 && <MenuItem onClick={() => { close(); setReceiptFiles([]); setShowReceiptImportModal(true); }}>Importar recibos</MenuItem>}
                                </>
                              )}
                            </Menu>
                            {open && <Button variant="secondary" onClick={() => { setCardExpensesList([createEmptyCardExpense()]); setShowManualExpenseModal(true); }}><Plus size={14} /> Gasto</Button>}
                            {(open || selectedEnvelope.status === "reviewing") && (
                              <Button variant="primary" onClick={() => handleCloseEnvelope(selectedEnvelope)} disabled={pendingN > 0 || saving} title={pendingN > 0 ? `Quedan ${pendingN} gastos por revisar` : undefined}>
                                <Lock size={14} /> Cerrar sobre
                              </Button>
                            )}
                          </div>
                        </div>

                        {selectedEnvelope.status === "pending_approval" && <PendingApprovalNotice doc={selectedEnvelope as any} />}
                        {selectedEnvelope.status === "open" && selectedEnvelope.rejectionReason && (
                          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">Rechazado{selectedEnvelope.rejectedByName ? ` por ${selectedEnvelope.rejectedByName}` : ""}: {selectedEnvelope.rejectionReason}</p>
                        )}
                        {envelopeExpenses.length === 0 ? (
                          <EmptyState
                            title="Sin gastos en este sobre"
                            action={open ? (
                              <div className="flex gap-2">
                                <Button variant="secondary" size="sm" onClick={() => setShowImportModal(true)}>Importar Excel</Button>
                                <Button variant="primary" size="sm" onClick={() => { setCardExpensesList([createEmptyCardExpense()]); setShowManualExpenseModal(true); }}>Añadir gasto</Button>
                              </div>
                            ) : undefined}
                          />
                        ) : (
                          <>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <SearchBar fields={ENV_FIELDS} field={envField} onField={setEnvField} value={envSearch} onChange={setEnvSearch} count={visible.length} />
                              <Segmented
                                value={envStatus}
                                onChange={setEnvStatus}
                                options={[
                                  { value: "all", label: "Todos" },
                                  { value: "pending", label: `Por revisar · ${pendingN}` },
                                  { value: "reviewed", label: "Revisados" },
                                  { value: "conflict", label: "Incidencias" },
                                  { value: "nodoc", label: "Sin documento" },
                                ]}
                              />
                            </div>
                            <div className="overflow-x-auto rounded-lg border border-slate-200">
                              <table className="tbl w-full min-w-[900px] border-collapse text-[13px]">
                                <thead>
                                  <tr className="border-b border-slate-200 bg-[#FAFAFA] text-[11px] text-slate-500">
                                    <th scope="col" className="px-4 py-2 text-left font-medium">Nº</th>
                                    <th scope="col" className="px-3 py-2 text-left font-medium">Proveedor</th>
                                    <th scope="col" className="px-3 py-2 text-left font-medium">Cuenta</th>
                                    <th scope="col" className="px-3 py-2 text-right font-medium">Base</th>
                                    <th scope="col" className="px-3 py-2 text-right font-medium">IVA</th>
                                    <th scope="col" className="px-3 py-2 text-right font-medium">Total</th>
                                    <th scope="col" className="px-3 py-2 text-left font-medium">Estado</th>
                                    <th scope="col" className="w-20 py-2 pr-3" />
                                  </tr>
                                </thead>
                                <tbody>
                                  {visible.map((expense) => {
                                    const hasConflict = !!expense.conflictType;
                                    const isDrawerOpen = drawerExpense?.id === expense.id;
                                    const missing = expense.subAccountCode && !subAccounts.some((sa) => sa.code === expense.subAccountCode);
                                    const st = expense.status === "pending" ? { l: "Pendiente", d: "bg-amber-500", t: "text-amber-800" } : expense.status === "reviewed" ? { l: "Revisado", d: "bg-slate-400", t: "text-slate-600" } : { l: "Contabilizado", d: "bg-emerald-500", t: "text-emerald-800" };
                                    return (
                                      <tr key={expense.id} onClick={() => openDrawer(expense)} className={`cursor-pointer border-b border-slate-100 last:border-0 hover:bg-[#FAFAFA] ${isDrawerOpen ? "bg-[#F4F4F5]" : ""}`}>
                                        <td className="whitespace-nowrap px-4 py-1.5">
                                          <span className="font-mono text-xs font-medium">{expense.displayNumber}</span>
                                          <span className="ml-1.5 text-[10px] text-slate-500">{expense.type === "ticket" ? "ticket" : "factura"}</span>
                                          {hasConflict && <span className="block text-[11px] text-red-700">{CONFLICT_CONFIG[expense.conflictType!].label}</span>}
                                        </td>
                                        <td className="max-w-[240px] px-3 py-1.5">
                                          <span className="block truncate font-medium text-slate-900">{expense.supplier}</span>
                                          <span className="block font-mono text-[11px] text-slate-500">{expense.supplierTaxId}</span>
                                        </td>
                                        <td className="whitespace-nowrap px-3 py-1.5 font-mono text-xs">
                                          <span className={missing ? "text-red-700" : "text-slate-600"} title={missing ? "La cuenta no existe en el presupuesto" : undefined}>{expense.subAccountCode || "—"}</span>
                                        </td>
                                        <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums text-xs text-slate-600">{fmt(expense.baseAmount)}</td>
                                        <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums text-xs text-slate-600">{fmt(expense.vatAmount)}</td>
                                        <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums text-xs font-medium">
                                          {fmt(expense.totalAmount)}
                                          {hasConflict && expense.pleoAmount && Math.abs(expense.pleoAmount - expense.totalAmount) > 0.02 && <span className="block text-[11px] font-normal text-red-700">tarjeta {fmt(expense.pleoAmount)}</span>}
                                        </td>
                                        <td className="whitespace-nowrap px-3 py-1.5 text-xs">
                                          <span className={`inline-flex items-center gap-1.5 ${st.t}`}><span className={`h-1.5 w-1.5 rounded-full ${st.d}`} />{st.l}</span>
                                          {!expense.documentUrl && <span className="ml-1.5 text-red-700">· sin doc.</span>}
                                        </td>
                                        <td className="py-1.5 pr-3" onClick={(e) => e.stopPropagation()}>
                                          <div className="flex items-center justify-end gap-0.5">
                                            {expense.status === "pending" && open && (
                                              <IconButton label="Marcar revisado" onClick={() => handleReviewExpense(expense)} className="-my-1"><Check size={14} /></IconButton>
                                            )}
                                            <Menu trigger={(t) => <IconButton label="Acciones del gasto" onClick={t} className="-my-1"><MoreHorizontal size={15} /></IconButton>}>
                                              {(close) => (
                                                <>
                                                  <MenuItem onClick={() => { close(); openDrawer(expense); }}>Abrir</MenuItem>
                                                  {expense.documentUrl && <MenuItem onClick={() => { close(); openDrawer(expense, true); }}>Ver documento</MenuItem>}
                                                  {expense.pleoUrl && <MenuItem onClick={() => { close(); window.open(expense.pleoUrl, "_blank", "noopener"); }}>Ver en la tarjeta (Pleo)</MenuItem>}
                                                </>
                                              )}
                                            </Menu>
                                          </div>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                                <tfoot>
                                  <tr className="border-t border-slate-200 bg-[#F4F4F5] text-xs">
                                    <td className="px-4 py-2 font-semibold" colSpan={3}>Total{visible.length !== envelopeExpenses.length ? " filtrado" : ""}</td>
                                    <td className="px-3 py-2 text-right tabular-nums font-semibold">{fmt(tot.base)}</td>
                                    <td className="px-3 py-2 text-right tabular-nums font-semibold">{fmt(tot.vat)}</td>
                                    <td className="px-3 py-2 text-right tabular-nums font-semibold">{fmt(tot.total)}</td>
                                    <td colSpan={2} />
                                  </tr>
                                </tfoot>
                              </table>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })()
                )
              ) : (
                /* ── TRANSFERENCIAS ── */
                !selectedTransferEnvelope ? (
                  <EmptyState title={transferEnvelopes.length === 0 ? "Aún no hay sobres de transferencias" : "Elige un sobre"} />
                ) : (() => {
                  const env = selectedTransferEnvelope;
                  const draft = env.status === "draft";
                  const preview = getSettlementPreview(env);
                  const totalAdvance = getTotalAdvance(env);
                  const q = trfSearch.trim();
                  const visible = currentTransferExpenses.filter((exp) => {
                    if (!q) return true;
                    const items = exp.items?.length ? exp.items : [{ subAccountCode: exp.subAccountCode || "", subAccountDescription: exp.subAccountDescription || "", description: exp.description || "" } as any];
                    const bySupplier = matchWords(q, exp.supplier) || matchCode(q, exp.supplierTaxId);
                    const byAccount = items.some((i: any) => matchCode(q, i.subAccountCode) || matchWords(q, i.subAccountDescription));
                    const byAmount = matchAmount(q, exp.totalAmount, exp.baseAmount) === true;
                    if (trfField === "supplier") return bySupplier;
                    if (trfField === "account") return byAccount;
                    if (trfField === "amount") return byAmount;
                    return bySupplier || byAccount || byAmount || matchWords(q, exp.description, ...items.map((i: any) => i.description));
                  });
                  const bank = env.personIban ? detectBank(env.personIban) : null;
                  return (
                    <div className="flex flex-col gap-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex flex-col gap-1">
                          <button onClick={() => setSelectedTransferEnvelope(null)} className="inline-flex w-fit items-center gap-1 text-xs text-slate-500 hover:text-slate-900"><ArrowLeft size={12} /> Sobres</button>
                          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
                            <span className="font-mono">{env.displayNumber}</span>
                            <span>{env.personName}</span>
                            {(() => {
                              const ts = env.status === "pending_approval" ? { l: "En aprobación", d: "bg-[#2F52E0]", t: "text-[#2F52E0]" }
                                : draft ? (env.approvedAt ? { l: "Aprobado", d: "bg-emerald-500", t: "text-emerald-800" } : { l: "Abierto", d: "bg-amber-500", t: "text-amber-800" })
                                : { l: "Liquidado", d: "bg-emerald-500", t: "text-emerald-800" };
                              return <span className={`inline-flex items-center gap-1.5 text-xs font-normal ${ts.t}`}><span className={`h-1.5 w-1.5 rounded-full ${ts.d}`} />{ts.l}</span>;
                            })()}
                          </h2>
                          <p className="text-xs text-slate-500">
                            {[env.personDepartment, env.paymentDate && `pago ${env.paymentDate.split("-").reverse().join("/")}`].filter(Boolean).join(" · ")}
                            {env.personIban && <> · <span className="font-mono">{env.personIban}</span>{bank && ` (${bank})`}</>}
                          </p>
                        </div>
                        {draft && (
                          <div className="flex flex-wrap items-center gap-2">
                            <Menu trigger={(t) => <IconButton label="Más acciones del sobre" onClick={t}><MoreHorizontal size={15} /></IconButton>}>
                              {(close) => (
                                <>
                                  <MenuItem onClick={() => { close(); setAdvanceForm({ amount: "", method: "bank", date: new Date().toISOString().slice(0, 10), iban: "", proofFile: null }); setShowAddAdvanceModal(true); }}>Añadir anticipo</MenuItem>
                                  <MenuItem onClick={() => { close(); setBoxFormRequesterName(env.personName); setBoxFormMessage(""); setBoxFormTargetEnvelopeId(env.id); setGeneratedBoxResult(null); setShowSendBoxFormModal(true); }}>Pedir gastos por enlace</MenuItem>
                                  {canDeleteTransferEnvelope(env) && (<><MenuSeparator /><MenuItem danger onClick={() => { close(); setShowDeleteTransferEnvelopeModal(env); }}>Eliminar sobre</MenuItem></>)}
                                </>
                              )}
                            </Menu>
                            <Button variant="secondary" onClick={() => { setExpensesList([createEmptyExpense()]); setShowAddExpenseModal(true); }}><Plus size={14} /> Gasto</Button>
                            <Button variant="primary" disabled={(env.advances.length === 0 && env.expenseCount === 0) || saving} onClick={async () => {
                              // Si hay niveles de aprobación de sobres, primero se aprueba (lib/boxApproval).
                              try {
                                setSaving(true);
                                if (await sendEnvelopeToApproval(projectId, "transfer", env as any, env.personDepartment, { uid: userId || "", name: userName })) {
                                  showToast("success", `${env.displayNumber} enviado a aprobación`);
                                  setSelectedTransferEnvelope({ ...env, status: "pending_approval", approvedAt: undefined, rejectionReason: undefined });
                                  loadData();
                                  return;
                                }
                              } catch (e) { showToast("error", errorText(e, "No se ha podido enviar a aprobación")); return; } finally { setSaving(false); }
                              setSettleForm({ reference: "", proofFile: null }); setShowSettleModal(true);
                            }}><Scale size={14} /> Liquidar</Button>
                          </div>
                        )}
                      </div>

                      {env.status === "pending_approval" && <PendingApprovalNotice doc={env as any} />}
                      {draft && env.rejectionReason && (
                        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">Rechazado{env.rejectedByName ? ` por ${env.rejectedByName}` : ""}: {env.rejectionReason}</p>
                      )}
                      {/* Posición del sobre */}
                      <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-slate-200">
                        <div className="flex flex-col gap-0.5 border-r border-slate-100 px-4 py-3">
                          <span className="text-[11px] uppercase tracking-wide text-slate-500">Anticipado</span>
                          <span className="tabular-nums text-lg font-semibold">{fmt(totalAdvance)} €</span>
                          {env.advances.length > 0 && (
                            <span className="flex flex-wrap gap-x-2 text-xs text-slate-500">
                              {env.advances.map((a) => (
                                <span key={a.id}>{fmt(a.amount)} · {a.method === "cash" ? "efectivo" : "transf."} {a.date.slice(5).split("-").reverse().join("/")}{a.proofUrl && <> · <a href={a.proofUrl} target="_blank" rel="noopener noreferrer" className="underline">ver</a></>}</span>
                              ))}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-col gap-0.5 border-r border-slate-100 px-4 py-3">
                          <span className="text-[11px] uppercase tracking-wide text-slate-500">Gastado</span>
                          <span className="tabular-nums text-lg font-semibold">{fmt(env.totalAmount)} €</span>
                          <span className="text-xs text-slate-500">{env.expenseCount} gastos</span>
                        </div>
                        <div className="flex flex-col gap-0.5 px-4 py-3">
                          <span className="text-[11px] uppercase tracking-wide text-slate-500">{draft ? "Liquidación prevista" : "Liquidación"}</span>
                          {draft ? (
                            <>
                              <span className="tabular-nums text-lg font-semibold">{preview.direction === "none" ? "0,00" : fmt(preview.diff)} €</span>
                              <span className="text-xs text-slate-500">{preview.label}</span>
                            </>
                          ) : (
                            <>
                              <span className="tabular-nums text-lg font-semibold">{fmt(env.settlementAmount || 0)} €</span>
                              <span className="text-xs text-slate-500">
                                {env.settlementDirection === "none" ? "Sin movimiento" : env.settlementDirection === "production_to_person" ? `Productora → ${env.personName}` : `${env.personName} → productora`}
                                {" · "}{env.settledByName} {fmtDate(env.settledAt)}
                                {env.settlementProofUrl && <> · <a href={env.settlementProofUrl} target="_blank" rel="noopener noreferrer" className="underline">extracto</a></>}
                                {env.settlementReference && ` · ref. ${env.settlementReference}`}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Firmas en la app del cajero (opcionales) */}
                      {(() => {
                        const cashAdv = env.advances.filter((a) => a.method === "cash").reduce((t, a) => t + (a.amount || 0), 0);
                        const anyEnv = env as any;
                        const rows: { moment: SignMoment; direction: SignDirection; label: string; amount: number; detail: string }[] = [];
                        if (cashAdv > 0) rows.push({ moment: "transfer_advance", direction: "receives", label: "Recibe el anticipo en efectivo", amount: cashAdv, detail: `${env.advances.filter((a) => a.method === "cash").length} anticipo(s) en efectivo` });
                        if (env.expenseCount > 0) rows.push({ moment: "transfer_tickets", direction: "delivers", label: "Entrega los tickets", amount: env.totalAmount, detail: `${env.expenseCount} ${env.expenseCount === 1 ? "ticket" : "tickets"}` });
                        if (!draft && env.settlementDirection && env.settlementDirection !== "none" && (env.settlementAmount || 0) > 0)
                          rows.push({ moment: "transfer_settlement", direction: env.settlementDirection === "production_to_person" ? "receives" : "delivers", label: env.settlementDirection === "production_to_person" ? "Recibe la liquidación" : "Devuelve la diferencia", amount: env.settlementAmount || 0, detail: env.settlementReference ? `Ref. ${env.settlementReference}` : "Liquidación del sobre" });
                        if (!rows.length) return null;
                        return (
                          <div className="overflow-hidden rounded-lg border border-slate-200">
                            {rows.map((r) => (
                              <div key={r.moment} className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-2 text-[13px] last:border-0">
                                <span className="text-slate-700">{env.personName} · {r.label} <span className="tabular-nums text-slate-900">{fmt(r.amount)} €</span></span>
                                <SignInApp projectId={projectId} user={{ uid: userId || "", name: userName }}
                                  target={{ kind: "transfer", moment: r.moment, direction: r.direction, personName: env.personName, personDepartment: env.personDepartment, amount: r.amount, detail: r.detail, reference: env.displayNumber, sourceId: env.id }}
                                  state={{ request: anyEnv.signatureRequests?.[r.moment], signature: anyEnv.signatures?.[r.moment] }} />
                              </div>
                            ))}
                          </div>
                        );
                      })()}

                      {env.notes && <p className="text-xs text-slate-600">Notas: {env.notes}</p>}

                      {currentTransferExpenses.length === 0 ? (
                        <EmptyState title="Sin gastos en este sobre" action={draft ? <Button variant="primary" size="sm" onClick={() => { setExpensesList([createEmptyExpense()]); setShowAddExpenseModal(true); }}>Añadir gasto</Button> : undefined} />
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center gap-3">
                            <SearchBar
                              fields={[
                                { value: "all", label: "Buscar en todo", placeholder: "Proveedor, concepto o cuenta" },
                                { value: "supplier", label: "Proveedor", placeholder: "Nombre o NIF" },
                                { value: "account", label: "Cuenta", placeholder: "Ej. 03.02", mono: true },
                                { value: "amount", label: "Importe", placeholder: "50 · >100 · 20-80", mono: true },
                              ]}
                              field={trfField}
                              onField={setTrfField}
                              value={trfSearch}
                              onChange={setTrfSearch}
                              count={visible.length}
                            />
                          </div>
                          <div className="overflow-x-auto rounded-lg border border-slate-200">
                            <table className="tbl w-full min-w-[760px] border-collapse text-[13px]">
                              <thead>
                                <tr className="border-b border-slate-200 bg-[#FAFAFA] text-[11px] text-slate-500">
                                  <th scope="col" className="px-4 py-2 text-left font-medium">Fecha</th>
                                  <th scope="col" className="px-3 py-2 text-left font-medium">Proveedor</th>
                                  <th scope="col" className="px-3 py-2 text-left font-medium">Cuentas</th>
                                  <th scope="col" className="px-3 py-2 text-right font-medium">Base</th>
                                  <th scope="col" className="px-3 py-2 text-right font-medium">IVA</th>
                                  <th scope="col" className="px-3 py-2 text-right font-medium">Total</th>
                                  <th scope="col" className="w-20 py-2 pr-3" />
                                </tr>
                              </thead>
                              <tbody>
                                {visible.map((exp) => {
                                  const items = exp.items?.length ? exp.items : [{ subAccountCode: exp.subAccountCode || "", baseAmount: exp.baseAmount } as any];
                                  return (
                                    <tr key={exp.id} className="border-b border-slate-100 last:border-0 hover:bg-[#FAFAFA]">
                                      <td className="whitespace-nowrap px-4 py-1.5 tabular-nums text-slate-600">{exp.date ? exp.date.split("-").reverse().slice(0, 2).join("/") : "—"}</td>
                                      <td className="max-w-[260px] px-3 py-1.5">
                                        <span className="block truncate font-medium text-slate-900">{exp.supplier}</span>
                                        <span className="block text-[11px] text-slate-500">{exp.type === "invoice" ? "Factura" : "Ticket"}{exp.supplierTaxId && <> · <span className="font-mono">{exp.supplierTaxId}</span></>}</span>
                                      </td>
                                      <td className="px-3 py-1.5 font-mono text-xs text-slate-600">{items.map((i: any) => i.subAccountCode).filter(Boolean).join(", ") || "—"}</td>
                                      <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums text-xs text-slate-600">{fmt(exp.baseAmount)}</td>
                                      <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums text-xs text-slate-600">{fmt(exp.vatAmount)}</td>
                                      <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums text-xs font-medium">{fmt(exp.totalAmount)}</td>
                                      <td className="py-1.5 pr-3">
                                        <div className="flex items-center justify-end gap-0.5">
                                          {exp.attachmentUrl ? (
                                            <IconButton label="Ver documento" onClick={() => window.open(exp.attachmentUrl, "_blank", "noopener")} className="-my-1"><Eye size={14} /></IconButton>
                                          ) : <span className="mr-1 whitespace-nowrap text-[11px] text-red-700">sin doc.</span>}
                                          {draft && <IconButton label="Eliminar gasto" onClick={() => handleDeleteExpense(exp)} className="-my-1"><Trash2 size={13} /></IconButton>}
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                              <tfoot>
                                <tr className="border-t border-slate-200 bg-[#F4F4F5] text-xs">
                                  <td className="px-4 py-2 font-semibold" colSpan={3}>Total</td>
                                  <td className="px-3 py-2 text-right tabular-nums font-semibold">{fmt(env.totalBase)}</td>
                                  <td className="px-3 py-2 text-right tabular-nums font-semibold">{fmt(env.totalVat)}</td>
                                  <td className="px-3 py-2 text-right tabular-nums font-semibold">{fmt(env.totalAmount)}</td>
                                  <td />
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })()
              )}

            </div>
          </div>
        </div>

        )}
    </>
  );
}
