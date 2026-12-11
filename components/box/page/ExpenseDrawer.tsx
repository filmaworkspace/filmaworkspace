"use client";
// Panel lateral de un gasto de tarjeta.
import { AnchoredPanel } from "@/components/ds";
import { ExternalLink, Check, ChevronDown, ChevronLeft, ChevronRight, Eye, FileText, FileX, Info, Maximize2, Plus, Receipt, Save, Scissors, SplitSquareHorizontal, Trash2, X } from "lucide-react";
import { type ConflictType, CONFLICT_CONFIG } from "./types";
import { useBox } from "./context";

export function ExpenseDrawer() {
  const {
    subAccounts,
    drawerExpense,
    drawerShowPreview,
    setDrawerShowPreview,
    drawerForm,
    setDrawerForm,
    drawerSaving,
    drawerItems,
    setDrawerItems,
    drawerLinkedCharges,
    setDrawerLinkedCharges,
    drawerAccountSearch,
    setDrawerAccountSearch,
    drawerAccountSelectorItemIdx,
    setDrawerAccountSelectorItemIdx,
    goTo,
    fmt,
    fmtDate,
    openDrawer,
    closeDrawer,
    handleSaveDrawer,
    handleResolveConflict,
    handleAnnotateConflict,
    envelopeExpenses,
    getDocumentType,
  } = useBox();
  return (
    <>
        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {/* EXPENSE DRAWER                                                          */}
        {/* ═══════════════════════════════════════════════════════════════════════ */}

        {drawerExpense && (
          <div className="fixed top-[53px] inset-x-0 bottom-0 z-30 bg-black/10 backdrop-blur-[1px]" onClick={closeDrawer} />
        )}

        {/* Drawer — expands to double panel when preview is open */}
        <div className={`fixed top-[53px] right-0 bg-white shadow-xl z-40 flex flex-col transition-all duration-300 ease-out ${drawerExpense ? "translate-x-0" : "translate-x-full"} ${drawerShowPreview ? "w-[900px]" : "w-[480px]"}`} style={{ height: "calc(100vh - 53px)" }}>
          {drawerExpense && (() => {
            const hasConflict = !!drawerExpense.conflictType;
            const conflictCfg = hasConflict ? CONFLICT_CONFIG[drawerExpense.conflictType!] : null;
            const isResolvable = hasConflict && conflictCfg!.resolvable;
            const isAnnotatable = hasConflict && !conflictCfg!.resolvable;
            const amountDiff = drawerExpense.pleoAmount && drawerExpense.pleoAmount > 0
              ? Math.round((drawerExpense.pleoAmount - drawerExpense.totalAmount) * 100) / 100
              : null;
            const docType = getDocumentType(drawerExpense.documentUrl || "");

            // Navigation within envelope
            const navList = envelopeExpenses; // sorted same as table
            const navIdx = navList.findIndex(e => e.id === drawerExpense.id);
            const hasPrev = navIdx > 0;
            const hasNext = navIdx < navList.length - 1;
            const goTo = (idx: number) => openDrawer(navList[idx], drawerShowPreview);

            return (
              <div className="flex flex-1 overflow-hidden">
                {/* ── Left side: form ── */}
                <div className="w-[480px] flex-shrink-0 flex flex-col">
                  {/* Header */}
                  <div className="flex items-center justify-between px-5 py-4 flex-shrink-0">
                    <div className="flex items-center gap-3">
                      {/* Prev/Next arrows */}
                      <div className="flex items-center gap-0.5">
                        <button
                          onClick={() => hasPrev && goTo(navIdx - 1)}
                          disabled={!hasPrev}
                          className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                          title="Gasto anterior">
                          <ChevronLeft size={15} />
                        </button>
                        <span className="text-xs text-slate-400 tabular-nums">{navIdx + 1}/{navList.length}</span>
                        <button
                          onClick={() => hasNext && goTo(navIdx + 1)}
                          disabled={!hasNext}
                          className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                          title="Gasto siguiente">
                          <ChevronRight size={15} />
                        </button>
                      </div>
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${drawerExpense.type === "ticket" ? "bg-amber-50" : "bg-[#F7F7F8]"}`}>
                        {drawerExpense.type === "ticket"
                          ? <Receipt size={16} className="text-amber-500" />
                          : <FileText size={16} className="text-slate-500" />}
                      </div>
                      <div>
                        <p className="text-[13px] font-semibold text-slate-900">{drawerExpense.displayNumber}</p>
                        <p className="text-xs text-slate-500">{drawerExpense.supplier}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {drawerExpense.documentUrl && (
                        <button
                          onClick={() => setDrawerShowPreview(!drawerShowPreview)}
                          title={drawerShowPreview ? "Ocultar documento" : "Ver documento"}
                          className={`p-1.5 rounded-lg transition-colors ${drawerShowPreview ? "text-slate-700 bg-[#F7F7F8]" : "text-slate-400 hover:bg-slate-100"}`}>
                          <Eye size={16} />
                        </button>
                      )}
                      <button aria-label="Cerrar" onClick={closeDrawer} className="p-1.5 text-slate-400 hover:bg-slate-100 rounded-lg"><X size={18} /></button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto">
                    {/* Conflict banner */}
                    {hasConflict && (
                      <div className="mx-5 mt-4 p-3 bg-amber-50 border border-amber-100 rounded-md">
                        <div className="flex items-start gap-2">
                          <Info size={15} className="text-amber-500 flex-shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <p className="text-[13px] font-medium text-amber-800">{conflictCfg!.label}</p>
                            <p className="text-xs text-amber-600 mt-0.5">{conflictCfg!.description}</p>
                            {!conflictCfg!.resolvable && (
                              <p className="text-xs text-amber-500 mt-1 italic">Esta incidencia se anota para cuadre posterior — no se cierra.</p>
                            )}
                            {drawerExpense.conflictNote && (
                              <p className="text-xs text-amber-700 mt-1 italic">&quot;{drawerExpense.conflictNote}&quot;</p>
                            )}
                            {drawerExpense.conflictAnnotatedAt && (
                              <p className="text-xs text-amber-500 mt-1">
                                Anotado por {drawerExpense.conflictAnnotatedByName} · {fmtDate(drawerExpense.conflictAnnotatedAt)}
                              </p>
                            )}
                          </div>
                          {isResolvable && (
                            <button onClick={handleResolveConflict} disabled={drawerSaving}
                              className="flex-shrink-0 flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200 disabled:opacity-50">
                              <Check size={12} /> Resolver
                            </button>
                          )}
                          {isAnnotatable && (
                            <button onClick={handleAnnotateConflict} disabled={drawerSaving}
                              className="flex-shrink-0 flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-amber-700 bg-amber-100 hover:bg-amber-200 rounded-lg border border-amber-300 disabled:opacity-50">
                              <Save size={12} /> Anotar
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Pleo amount + linked charges */}
                    {drawerExpense.pleoAmount && drawerExpense.pleoAmount > 0 && (
                      <div className={`mx-5 ${hasConflict ? "mt-3" : "mt-4"}`}>
                        <div className={`flex items-center justify-between p-2.5 rounded-lg text-xs ${amountDiff && Math.abs(amountDiff) > 0.02 ? "bg-amber-50 border border-amber-100" : "bg-slate-50"}`}>
                          <span className="text-slate-500">Cargo real en Pleo</span>
                          <span className={`tabular-nums font-semibold ${amountDiff && Math.abs(amountDiff) > 0.02 ? "text-amber-700" : "text-slate-700"}`}>
                            {fmt(drawerExpense.pleoAmount)} €
                            {amountDiff && Math.abs(amountDiff) > 0.02 && (
                              <span className="ml-2 text-amber-500">({amountDiff > 0 ? "+" : ""}{fmt(amountDiff)} vs factura)</span>
                            )}
                          </span>
                        </div>
                        {/* Linked charges: shown when invoice covers multiple card charges */}
                        {drawerExpense.conflictType === "invoice_covers_multiple" && drawerExpense.linkedCharges && drawerExpense.linkedCharges.length > 0 && (
                          <div className="mt-1.5 border border-slate-200 rounded-lg overflow-hidden">
                            <div className="bg-[#F7F7F8] px-3 py-1.5 flex items-center justify-between">
                              <span className="text-xs font-medium text-slate-900">Cargos de tarjeta vinculados</span>
                              <span className="text-xs text-slate-500">{drawerExpense.linkedCharges.length} cargo{drawerExpense.linkedCharges.length !== 1 ? "s" : ""}</span>
                            </div>
                            <div className="divide-y divide-slate-200 bg-white">
                              {drawerExpense.linkedCharges.map((charge, ci) => (
                                <div key={ci} className="flex items-center justify-between px-3 py-2">
                                  <span className="text-xs text-slate-500">{charge.date || "—"}</span>
                                  <span className="text-xs tabular-nums font-medium text-slate-800">{fmt(charge.amount)} €</span>
                                </div>
                              ))}
                            </div>
                            <div className="bg-[#F7F7F8] px-3 py-1.5 flex items-center justify-between border-t border-slate-200">
                              <span className="text-xs font-medium text-slate-700">Total cargos</span>
                              <span className="text-xs tabular-nums font-semibold text-slate-900">
                                {fmt(drawerExpense.linkedCharges.reduce((s, c) => s + (c.amount || 0), 0))} €
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Form fields */}
                    <div className="px-5 mt-4 space-y-4">
                      <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Datos del gasto</p>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Proveedor</label>
                          <input type="text" value={drawerForm.supplier}
                            onChange={e => setDrawerForm(f => ({ ...f, supplier: e.target.value }))}
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">CIF / NIF</label>
                          <input type="text" value={drawerForm.supplierTaxId}
                            onChange={e => setDrawerForm(f => ({ ...f, supplierTaxId: e.target.value }))}
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] tabular-nums focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Nº Factura</label>
                          <input type="text" value={drawerForm.supplierNumber}
                            onChange={e => setDrawerForm(f => ({ ...f, supplierNumber: e.target.value }))}
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Fecha</label>
                          <input type="text" value={drawerForm.date} placeholder="DD/MM/YYYY"
                            onChange={e => setDrawerForm(f => ({ ...f, date: e.target.value }))}
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Descripción del gasto</label>
                        <input type="text" value={drawerForm.description}
                          onChange={e => setDrawerForm(f => ({ ...f, description: e.target.value }))}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                      </div>

                      {/* Líneas */}
                      <div className="bg-slate-50 rounded-md p-3 space-y-2">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Líneas ({drawerItems.length})</span>
                          <button type="button"
                            onClick={() => setDrawerItems(prev => [...prev, { id: crypto.randomUUID(), subAccountCode: "", subAccountDescription: "", description: "", baseAmount: 0, vatRate: 21 }])}
                            className="flex items-center gap-1 text-xs text-slate-700 hover:text-slate-900 font-medium">
                            <Plus size={12} /> Añadir línea
                          </button>
                        </div>
                        {drawerItems.map((item, idx) => {
                          const accountMissing = item.subAccountCode && !subAccounts.some(sa => sa.code === item.subAccountCode);
                          return (
                            <div key={item.id} className="bg-white rounded-lg border border-slate-200 p-3 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-xs text-slate-400 font-medium">Línea {idx + 1}</span>
                                {drawerItems.length > 1 && (
                                  <button aria-label="Eliminar" type="button"
                                    onClick={() => setDrawerItems(prev => prev.filter((_, i) => i !== idx))}
                                    className="p-1 text-red-400 hover:text-red-600 hover:bg-red-50 rounded">
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </div>
                              <div className="relative">
                                <button type="button"
                                  onClick={() => { setDrawerAccountSelectorItemIdx(drawerAccountSelectorItemIdx === idx ? null : idx); setDrawerAccountSearch(""); }}
                                  className={`w-full px-3 py-2 border rounded-lg text-xs text-left flex items-center justify-between hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-slate-900 ${accountMissing ? "border-red-300 bg-red-50" : "border-slate-200 bg-white"}`}>
                                  {item.subAccountCode
                                    ? <span className={`font-mono ${accountMissing ? "text-red-600" : "text-slate-700"}`}>
                                        {item.subAccountCode}
                                        {accountMissing
                                          ? <span className="ml-2 font-sans text-red-500 font-medium">· La cuenta no existe</span>
                                          : <span className="ml-2 font-sans text-slate-400">{item.subAccountDescription}</span>}
                                      </span>
                                    : <span className="text-slate-400">Seleccionar cuenta</span>}
                                  <ChevronDown size={12} className="text-slate-400 flex-shrink-0" />
                                </button>
                                {drawerAccountSelectorItemIdx === idx && (
                                  <AnchoredPanel className="bg-white border border-slate-200 rounded-md shadow-xl" match="width">
                                    <div className="p-2 border-b border-slate-100">
                                      <input type="text" value={drawerAccountSearch}
                                        onChange={e => setDrawerAccountSearch(e.target.value)}
                                        placeholder="Buscar cuenta"
                                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-slate-900/10 focus:border-slate-900"
                                        autoFocus />
                                    </div>
                                    <div className="max-h-48 overflow-y-auto">
                                      {subAccounts
                                        .filter(sa => !drawerAccountSearch || sa.code.toLowerCase().includes(drawerAccountSearch.toLowerCase()) || sa.description.toLowerCase().includes(drawerAccountSearch.toLowerCase()))
                                        .slice(0, 40)
                                        .map(sa => (
                                          <button key={sa.id} type="button"
                                            onClick={() => {
                                              setDrawerItems(prev => prev.map((it, i) => i === idx ? { ...it, subAccountCode: sa.code, subAccountDescription: sa.description } : it));
                                              setDrawerAccountSelectorItemIdx(null);
                                            }}
                                            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2 border-b border-slate-50 last:border-0">
                                            <span className="font-mono text-xs text-slate-500 w-16 flex-shrink-0">{sa.code}</span>
                                            <span className="text-xs text-slate-700 truncate">{sa.description}</span>
                                          </button>
                                        ))}
                                    </div>
                                  </AnchoredPanel>
                                )}
                              </div>
                              <div className="grid grid-cols-3 gap-2">
                                <div>
                                  <label className="block text-xs text-slate-500 mb-1">Base *</label>
                                  <input type="number" step="0.01" value={item.baseAmount || ""}
                                    onChange={e => setDrawerItems(prev => prev.map((it, i) => i === idx ? { ...it, baseAmount: parseFloat(e.target.value) || 0 } : it))}
                                    className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs tabular-nums focus:outline-none focus:ring-1 focus:ring-slate-900/10 focus:border-slate-900" />
                                </div>
                                <div>
                                  <label className="block text-xs text-slate-500 mb-1">IVA %</label>
                                  <input type="number" step="1" value={item.vatRate}
                                    onChange={e => setDrawerItems(prev => prev.map((it, i) => i === idx ? { ...it, vatRate: parseFloat(e.target.value) || 0 } : it))}
                                    className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs tabular-nums focus:outline-none focus:ring-1 focus:ring-slate-900/10 focus:border-slate-900" />
                                </div>
                                <div>
                                  <label className="block text-xs text-slate-500 mb-1">Cuota IVA</label>
                                  <div className="px-2 py-1.5 bg-slate-50 border border-slate-100 rounded-lg text-xs tabular-nums text-slate-500">
                                    {fmt(Math.round((item.baseAmount || 0) * (item.vatRate || 0) / 100 * 100) / 100)} €
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                        <div className="flex items-center justify-between pt-1 px-1">
                          <div className="flex items-center gap-2">
                            <label className="text-xs text-slate-500">IRPF %</label>
                            <input type="number" step="1" value={drawerForm.irpfRate}
                              onChange={e => setDrawerForm(f => ({ ...f, irpfRate: e.target.value }))}
                              className="w-16 px-2 py-1 border border-slate-200 rounded-lg text-xs tabular-nums focus:outline-none focus:ring-1 focus:ring-slate-900/10 focus:border-slate-900 bg-white" />
                          </div>
                          <div className="bg-slate-900 text-white px-3 py-1.5 rounded-lg text-xs">
                            <span className="text-slate-400">Total:</span>
                            <span className="ml-1.5 tabular-nums font-semibold">
                              {fmt(Math.round((
                                drawerItems.reduce((s, it) => s + (it.baseAmount || 0), 0) +
                                drawerItems.reduce((s, it) => s + Math.round((it.baseAmount || 0) * (it.vatRate || 0) / 100 * 100) / 100, 0) -
                                Math.round(drawerItems.reduce((s, it) => s + (it.baseAmount || 0), 0) * (parseFloat(drawerForm.irpfRate) || 0) / 100 * 100) / 100
                              ) * 100) / 100)} €
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Incidencias section */}
                    <div className="px-5 mt-5 pb-4 space-y-3">
                      <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Incidencia</p>

                      <div className="grid grid-cols-2 gap-2">
                        {(Object.entries(CONFLICT_CONFIG) as [ConflictType, typeof CONFLICT_CONFIG[ConflictType]][]).map(([key, cfg]) => {
                          const icons: Record<string, React.ReactNode> = {
                            diff:    <Info size={13} />,
                            merge:   <SplitSquareHorizontal size={13} />,
                            split:   <Scissors size={13} />,
                            missing: <FileX size={13} />,
                          };
                          const selected = drawerForm.conflictType === key;
                          return (
                            <button key={key} type="button"
                              onClick={() => setDrawerForm(f => ({ ...f, conflictType: selected ? "" : key as ConflictType }))}
                              className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium text-left transition-colors ${selected ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50"}`}>
                              <span className={selected ? "text-amber-500" : "text-slate-400"}>{icons[cfg.icon]}</span>
                              <span>{cfg.label}</span>
                              {!cfg.resolvable && (
                                <span className="ml-auto text-[10px] text-slate-300">cuadre</span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {drawerForm.conflictType && (
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Nota explicativa</label>
                          <textarea value={drawerForm.conflictNote}
                            onChange={e => setDrawerForm(f => ({ ...f, conflictNote: e.target.value }))}
                            rows={2} placeholder="Explica la incidencia"
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900 resize-none" />
                        </div>
                      )}

                      {/* Linked charges mini-table for invoice_covers_multiple */}
                      {drawerForm.conflictType === "invoice_covers_multiple" && (
                        <div className="bg-[#F7F7F8] border border-slate-200 rounded-md p-3">
                          <div className="flex items-center justify-between mb-2">
                            <p className="text-xs font-semibold text-slate-900">Cargos de tarjeta que cubre esta factura</p>
                            <button type="button"
                              onClick={() => setDrawerLinkedCharges(prev => [...prev, { amount: 0, date: "" }])}
                              className="flex items-center gap-1 text-xs text-slate-700 hover:text-slate-900 font-medium">
                              <Plus size={12} /> Añadir cargo
                            </button>
                          </div>
                          {drawerLinkedCharges.length === 0 && (
                            <p className="text-xs text-slate-400 text-center py-2">Sin cargos anotados aún</p>
                          )}
                          <div className="space-y-2">
                            {drawerLinkedCharges.map((charge, ci) => (
                              <div key={ci} className="flex items-center gap-2 bg-white rounded-lg border border-slate-200 px-3 py-2">
                                <div className="flex-1">
                                  <input
                                    type="text"
                                    value={charge.date}
                                    onChange={e => setDrawerLinkedCharges(prev => prev.map((c, i) => i === ci ? { ...c, date: e.target.value } : c))}
                                    placeholder="DD/MM/YYYY"
                                    className="w-full text-xs border-0 focus:outline-none bg-transparent text-slate-600 placeholder-slate-300"
                                  />
                                </div>
                                <div className="w-28">
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      step="0.01"
                                      value={charge.amount || ""}
                                      onChange={e => setDrawerLinkedCharges(prev => prev.map((c, i) => i === ci ? { ...c, amount: parseFloat(e.target.value) || 0 } : c))}
                                      placeholder="0.00"
                                      className="w-full text-xs tabular-nums border-0 focus:outline-none bg-transparent text-right text-slate-900 placeholder-slate-300"
                                    />
                                    <span className="text-xs text-slate-400">€</span>
                                  </div>
                                </div>
                                <button aria-label="Cerrar" type="button"
                                  onClick={() => setDrawerLinkedCharges(prev => prev.filter((_, i) => i !== ci))}
                                  className="p-1 text-red-400 hover:text-red-600 hover:bg-red-50 rounded">
                                  <X size={11} />
                                </button>
                              </div>
                            ))}
                          </div>
                          {drawerLinkedCharges.length > 0 && (
                            <div className="flex justify-between items-center mt-2 pt-2 border-t border-slate-200">
                              <span className="text-xs text-slate-500">Total cargos</span>
                              <span className="text-xs tabular-nums font-semibold text-slate-900">
                                {fmt(drawerLinkedCharges.reduce((s, c) => s + (c.amount || 0), 0))} €
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {drawerExpense.conflictResolvedAt && !drawerExpense.conflictType && (
                        <div className="flex items-center gap-2 p-2 bg-emerald-50 rounded-lg text-xs text-emerald-700">
                          <Check size={12} className="text-emerald-500" />
                          Incidencia resuelta por {drawerExpense.conflictResolvedByName} · {fmtDate(drawerExpense.conflictResolvedAt)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Drawer footer */}
                  <div className="flex items-center justify-between px-5 py-4 border-t border-slate-200 bg-slate-50 flex-shrink-0">
                    <div className="flex items-center gap-1">
                      {drawerExpense.documentUrl && (
                        <a href={drawerExpense.documentUrl} target="_blank" rel="noopener noreferrer"
                          title="Abrir documento en nueva pestaña"
                          className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-[#F4F4F5] rounded-lg transition-colors">
                          <ExternalLink size={15} />
                        </a>
                      )}
                      {drawerExpense.pleoUrl && (
                        <a href={drawerExpense.pleoUrl} target="_blank" rel="noopener noreferrer"
                          title="Ver en Pleo"
                          className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors text-xs font-medium flex items-center gap-1">
                          <ExternalLink size={15} /> Pleo
                        </a>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button onClick={closeDrawer}
                        className="px-3 py-1.5 text-xs text-slate-600 rounded-lg hover:bg-slate-200 transition-colors">
                        Cancelar
                      </button>
                      <button onClick={handleSaveDrawer} disabled={drawerSaving}
                        className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium border border-[#E4E4E7] bg-[#F1F1F3] text-slate-900 hover:bg-[#E8E8EB] rounded-lg disabled:opacity-50 transition-colors">
                        {drawerSaving ? "Guardando..." : "Guardar"}
                      </button>
                    </div>
                  </div>
                </div>

                {/* ── Right side: document preview ── */}
                {drawerShowPreview && drawerExpense.documentUrl && (
                  <div className="flex-1 border-l border-slate-200 flex flex-col bg-slate-50">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-white flex-shrink-0">
                      <p className="text-xs font-semibold text-slate-600">Documento</p>
                      <div className="flex items-center gap-2">
                        <a href={drawerExpense.documentUrl} target="_blank" rel="noopener noreferrer"
                          className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700">
                          <Maximize2 size={12} /> Abrir
                        </a>
                        <button aria-label="Cerrar" onClick={() => setDrawerShowPreview(false)}
                          className="p-1 text-slate-400 hover:bg-slate-100 rounded">
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                    <div className="flex-1 overflow-hidden p-2">
                      {docType === "pdf" ? (
                        <iframe
                          src={drawerExpense.documentUrl}
                          className="w-full h-full rounded-lg border border-slate-200"
                          title="Documento del gasto"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center overflow-auto">
                          <img
                            src={drawerExpense.documentUrl}
                            alt="Documento del gasto"
                            className="max-w-full max-h-full object-contain rounded-lg shadow"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {/* MODALS                                                                  */}
        {/* ═══════════════════════════════════════════════════════════════════════ */}
    </>
  );
}
