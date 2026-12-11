"use client";
// Formulario público de tickets, volcado a sobre y exportación.
import { Modal, buttonClass } from "@/components/ds";
import { AnchoredPanel } from "@/components/ds";
import { AlertTriangle, ClipboardCopy, ExternalLink, Link2, Check, ChevronDown, FileSpreadsheet, FileText, FileX, Info, Maximize2, Plus, Send, Trash2 } from "lucide-react";
import { type Box } from "./types";
import { useBox } from "./context";

export function FormModals() {
  const {
    subAccounts,
    showExportConfigModal,
    setShowExportConfigModal,
    exportConfig,
    setExportConfig,
    expenses,
    cardSuppliers,
    formSubmissions,
    showSendBoxFormModal,
    setShowSendBoxFormModal,
    boxFormRequesterName,
    setBoxFormRequesterName,
    boxFormMessage,
    setBoxFormMessage,
    generatingBoxForm,
    generatedBoxResult,
    setGeneratedBoxResult,
    copiedBoxUrl,
    volcandoFormId,
    showVolcarModal,
    setShowVolcarModal,
    volcarTargetEnvelopeId,
    setVolcarTargetEnvelopeId,
    showVolcarEnvDropdown,
    setShowVolcarEnvDropdown,
    volcarExpenseData,
    setVolcarExpenseData,
    showVolcarSupplierDropdown,
    setShowVolcarSupplierDropdown,
    volcarSupplierDropdownPos,
    setVolcarSupplierDropdownPos,
    volcarAccountDropdownPos,
    setVolcarAccountDropdownPos,
    transferEnvelopes,
    showToast,
    handleGenerateBoxForm,
    copyBoxMessage,
    handleVolcarToEnvelope,
    computeExpenseTotal,
    openEnvelopes,
    getDocumentType,
  } = useBox();
  return (
    <>
        {/* ── Send Box Form Modal ────────────────────────────────────────────── */}
        {showSendBoxFormModal && (
          <Modal open onClose={() => { setShowSendBoxFormModal(false); setGeneratedBoxResult(null); }} title={"Enviar solicitud de caja"} width="max-w-md">
  {!generatedBoxResult ? (
                <div className="px-6 py-5 space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-600">Nombre del solicitante</label>
                    <input
                      type="text"
                      value={boxFormRequesterName}
                      onChange={e => setBoxFormRequesterName(e.target.value)}
                      placeholder="Nombre del beneficiario"
                      className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-600">Mensaje opcional</label>
                    <textarea
                      value={boxFormMessage}
                      onChange={e => setBoxFormMessage(e.target.value)}
                      rows={2}
                      placeholder="Instrucciones adicionales para el solicitante"
                      className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 resize-none"
                    />
                  </div>
                  <button
                    onClick={handleGenerateBoxForm}
                    disabled={generatingBoxForm || !boxFormRequesterName.trim()}
                    className="w-full py-1.5 rounded-md text-[13px] font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 border border-[#E4E4E7] bg-[#F1F1F3] text-slate-900 hover:bg-[#E8E8EB]">
                    {generatingBoxForm ? <><div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> Generando...</> : <><Link2 size={15} /> Generar enlace</>}
                  </button>
                </div>
              ) : (
                <div className="px-6 py-5 space-y-4">
                  <p className="text-[13px] text-slate-600">Comparte este enlace y PIN con <strong>{boxFormRequesterName}</strong>.</p>
                  {/* PIN */}
                  <div className="bg-slate-900 rounded-md p-4 text-center">
                    <p className="text-xs text-slate-400 mb-2 tracking-widest uppercase">PIN de acceso</p>
                    <div className="flex justify-center gap-3">
                      {generatedBoxResult.pin.split("").map((d, i) => (
                        <span key={i} className="w-12 h-14 flex items-center justify-center bg-white/10 rounded-lg text-3xl font-bold text-white tracking-widest">{d}</span>
                      ))}
                    </div>
                  </div>
                  {/* URL */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Enlace del formulario</p>
                    <p className="text-xs text-slate-600 break-all font-mono bg-slate-50 rounded-lg px-2 py-1.5">{generatedBoxResult.url}</p>
                    <div className="flex gap-2">
                      <button onClick={() => copyBoxMessage(generatedBoxResult!.url, generatedBoxResult!.pin)} className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border transition-colors ${copiedBoxUrl ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
                        {copiedBoxUrl ? <><Check size={12} /> Copiado</> : <><ClipboardCopy size={12} /> Copiar mensaje</>}
                      </button>
                      <a href={generatedBoxResult.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors">
                        <ExternalLink size={12} /> Abrir
                      </a>
                    </div>
                  </div>
                  <button onClick={() => { setShowSendBoxFormModal(false); setGeneratedBoxResult(null); }} className="w-full py-1.5 rounded-md text-[13px] font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors">
                    Cerrar
                  </button>
                </div>
              )}
  </Modal>
        )}

        {/* ── Volcar a sobre Modal ───────────────────────────────────────────── */}
        {showVolcarModal && (() => {
          const fs = formSubmissions.find(f => f.id === showVolcarModal);
          const openEnvelopes = transferEnvelopes.filter(e => e.status === "draft");
          const selectedEnv = openEnvelopes.find(e => e.id === volcarTargetEnvelopeId);
          const updateEd = (i: number, patch: Partial<typeof volcarExpenseData[0]>) =>
            setVolcarExpenseData(prev => prev.map((ed, idx) => idx === i ? { ...ed, ...patch } : ed));
          const updateVolcarItem = (expIdx: number, itemIdx: number, patch: Partial<typeof volcarExpenseData[0]["items"][0]>) =>
            setVolcarExpenseData(prev => prev.map((ed, i) => {
              if (i !== expIdx) return ed;
              return { ...ed, items: ed.items.map((it, j) => j === itemIdx ? { ...it, ...patch } : it) };
            }));
          const addVolcarItem = (expIdx: number) =>
            setVolcarExpenseData(prev => prev.map((ed, i) =>
              i === expIdx ? { ...ed, items: [...ed.items, { id: crypto.randomUUID(), subAccountCode: "", subAccountDescription: "", baseAmount: 0, vatRate: 21, showSubAccountDropdown: false, subAccountSearch: "" }] } : ed));
          const removeVolcarItem = (expIdx: number, itemIdx: number) =>
            setVolcarExpenseData(prev => prev.map((ed, i) => {
              if (i !== expIdx || ed.items.length <= 1) return ed;
              return { ...ed, items: ed.items.filter((_, j) => j !== itemIdx) };
            }));
          const VAT_RATES = [0, 4, 10, 21];
          const IRPF_RATES = [0, 7, 15, 19];

          return (
            <Modal open onClose={() => { setShowVolcarModal(null); setShowVolcarEnvDropdown(false); setShowVolcarSupplierDropdown(null); }} title={"Volcar a sobre de transferencias"} width="max-w-4xl" footer={<>
  <button onClick={() => { setShowVolcarModal(null); setShowVolcarEnvDropdown(false); }}
                    className={buttonClass("secondary")}>
                    Cancelar
                  </button>
                  <button onClick={() => handleVolcarToEnvelope(showVolcarModal!)}
                    disabled={!volcarTargetEnvelopeId || volcandoFormId === showVolcarModal}
                    className={buttonClass("primary")}>
                    {volcandoFormId === showVolcarModal
                      ? <><div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> Volcando</>
                      : "Volcar al sobre"}
                  </button>
  </>}>
  <p className="-mt-1 mb-3 text-[13px] text-slate-500">{fs?.requesterName} · {fs?.expenseCount} gasto{fs?.expenseCount !== 1 ? "s" : ""} · <strong>{new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(fs?.totalAmount ?? 0)} €</strong></p>
  {/* Scrollable body */}
                <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">

                  {/* Sobre de destino */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Sobre de destino</label>
                    {openEnvelopes.length === 0 ? (
                      <div className="border border-amber-200 bg-amber-50 rounded-md px-4 py-3 text-[13px] text-amber-700">
                        No hay sobres abiertos. Crea uno en la pestaña Transferencias primero.
                      </div>
                    ) : (
                      <div className="relative">
                        <button type="button" onClick={() => setShowVolcarEnvDropdown(!showVolcarEnvDropdown)}
                          className="w-full px-4 py-1.5 border border-slate-200 rounded-md text-left flex items-center justify-between hover:border-slate-300 transition-colors bg-white text-[13px]">
                          <span className={selectedEnv ? "text-slate-900 text-sm" : "text-slate-400 text-sm"}>
                            {selectedEnv ? `${selectedEnv.displayNumber}${selectedEnv.paymentDate ? ` · ${selectedEnv.paymentDate}` : ""}` : "Seleccionar sobre"}
                          </span>
                          <ChevronDown size={15} className={`text-slate-400 transition-transform ${showVolcarEnvDropdown ? "rotate-180" : ""}`} />
                        </button>
                        {showVolcarEnvDropdown && (
                          <AnchoredPanel className="bg-white border border-slate-200 rounded-md shadow-lg py-1 max-h-48 overflow-y-auto" match="width">
                            {openEnvelopes.map(env => (
                              <button key={env.id} type="button"
                                onClick={() => { setVolcarTargetEnvelopeId(env.id); setShowVolcarEnvDropdown(false); }}
                                className={`w-full px-4 py-1.5 text-left text-[13px] hover:bg-slate-50 flex items-center justify-between transition-colors ${volcarTargetEnvelopeId === env.id ? "bg-slate-50 font-medium" : ""}`}>
                                <div>
                                  <p className="text-slate-900">{env.displayNumber}</p>
                                  {env.paymentDate && <p className="text-xs text-slate-400">{env.paymentDate}</p>}
                                </div>
                                {volcarTargetEnvelopeId === env.id && <Check size={14} className="text-slate-600 flex-shrink-0" />}
                              </button>
                            ))}
                          </AnchoredPanel>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Per-expense detail completion */}
                  {fs && fs.expenses.map((exp, i) => {
                    const ed = volcarExpenseData[i];
                    if (!ed) return null;
                    const totalAmt = Number(exp.amount) || 0;
                    const { baseAmount: itemsBase, vatAmount: itemsVat, totalAmount: itemsTotal } = computeExpenseTotal(ed);
                    const totalMismatch = Math.abs(itemsTotal - totalAmt) > 0.01;
                    const docType = exp.fileUrl ? getDocumentType(exp.fileUrl) : null;
                    const filteredSuppliers = cardSuppliers.filter(s =>
                      s.name.toLowerCase().includes(ed.supplier.toLowerCase()) ||
                      s.taxId.includes(ed.supplier)
                    );

                    return (
                      <div key={i} className="border border-slate-200 rounded-lg overflow-visible">
                        {/* Expense header */}
                        <div className="bg-slate-50 rounded-t-lg px-4 py-3 border-b border-slate-200 flex items-start gap-3">
                          <div className="flex-1 min-w-0">
                            <p className="text-[13px] font-medium text-slate-900 truncate">{exp.description || `Gasto ${i + 1}`}</p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Total del ticket: <strong>{new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(totalAmt)} €</strong>
                            </p>
                          </div>
                          {exp.fileUrl && (
                            <a href={exp.fileUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 flex-shrink-0">
                              <Maximize2 size={12} /> Abrir
                            </a>
                          )}
                        </div>

                        <div className="flex flex-col md:flex-row">
                          {/* Documento — "en un ladito", para consultar mientras se codifica */}
                          <div className="w-full md:w-52 flex-shrink-0 bg-slate-100 md:rounded-bl-2xl border-b md:border-b-0 md:border-r border-slate-200 p-3">
                            {!exp.fileUrl ? (
                              <div className="h-40 md:h-full flex flex-col items-center justify-center gap-1.5 text-slate-400 text-center">
                                <FileX size={22} />
                                <span className="text-[11px]">Sin documento adjunto</span>
                              </div>
                            ) : docType === "pdf" ? (
                              <a href={exp.fileUrl} target="_blank" rel="noopener noreferrer" className="block h-40 md:h-full">
                                <iframe src={exp.fileUrl} className="w-full h-full rounded-lg border border-slate-200 pointer-events-none bg-white" title="Documento del gasto" />
                              </a>
                            ) : (
                              <a href={exp.fileUrl} target="_blank" rel="noopener noreferrer" className="block h-40 md:h-full">
                                <img src={exp.fileUrl} alt="Documento del gasto"
                                  className="w-full h-full object-contain rounded-lg bg-white"
                                  onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
                              </a>
                            )}
                          </div>

                          {/* Fields */}
                          <div className="flex-1 p-4 grid grid-cols-2 gap-3">

                            {/* Tipo */}
                            <div className="col-span-2">
                              <label className="block text-xs font-medium text-slate-500 mb-1">Tipo</label>
                              <div className="flex gap-1">
                                {(["ticket", "invoice"] as const).map(t => (
                                  <button key={t} type="button"
                                    onClick={() => updateEd(i, { type: t })}
                                    className={`flex-1 py-2 rounded-lg text-xs font-medium border transition-colors ${ed.type === t ? "bg-slate-900 text-white border-slate-900" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                                    {t === "ticket" ? "Ticket" : "Factura"}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Proveedor */}
                            <div className="col-span-2 relative">
                              <label className="block text-xs font-medium text-slate-500 mb-1">Proveedor (empresa de la factura/ticket)</label>
                              <input type="text" value={ed.supplier}
                                onChange={e => { updateEd(i, { supplier: e.target.value }); setShowVolcarSupplierDropdown(i); }}
                                onFocus={(e) => {
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  setVolcarSupplierDropdownPos({ top: rect.bottom + 4, left: rect.left, width: rect.width });
                                  setShowVolcarSupplierDropdown(i);
                                }}
                                placeholder="Nombre del proveedor"
                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                              {showVolcarSupplierDropdown === i && volcarSupplierDropdownPos && filteredSuppliers.length > 0 && (
                                <div className="fixed z-20 bg-white border border-slate-200 rounded-md shadow-lg py-1 max-h-40 overflow-y-auto"
                                  style={{ top: volcarSupplierDropdownPos.top, left: volcarSupplierDropdownPos.left, width: volcarSupplierDropdownPos.width }}>
                                  {filteredSuppliers.slice(0, 8).map(s => (
                                    <button key={s.taxId} type="button"
                                      onClick={() => { updateEd(i, { supplier: s.name, supplierTaxId: s.taxId }); setShowVolcarSupplierDropdown(null); }}
                                      className="w-full px-3 py-2 text-left text-[13px] hover:bg-slate-50 flex items-center justify-between">
                                      <span className="text-slate-900">{s.name}</span>
                                      <span className="text-xs text-slate-400">{s.taxId}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* CIF/NIF proveedor */}
                            <div>
                              <label className="block text-xs font-medium text-slate-500 mb-1">CIF / NIF</label>
                              <input type="text" value={ed.supplierTaxId}
                                onChange={e => updateEd(i, { supplierTaxId: e.target.value })}
                                placeholder="B12345678"
                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                            </div>

                            {/* Fecha */}
                            <div>
                              <label className="block text-xs font-medium text-slate-500 mb-1">Fecha del gasto</label>
                              <input type="date" value={ed.date}
                                onChange={e => updateEd(i, { date: e.target.value })}
                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                            </div>

                            {/* IRPF */}
                            <div className="col-span-2">
                              <label className="block text-xs font-medium text-slate-500 mb-1">IRPF</label>
                              <div className="flex gap-1">
                                {IRPF_RATES.map(r => (
                                  <button key={r} type="button"
                                    onClick={() => updateEd(i, { irpfRate: r })}
                                    className={`flex-1 py-2 rounded-lg text-xs font-medium border transition-colors ${ed.irpfRate === r ? "bg-slate-900 text-white border-slate-900" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                                    {r}%
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Cuenta(s) de presupuesto */}
                            <div className="col-span-2 space-y-2">
                              <div className="flex items-center justify-between">
                                <label className="block text-xs font-medium text-slate-500">Cuenta(s) de presupuesto</label>
                                <button type="button" onClick={() => addVolcarItem(i)}
                                  className="flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800">
                                  <Plus size={11} /> Añadir cuenta
                                </button>
                              </div>
                              {ed.items.map((item, j) => {
                                const filteredAccounts = subAccounts.filter(a =>
                                  !item.subAccountSearch ||
                                  a.code.includes(item.subAccountSearch) ||
                                  a.description.toLowerCase().includes(item.subAccountSearch.toLowerCase())
                                );
                                return (
                                  <div key={item.id} className="flex items-start gap-2">
                                    <div className="flex-1 relative">
                                      <input type="text"
                                        value={item.subAccountCode ? `${item.subAccountCode} · ${item.subAccountDescription}` : item.subAccountSearch}
                                        onChange={e => updateVolcarItem(i, j, { subAccountSearch: e.target.value, subAccountCode: "", subAccountDescription: "" })}
                                        onFocus={(e) => {
                                          const rect = e.currentTarget.getBoundingClientRect();
                                          setVolcarAccountDropdownPos({ top: rect.bottom + 4, left: rect.left, width: rect.width });
                                          updateVolcarItem(i, j, { showSubAccountDropdown: true });
                                        }}
                                        placeholder="Buscar cuenta"
                                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                                      {item.showSubAccountDropdown && volcarAccountDropdownPos && filteredAccounts.length > 0 && (
                                        <div className="fixed z-20 bg-white border border-slate-200 rounded-md shadow-lg py-1 max-h-48 overflow-y-auto"
                                          style={{ top: volcarAccountDropdownPos.top, left: volcarAccountDropdownPos.left, width: volcarAccountDropdownPos.width }}>
                                          {filteredAccounts.slice(0, 10).map(a => (
                                            <button key={a.id} type="button"
                                              onClick={() => updateVolcarItem(i, j, { subAccountCode: a.code, subAccountDescription: a.description, subAccountSearch: "", showSubAccountDropdown: false })}
                                              className="w-full px-3 py-2 text-left text-[13px] hover:bg-slate-50">
                                              <span className="font-mono text-slate-500 mr-2">{a.code}</span>
                                              <span className="text-slate-900">{a.description}</span>
                                            </button>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                    <input type="number" step="0.01" value={item.baseAmount || ""}
                                      onChange={e => updateVolcarItem(i, j, { baseAmount: parseFloat(e.target.value) || 0 })}
                                      placeholder="Base"
                                      className="w-24 px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] text-right focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                                    <div className="relative">
                                      <select value={item.vatRate}
                                        onChange={e => updateVolcarItem(i, j, { vatRate: Number(e.target.value) })}
                                        className="w-20 px-2 py-1.5 border border-slate-200 rounded-md text-[13px] bg-white focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900 appearance-none">
                                        {VAT_RATES.map(r => <option key={r} value={r}>{r}% IVA</option>)}
                                      </select>
                                    </div>
                                    {ed.items.length > 1 && (
                                      <button aria-label="Eliminar" type="button" onClick={() => removeVolcarItem(i, j)}
                                        className="p-2 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg flex-shrink-0">
                                        <Trash2 size={14} />
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                              <p className={`text-xs ${totalMismatch ? "text-amber-600" : "text-slate-400"}`}>
                                {totalMismatch && <AlertTriangle size={11} className="inline mr-1 -mt-0.5" />}
                                Codificado: {new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(itemsTotal)} €
                                {" "}(base {new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(itemsBase)} € · IVA {new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(itemsVat)} €)
                                {totalMismatch && ` — no coincide con el total del ticket (${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(totalAmt)} €)`}
                              </p>
                            </div>

                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Footer */}
  </Modal>
          );
        })()}

        {/* ── Configurar exportación (DEMO / vista previa) ──────────────────── */}
              <Modal
          open={!!(showExportConfigModal)}
          onClose={() => setShowExportConfigModal(false)}
          title={"Exportación a servicio de tarjetas"}
          width="max-w-lg"
          footer={(showExportConfigModal) ? <>
  <button
                  onClick={() => setShowExportConfigModal(false)}
                  className={buttonClass("secondary")}
                >
                  Cerrar
                </button>
                <button
                  onClick={() => { setShowExportConfigModal(false); showToast("success", "Vista previa · esta configuración aún no está conectada"); }}
                  className={buttonClass("primary")}
                >
                  Guardar configuración
                </button>
          </> : undefined}
          >
          {(showExportConfigModal) && (
            <>
              <p className="-mt-1 mb-3 text-[13px] text-slate-500">Vista previa · aún no conectado a ningún proveedor</p>
  <div className="space-y-5">
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-md flex gap-2.5">
                  <Info size={16} className="text-amber-600 flex-shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-800 leading-relaxed">
                    Así se verá el panel para sincronizar BOX con el proveedor de tarjetas corporativas del proyecto
                    (gastos, sobres y justificantes). Todavía es una demo: nada de lo que configures aquí se guarda.
                  </p>
                </div>

                {/* Proveedor */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Proveedor de tarjetas</label>
                  <input
                    type="text"
                    value={exportConfig.providerName}
                    onChange={(e) => setExportConfig({ ...exportConfig, providerName: e.target.value })}
                    placeholder="Nombre de tu proveedor de tarjetas corporativas"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:ring-4 focus:ring-amber-500 bg-white"
                  />
                </div>

                {/* Formato */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Formato de exportación</label>
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      { value: "csv", label: "CSV", icon: FileSpreadsheet },
                      { value: "excel", label: "Excel", icon: FileText },
                      { value: "api", label: "API / Webhook", icon: Link2 },
                    ] as const).map((opt) => {
                      const Icon = opt.icon;
                      const active = exportConfig.format === opt.value;
                      return (
                        <button
                          key={opt.value}
                          onClick={() => setExportConfig({ ...exportConfig, format: opt.value })}
                          className={`flex flex-col items-center gap-1.5 py-2 rounded-md border-2 text-xs font-medium transition-all ${active ? "border-amber-400 bg-amber-50 text-amber-700" : "border-slate-200 text-slate-500 hover:border-slate-300"}`}
                        >
                          <Icon size={16} />
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {exportConfig.format === "api" && (
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-600">Endpoint / Webhook URL</label>
                    <input
                      type="text"
                      disabled
                      placeholder="https://api.tu-proveedor.com/webhooks/box"
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] bg-slate-50 text-slate-400 cursor-not-allowed"
                    />
                  </div>
                )}

                {/* Frecuencia */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Frecuencia de sincronización</label>
                  <div className="flex gap-2">
                    {([
                      { value: "manual", label: "Manual" },
                      { value: "daily", label: "Diaria" },
                      { value: "weekly", label: "Semanal" },
                    ] as const).map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => setExportConfig({ ...exportConfig, frequency: opt.value })}
                        className={`flex-1 py-2 rounded-md text-xs font-medium border transition-all ${exportConfig.frequency === opt.value ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Qué se exporta */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Qué se incluye</label>
                  <div className="space-y-2">
                    <label className="flex items-center gap-3 p-3 border border-slate-200 rounded-md cursor-pointer hover:border-slate-300 transition-all">
                      <input
                        type="checkbox"
                        checked={exportConfig.mapCategories}
                        onChange={(e) => setExportConfig({ ...exportConfig, mapCategories: e.target.checked })}
                        className="w-4 h-4 rounded border-slate-300 text-amber-500 focus:ring-amber-500 text-[13px]"
                      />
                      <span className="text-[13px] text-slate-700">Mapeo de departamentos y cuentas presupuestarias</span>
                    </label>
                    <label className="flex items-center gap-3 p-3 border border-slate-200 rounded-md cursor-pointer hover:border-slate-300 transition-all">
                      <input
                        type="checkbox"
                        checked={exportConfig.mapReceipts}
                        onChange={(e) => setExportConfig({ ...exportConfig, mapReceipts: e.target.checked })}
                        className="w-4 h-4 rounded border-slate-300 text-amber-500 focus:ring-amber-500 text-[13px]"
                      />
                      <span className="text-[13px] text-slate-700">Adjuntar justificantes y tickets</span>
                    </label>
                  </div>
                </div>
              </div>
            </>
          )}
        </Modal>
    </>
  );
}
