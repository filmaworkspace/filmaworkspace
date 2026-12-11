"use client";
// Modales de tarjetas y sobres de tarjeta.
import { Modal, buttonClass } from "@/components/ds";
import { AnchoredPanel } from "@/components/ds";
import { ref } from "firebase/storage";
import { AlertCircle, AlertTriangle, Check, ChevronDown, Edit, FileSpreadsheet, FileText, Paperclip, Plus, Receipt, RotateCcw, Trash2, Upload, X } from "lucide-react";
import { type Box, type Envelope, capitalizeSupplierName, generateCode } from "./types";
import { useBox } from "./context";

export function CardModals() {
  const {
    saving,
    departments,
    boxes,
    expenses,
    cardSuppliers,
    selectedBox,
    selectedEnvelope,
    showCreateBoxModal,
    setShowCreateBoxModal,
    showEditBoxModal,
    setShowEditBoxModal,
    showDeleteBoxModal,
    setShowDeleteBoxModal,
    showCreateEnvelopeModal,
    setShowCreateEnvelopeModal,
    showDeleteEnvelopeModal,
    setShowDeleteEnvelopeModal,
    showImportModal,
    setShowImportModal,
    showReceiptImportModal,
    setShowReceiptImportModal,
    receiptFiles,
    setReceiptFiles,
    uploadingReceipts,
    showManualExpenseModal,
    setShowManualExpenseModal,
    cardExpensesList,
    setCardExpensesList,
    manualExpenseSaving,
    showCardTypeDropdown,
    setShowCardTypeDropdown,
    cardTypeDropdownPos,
    setCardTypeDropdownPos,
    setShowCardAccountSelector,
    setCardAccountSearch,
    setCardAccountSelectorPos,
    setEditingCardExpenseIndex,
    boxForm,
    setBoxForm,
    editBoxForm,
    setEditBoxForm,
    importFile,
    setImportFile,
    importPreview,
    setImportPreview,
    importing,
    isDragging,
    setIsDragging,
    showDepartmentDropdown,
    setShowDepartmentDropdown,
    departmentDropdownRef,
    fmt,
    handleCreateBox,
    handleEditBox,
    handleDeleteBox,
    handleCreateEnvelope,
    handleDeleteEnvelope,
    handleFileSelect,
    handleImportExpenses,
    handleImportReceipts,
    createEmptyCardExpense,
    updateCardExpense,
    updateCardItem,
    addCardItem,
    removeCardItem,
    removeCardExpense,
    handleAddManualExpense,
    computeExpenseTotal,
  } = useBox();
  return (
    <>
        {/* Create Box Modal */}
              <Modal
          open={!!(showCreateBoxModal)}
          onClose={() => setShowCreateBoxModal(false)}
          title={"Nueva caja"}
          width="max-w-md"
          footer={(showCreateBoxModal) ? <>
  <button onClick={() => setShowCreateBoxModal(false)} className={buttonClass("ghost")}>Cancelar</button>
                <button onClick={handleCreateBox}
                  disabled={saving || !boxForm.name.trim() || !boxForm.code.trim() || boxes.some(b => b.code.toUpperCase() === boxForm.code.toUpperCase())}
                  className={buttonClass("primary")}>
                  {saving ? "Creando..." : "Crear caja"}
                </button>
          </> : undefined}
          >
          {(showCreateBoxModal) && (
            <>
  <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Nombre del responsable *</label>
                  <input type="text" value={boxForm.name}
                    onChange={e => { const name = e.target.value; setBoxForm({ ...boxForm, name, code: boxForm.code || generateCode(name) }); }}
                    placeholder="Nombre del titular"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900 text-[13px]" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Código *</label>
                  {(() => {
                    const isDuplicate = boxForm.code.trim().length > 0 && boxes.some(b => b.code.toUpperCase() === boxForm.code.toUpperCase());
                    return (
                      <>
                        <input type="text" value={boxForm.code}
                          onChange={e => setBoxForm({ ...boxForm, code: e.target.value.toUpperCase().slice(0, 3) })}
                          placeholder="LG" maxLength={3}
                          className={`w-full px-2.5 py-1.5 border rounded-md focus:outline-none focus:ring-4 tabular-nums uppercase transition-colors ${isDuplicate ? "border-red-400 bg-red-50 focus:ring-red-400" : "border-slate-200 focus:ring-slate-900/10 focus:border-slate-900"} text-[13px]`} />
                        {isDuplicate && (
                          <p className="flex items-center gap-1.5 mt-1.5 text-xs text-red-600 font-medium">
                            <AlertCircle size={12} />
                            Este código ya está en uso — no se pueden repetir siglas
                          </p>
                        )}
                      </>
                    );
                  })()}
                </div>
                <div ref={departmentDropdownRef} className="relative">
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Departamento</label>
                  <button type="button" onClick={() => setShowDepartmentDropdown(!showDepartmentDropdown)}
                    className="w-full px-4 py-1.5 border border-slate-200 rounded-md text-left flex items-center justify-between text-[13px]">
                    <span className={boxForm.department ? "text-slate-900" : "text-slate-400"}>{boxForm.department || "Seleccionar"}</span>
                    <ChevronDown size={16} className="text-slate-400" />
                  </button>
                  {showDepartmentDropdown && (
                    <AnchoredPanel className="bg-white border border-slate-200 rounded-md shadow-lg py-1 max-h-48 overflow-y-auto" match="width">
                      <button type="button" onClick={() => { setBoxForm({ ...boxForm, department: "" }); setShowDepartmentDropdown(false); }}
                        className="w-full px-4 py-2 text-left text-[13px] text-slate-400 hover:bg-slate-50">Sin departamento</button>
                      {departments.map(d => (
                        <button key={d} type="button" onClick={() => { setBoxForm({ ...boxForm, department: d }); setShowDepartmentDropdown(false); }}
                          className="w-full px-4 py-2 text-left text-[13px] hover:bg-slate-50">{d}</button>
                      ))}
                    </AnchoredPanel>
                  )}
                </div>
              </div>
            </>
          )}
        </Modal>

        {/* Edit Box Modal */}
              <Modal
          open={!!(showEditBoxModal && selectedBox)}
          onClose={() => setShowEditBoxModal(false)}
          title={"Editar caja"}
          width="max-w-md"
          footer={(showEditBoxModal && selectedBox) ? <>
  <button onClick={() => setShowEditBoxModal(false)} className={buttonClass("ghost")}>Cancelar</button>
                <button onClick={handleEditBox} disabled={saving || !editBoxForm.name.trim() || !editBoxForm.code.trim() || boxes.some(b => b.id !== selectedBox.id && b.code.toUpperCase() === editBoxForm.code.toUpperCase())}
                  className={buttonClass("primary")}>
                  {saving ? "Guardando..." : "Guardar"}
                </button>
          </> : undefined}
          >
          {(showEditBoxModal && selectedBox) && (
            <>
  <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Nombre *</label>
                  <input type="text" value={editBoxForm.name}
                    onChange={e => setEditBoxForm({ ...editBoxForm, name: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900 text-[13px]" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Código *</label>
                  {(() => {
                    const isDuplicate = editBoxForm.code.trim().length > 0 &&
                      boxes.some(b => b.id !== selectedBox.id && b.code.toUpperCase() === editBoxForm.code.toUpperCase());
                    return (
                      <>
                        <input type="text" value={editBoxForm.code}
                          onChange={e => setEditBoxForm({ ...editBoxForm, code: e.target.value.toUpperCase().slice(0, 3) })}
                          maxLength={3}
                          className={`w-full px-2.5 py-1.5 border rounded-md focus:outline-none focus:ring-4 tabular-nums uppercase transition-colors ${isDuplicate ? "border-red-400 bg-red-50 focus:ring-red-400" : "border-slate-200 focus:ring-slate-900/10 focus:border-slate-900"} text-[13px]`} />
                        {isDuplicate && (
                          <p className="flex items-center gap-1.5 mt-1.5 text-xs text-red-600 font-medium">
                            <AlertCircle size={12} />
                            Este código ya está en uso — no se pueden repetir siglas
                          </p>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>
            </>
          )}
        </Modal>

        {/* Delete Box Confirm */}
              <Modal
          open={!!(showDeleteBoxModal && selectedBox)}
          onClose={() => setShowDeleteBoxModal(false)}
          title={"Eliminar caja"}
          width="max-w-sm"
          footer={(showDeleteBoxModal && selectedBox) ? <>
  <button onClick={() => setShowDeleteBoxModal(false)} className={buttonClass("secondary")}>Cancelar</button>
                  <button onClick={handleDeleteBox} disabled={saving} className={buttonClass("danger")}>
                    {saving ? "Eliminando..." : "Eliminar"}
                  </button>
          </> : undefined}
          >
          {(showDeleteBoxModal && selectedBox) && (
            <>
  <p className="text-[13px] text-slate-600">Se eliminará <strong>{selectedBox.name}</strong> y todos sus sobres y gastos pendientes.</p>
            </>
          )}
        </Modal>

        {/* Create Envelope Modal */}
              <Modal
          open={!!(showCreateEnvelopeModal && selectedBox)}
          onClose={() => setShowCreateEnvelopeModal(false)}
          title={"Nuevo sobre"}
          width="max-w-md"
          footer={(showCreateEnvelopeModal && selectedBox) ? <>
  <button onClick={() => setShowCreateEnvelopeModal(false)} className={buttonClass("ghost")}>Cancelar</button>
                <button onClick={handleCreateEnvelope} disabled={saving} className={buttonClass("primary")}>
                  {saving ? "Creando..." : "Crear sobre"}
                </button>
          </> : undefined}
          >
          {(showCreateEnvelopeModal && selectedBox) && (
            <>
  <div className="">
                <p className="text-slate-900 font-medium mb-1">BOX-{selectedBox.code}{String(selectedBox.nextEnvelopeNumber || 1).padStart(3, "0")}</p>
                <p className="text-[13px] text-slate-500">Se creará un nuevo sobre para {selectedBox.name}</p>
              </div>
            </>
          )}
        </Modal>

        {/* Delete Envelope Confirm */}
              <Modal
          open={!!(showDeleteEnvelopeModal)}
          onClose={() => setShowDeleteEnvelopeModal(null)}
          title={"Eliminar sobre"}
          width="max-w-sm"
          footer={(showDeleteEnvelopeModal) ? <>
  <button onClick={() => setShowDeleteEnvelopeModal(null)} className={buttonClass("secondary")}>Cancelar</button>
                  <button onClick={() => handleDeleteEnvelope(showDeleteEnvelopeModal)} disabled={saving} className={buttonClass("danger")}>
                    {saving ? "Eliminando..." : "Eliminar"}
                  </button>
          </> : undefined}
          >
          {(showDeleteEnvelopeModal) && (
            <>
  <p className="text-[13px] text-slate-600">Se eliminará <strong>{showDeleteEnvelopeModal.displayNumber}</strong> y todos sus gastos.</p>
            </>
          )}
        </Modal>

        {/* Manual Expense Modal */}
              <Modal
          open={!!(showManualExpenseModal && selectedEnvelope)}
          onClose={() => setShowManualExpenseModal(false)}
          title={"Añadir gastos"}
          width="max-w-5xl"
          footer={(showManualExpenseModal && selectedEnvelope) ? <>
  <p className="text-[13px] text-slate-500">
                  {cardExpensesList.length > 0 && <>Total: <strong className="text-slate-900 tabular-nums">{fmt(cardExpensesList.reduce((s, e) => s + computeExpenseTotal(e).totalAmount, 0))} €</strong></>}
                </p>
                <div className="flex gap-3">
                  <button onClick={() => setShowManualExpenseModal(false)} className="px-4 py-2 text-slate-600 rounded-md text-[13px] font-medium hover:bg-slate-100">Cancelar</button>
                  <button onClick={handleAddManualExpense} disabled={manualExpenseSaving}
                    className={buttonClass("primary")}>
                    {manualExpenseSaving ? "Guardando..." : <><Check size={15} /> Guardar gastos</>}
                  </button>
                </div>
          </> : undefined}
          >
          {(showManualExpenseModal && selectedEnvelope) && (
            <>
              <p className="-mt-1 mb-3 text-[13px] text-slate-500">{selectedEnvelope.displayNumber} · {selectedBox?.name}</p>
  <div className="flex-1 overflow-y-auto space-y-6">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Gastos ({cardExpensesList.length})</p>
                    <button onClick={() => setCardExpensesList(prev => [...prev, createEmptyCardExpense()])}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium text-slate-700 hover:bg-slate-100 rounded-lg">
                      <Plus size={14} /> Nuevo gasto
                    </button>
                  </div>
                  <div className="space-y-4">
                    {cardExpensesList.map((exp, idx) => (
                      <div key={exp.id} className="p-4 border border-slate-200 rounded-md space-y-4">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Gasto {idx + 1}</span>
                          <div className="flex items-center gap-2">
                            {exp.file && (
                              <span className="flex items-center gap-1 text-xs text-emerald-600 bg-emerald-50 px-2 py-1 rounded-lg">
                                <Paperclip size={12} /> {exp.file.name.length > 20 ? exp.file.name.substring(0, 20) + "…" : exp.file.name}
                              </span>
                            )}
                            {cardExpensesList.length > 1 && (
                              <button aria-label="Eliminar" onClick={() => removeCardExpense(idx)} className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded"><Trash2 size={14} /></button>
                            )}
                          </div>
                        </div>
                        <div className="grid grid-cols-12 gap-3">
                          <div className="col-span-2 relative">
                            <label className="block text-xs font-medium text-slate-600 mb-1">Tipo</label>
                            <button type="button" onClick={(e) => {
                              if (showCardTypeDropdown === idx) { setShowCardTypeDropdown(null); return; }
                              const rect = e.currentTarget.getBoundingClientRect();
                              setCardTypeDropdownPos({ top: rect.bottom + 4, left: rect.left, width: rect.width });
                              setShowCardTypeDropdown(idx);
                            }}
                              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-[13px] flex items-center justify-between hover:border-slate-300">
                              <span className="flex items-center gap-1.5">
                                {exp.type === "ticket" ? <><Receipt size={13} className="text-amber-500" /> Ticket</> : <><FileText size={13} className="text-slate-500" /> Factura</>}
                              </span>
                              <ChevronDown size={13} className="text-slate-400" />
                            </button>
                            {showCardTypeDropdown === idx && cardTypeDropdownPos && (
                              <div className="fixed z-50 bg-white border border-slate-200 rounded-md shadow-lg overflow-hidden"
                                style={{ top: cardTypeDropdownPos.top, left: cardTypeDropdownPos.left, width: cardTypeDropdownPos.width }}>
                                <button type="button" onClick={() => { updateCardExpense(idx, "type", "ticket"); setShowCardTypeDropdown(null); }} className="w-full px-3 py-2 text-left text-[13px] hover:bg-slate-50 flex items-center gap-2"><Receipt size={13} className="text-amber-500" /> Ticket</button>
                                <button type="button" onClick={() => { updateCardExpense(idx, "type", "invoice"); setShowCardTypeDropdown(null); }} className="w-full px-3 py-2 text-left text-[13px] hover:bg-slate-50 flex items-center gap-2"><FileText size={13} className="text-slate-500" /> Factura</button>
                              </div>
                            )}
                          </div>
                          <div className="col-span-2">
                            <label className="block text-xs font-medium text-slate-600 mb-1">Fecha</label>
                            <input type="text" value={exp.date} onChange={e => updateCardExpense(idx, "date", e.target.value)} placeholder="DD/MM/YYYY"
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                          </div>
                          <div className="col-span-3">
                            <label className="block text-xs font-medium text-slate-600 mb-1">Proveedor *</label>
                            <input type="text" value={exp.supplier} onChange={e => updateCardExpense(idx, "supplier", e.target.value)} placeholder="Nombre del proveedor"
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                          </div>
                          <div className="col-span-2">
                            <label className="block text-xs font-medium text-slate-600 mb-1">CIF / NIF {exp.type === "invoice" && <span className="text-red-400">*</span>}</label>
                            <input type="text" value={exp.supplierTaxId} onChange={e => updateCardExpense(idx, "supplierTaxId", e.target.value)} placeholder="B12345678"
                              className={`w-full px-2.5 py-1.5 border rounded-lg text-[13px] font-mono focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900 ${exp.type === "invoice" && !exp.supplierTaxId.trim() ? "border-red-300 bg-red-50/30" : "border-slate-200"}`} />
                          </div>
                          <div className="col-span-2">
                            <label className="block text-xs font-medium text-slate-600 mb-1">{exp.type === "invoice" ? "Nº Factura" : "Referencia"}</label>
                            <input type="text" value={exp.supplierNumber} onChange={e => updateCardExpense(idx, "supplierNumber", e.target.value)}
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                          </div>
                          <div className="col-span-1">
                            <label className="block text-xs font-medium text-slate-600 mb-1">IRPF %</label>
                            <input type="number" value={exp.irpfRate} onChange={e => updateCardExpense(idx, "irpfRate", parseFloat(e.target.value) || 0)} step="1"
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] tabular-nums focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                          </div>
                          <div className="col-span-12">
                            <label className="block text-xs font-medium text-slate-600 mb-1">Descripción del gasto</label>
                            <input type="text" value={(exp as any).description ?? ""} onChange={e => updateCardExpense(idx, "description", e.target.value)} placeholder="Concepto del gasto"
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                          </div>
                          <div className="col-span-12">
                            <label className="block text-xs font-medium text-slate-600 mb-1">Documento</label>
                            <label className="w-full px-3 py-2 border border-dashed border-slate-300 rounded-lg text-[13px] flex items-center justify-center gap-2 cursor-pointer hover:border-slate-400 hover:bg-slate-50 transition-colors">
                              <Upload size={14} className="text-slate-400" />
                              <span className="text-slate-500">{exp.file ? "Cambiar" : "Subir"}</span>
                              <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="hidden"
                                onChange={e => { if (e.target.files?.[0]) updateCardExpense(idx, "file", e.target.files[0]); }} />
                            </label>
                          </div>
                        </div>
                        <div className="bg-slate-50 rounded-lg p-3">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-medium text-slate-500">Líneas de detalle ({exp.items.length})</span>
                            <button onClick={() => addCardItem(idx)} className="flex items-center gap-1 text-xs text-slate-700 hover:text-slate-900"><Plus size={12} /> Añadir línea</button>
                          </div>
                          <div className="space-y-2">
                            {exp.items.map((item, itemIdx) => (
                              <div key={item.id} className="grid grid-cols-12 gap-2 items-end">
                                <div className="col-span-6">
                                  {itemIdx === 0 && <label className="block text-xs font-medium text-slate-500 mb-1">Cuenta *</label>}
                                  <button type="button"
                                    onClick={(e) => {
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      setCardAccountSelectorPos({ top: rect.bottom + 4, left: rect.left });
                                      setEditingCardExpenseIndex(idx * 1000 + itemIdx);
                                      setShowCardAccountSelector(true);
                                      setCardAccountSearch("");
                                    }}
                                    className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-left text-xs flex items-center justify-between hover:border-slate-300 bg-white">
                                    {item.subAccountCode ? <span className="font-mono text-slate-700 truncate">{item.subAccountCode}</span> : <span className="text-slate-400">Cuenta</span>}
                                    <ChevronDown size={12} className="text-slate-400 flex-shrink-0" />
                                  </button>
                                </div>
                                <div className="col-span-3">
                                  {itemIdx === 0 && <label className="block text-xs font-medium text-slate-500 mb-1">Base *</label>}
                                  <input type="number" value={item.baseAmount || ""} onChange={e => updateCardItem(idx, itemIdx, "baseAmount", parseFloat(e.target.value) || 0)} step="0.01"
                                    className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs tabular-nums focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                                </div>
                                <div className="col-span-2">
                                  {itemIdx === 0 && <label className="block text-xs font-medium text-slate-500 mb-1">IVA %</label>}
                                  <input type="number" value={item.vatRate} onChange={e => updateCardItem(idx, itemIdx, "vatRate", parseFloat(e.target.value) || 0)} step="1"
                                    className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs tabular-nums focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                                </div>
                                <div className="col-span-1 flex justify-center">
                                  {exp.items.length > 1 && (
                                    <button aria-label="Eliminar" onClick={() => removeCardItem(idx, itemIdx)} className="p-1 text-red-400 hover:text-red-600 hover:bg-red-50 rounded"><Trash2 size={12} /></button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                        <div className="flex justify-end">
                          <div className="bg-slate-900 text-white px-4 py-2 rounded-lg text-[13px]">
                            <span className="text-slate-400">Total gasto:</span>
                            <span className="ml-2 tabular-nums font-semibold">{fmt(computeExpenseTotal(exp).totalAmount)} €</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </Modal>

        {/* Import Excel Modal */}
              <Modal
          open={!!(showImportModal && selectedEnvelope)}
          onClose={() => { setShowImportModal(false); setImportFile(null); setImportPreview([]); }}
          title={"Importar gastos"}
          width="max-w-3xl"
          footer={(showImportModal && selectedEnvelope) ? <>
  <span className="text-[13px] text-slate-500">
                  {importPreview.length > 0 && (() => {
                    const dupCount = importPreview.filter(exp => {
                      if (expenses.some(e => e.pleoReceiptId === exp.pleoReceiptId)) return true;
                      if (exp.type === "invoice" && exp.supplierTaxId && exp.supplierNumber)
                        return expenses.some(e => e.type === "invoice" && e.supplierTaxId === exp.supplierTaxId && e.supplierNumber === exp.supplierNumber);
                      return false;
                    }).length;
                    const newCount = importPreview.length - dupCount;
                    return <><strong className="text-slate-900">{newCount}</strong> nuevos{dupCount > 0 && <> · <strong className="text-amber-600">{dupCount} duplicado{dupCount > 1 ? "s" : ""}</strong> (se omitirán)</>}</>;
                  })()}
                </span>
                <div className="flex gap-3">
                  <button onClick={() => { setShowImportModal(false); setImportFile(null); setImportPreview([]); }} className="px-4 py-2 text-slate-600 rounded-md text-[13px] font-medium hover:bg-slate-100">Cancelar</button>
                  <button onClick={handleImportExpenses} disabled={importing || importPreview.length === 0}
                    className={buttonClass("primary")}>
                    {importing ? "Importando..." : `Importar ${importPreview.length - importPreview.filter(exp => expenses.some(e => e.pleoReceiptId === exp.pleoReceiptId)).length} gastos`}
                  </button>
                </div>
          </> : undefined}
          >
          {(showImportModal && selectedEnvelope) && (
            <>
              <p className="-mt-1 mb-3 text-[13px] text-slate-500">Sube el Excel de gastos de tarjeta</p>
  <div className="flex-1 overflow-y-auto">
                {!importFile ? (
                  <div
                    onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={e => { e.preventDefault(); setIsDragging(false); const f = e.dataTransfer.files[0]; if (f?.name.endsWith(".xlsx")) handleFileSelect(f); }}
                    className={`border-2 border-dashed rounded-lg p-12 text-center transition-colors ${isDragging ? "border-slate-400 bg-[#F7F7F8]" : "border-slate-200"}`}>
                    <Upload size={40} className="text-slate-300 mx-auto mb-4" />
                    <p className="text-slate-600 mb-2">Arrastra el archivo Excel aquí</p>
                    <p className="text-[13px] text-slate-400 mb-4">o</p>
                    <label className="inline-flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-700 rounded-md text-[13px] font-medium cursor-pointer">
                      <FileSpreadsheet size={16} /> Seleccionar archivo
                      <input type="file" accept=".xlsx" onChange={e => { const f = e.target.files?.[0]; if (f) handleFileSelect(f); }} className="hidden" />
                    </label>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-md mb-4">
                      <FileSpreadsheet size={20} className="text-emerald-500" />
                      <div className="flex-1">
                        <p className="text-[13px] font-medium text-slate-900">{importFile.name}</p>
                        <p className="text-xs text-slate-500">{importPreview.length} gastos detectados</p>
                      </div>
                      <button aria-label="Cerrar" onClick={() => { setImportFile(null); setImportPreview([]); }} className="p-1.5 text-slate-400 hover:bg-slate-200 rounded"><X size={16} /></button>
                    </div>
                    {importPreview.length > 0 && (
                      <div className="border border-slate-200 rounded-md overflow-hidden">
                        <table className="tbl w-full text-[13px]">
                          <thead className="bg-slate-50 border-b border-slate-200">
                            <tr>
                              <th className="text-left px-3 py-2 font-medium text-slate-600 w-[80px]">Tipo</th>
                              <th className="text-left px-3 py-2 font-medium text-slate-600">Proveedor</th>
                              <th className="text-left px-3 py-2 font-medium text-slate-600">Cuenta · IVA</th>
                              <th className="text-right px-3 py-2 font-medium text-slate-600 w-[90px]">Base</th>
                              <th className="text-right px-3 py-2 font-medium text-slate-600 w-[90px]">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {importPreview.slice(0, 15).map((exp, i) => {
                              const dupById  = expenses.some(e => e.pleoReceiptId === exp.pleoReceiptId);
                              const invKey   = exp.type === "invoice" && exp.supplierTaxId && exp.supplierNumber ? `${exp.supplierTaxId}||${exp.supplierNumber}` : null;
                              const dupByInv = !!invKey && expenses.some(e => e.type === "invoice" && e.supplierTaxId === exp.supplierTaxId && e.supplierNumber === exp.supplierNumber);
                              const isDup    = dupById || dupByInv;
                              const dupReason = dupById ? "ID Pleo ya importado" : dupByInv ? "Factura ya existe (mismo CIF + Nº)" : "";
                              const knownSupplier = cardSuppliers.find(s => s.taxId === exp.supplierTaxId);
                              const displaySupplier = knownSupplier ? knownSupplier.name : capitalizeSupplierName(exp.supplier);
                              return (
                                <tr key={i} className={`align-top ${isDup ? "bg-amber-50/60" : "hover:bg-slate-50"}`}>
                                  <td className="px-3 py-2.5">
                                    <div className="flex items-center gap-1.5">
                                      {isDup && <AlertTriangle size={12} className="text-amber-500 flex-shrink-0" />}
                                      {exp.type === "ticket" ? <Receipt size={13} className="text-amber-500 flex-shrink-0" /> : <FileText size={13} className="text-slate-500 flex-shrink-0" />}
                                      <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${exp.type === "ticket" ? "bg-amber-100 text-amber-700" : "bg-[#F1F1F3] text-slate-900"}`}>{exp.type === "ticket" ? "Ticket" : "Factura"}</span>
                                    </div>
                                    <p className="text-xs text-slate-400 mt-1">{exp.date}</p>
                                    {isDup && <p className="text-xs text-amber-600 font-medium mt-0.5">{dupReason} — se omitirá</p>}
                                  </td>
                                  <td className="px-3 py-2.5">
                                    <p className={`font-medium truncate max-w-[200px] ${isDup ? "text-slate-400 line-through" : "text-slate-900"}`}>{displaySupplier}</p>
                                    {exp.supplierTaxId && <p className="text-xs font-mono text-slate-400">{exp.supplierTaxId}</p>}
                                  </td>
                                  <td className="px-3 py-2.5">
                                    {exp.items.map((item: any, j: number) => (
                                      <div key={j} className={`flex items-center gap-2 ${j > 0 ? "mt-0.5" : ""}`}>
                                        <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                                          {item.subAccountCode || exp.subAccountCode || "—"}
                                        </span>
                                        <span className="text-xs text-slate-500">{item.vatRate}% · {fmt(item.vatAmount)} €</span>
                                      </div>
                                    ))}
                                  </td>
                                  <td className={`px-3 py-2.5 text-right tabular-nums ${isDup ? "text-slate-400" : "text-slate-700"}`}>{fmt(exp.baseAmount)}</td>
                                  <td className={`px-3 py-2.5 text-right tabular-nums font-semibold ${isDup ? "text-slate-400" : "text-slate-900"}`}>{fmt(exp.totalAmount)} €</td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot className="bg-slate-50 border-t border-slate-200">
                            <tr>
                              <td colSpan={3} className="px-3 py-2 text-right text-xs font-semibold text-slate-500">TOTAL</td>
                              <td className="px-3 py-2 text-right tabular-nums font-semibold text-slate-700">{fmt(importPreview.reduce((s: number, e: any) => s + e.baseAmount, 0))}</td>
                              <td className="px-3 py-2 text-right tabular-nums font-bold text-slate-900">{fmt(importPreview.reduce((s: number, e: any) => s + e.totalAmount, 0))} €</td>
                            </tr>
                          </tfoot>
                        </table>
                        {importPreview.length > 15 && (
                          <div className="px-3 py-2 bg-slate-50 text-xs text-slate-500 text-center border-t border-slate-100">
                            +{importPreview.length - 15} gastos más no mostrados
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </Modal>

        {/* Receipt Import Modal */}
        {showReceiptImportModal && selectedEnvelope && (() => {
          const envelopeExps = expenses.filter(e => e.envelopeId === selectedEnvelope.id);
          const fileMatches = receiptFiles.map(file => {
            const nameNoExt = file.name.replace(/\.[^.]+$/, "");
            const expense = envelopeExps.find(e => e.pleoReceiptId && nameNoExt.includes(String(e.pleoReceiptId)));
            return { file, expense: expense ?? null };
          });
          const matched   = fileMatches.filter(m => m.expense).length;
          const unmatched = fileMatches.filter(m => !m.expense).length;
          const coveredIds = new Set(fileMatches.filter(m => m.expense).map(m => m.expense!.id));
          const missingDocs = envelopeExps.filter(e => !e.documentUrl && !coveredIds.has(e.id));
          return (
            <Modal open onClose={() => { setShowReceiptImportModal(false); setReceiptFiles([]); }} title={"Importar recibos"} width="max-w-xl" footer={<>
  <p className="text-xs text-slate-400">{envelopeExps.filter(e => !e.documentUrl).length} gastos sin documento</p>
                  <div className="flex gap-3">
                    <button onClick={() => { setShowReceiptImportModal(false); setReceiptFiles([]); }} className={buttonClass("ghost")}>Cancelar</button>
                    <button onClick={handleImportReceipts} disabled={uploadingReceipts || matched === 0}
                      className={buttonClass("primary")}>
                      {uploadingReceipts ? <><RotateCcw size={14} className="animate-spin" /> Subiendo...</> : <><Upload size={14} /> Vincular {matched} recibo{matched !== 1 ? "s" : ""}</>}
                    </button>
                  </div>
  </>}>
  <p className="-mt-1 mb-3 text-[13px] text-slate-500">Los archivos se emparejan por el ID Pleo en el nombre</p>
  <div className="flex-1 overflow-y-auto space-y-4">
                  <label className={`flex flex-col items-center justify-center gap-2 w-full py-8 border-2 border-dashed rounded-md cursor-pointer transition-colors ${receiptFiles.length > 0 ? "border-slate-200 bg-[#F7F7F8]" : "border-slate-300 hover:border-slate-400 hover:bg-slate-50"}`}>
                    <FileText size={28} className={receiptFiles.length > 0 ? "text-slate-400" : "text-slate-300"} />
                    <div className="text-center">
                      <p className="text-[13px] font-medium text-slate-700">{receiptFiles.length > 0 ? `${receiptFiles.length} archivo${receiptFiles.length > 1 ? "s" : ""} seleccionado${receiptFiles.length > 1 ? "s" : ""}` : "Selecciona facturas y tickets"}</p>
                      <p className="text-xs text-slate-400 mt-0.5">PDF, JPG, PNG · varios archivos a la vez</p>
                    </div>
                    <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp" className="hidden"
                      onChange={e => setReceiptFiles(Array.from(e.target.files ?? []))} />
                  </label>
                  {receiptFiles.length > 0 && (
                    <>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-full text-xs font-medium text-emerald-700">
                          <Check size={12} /> {matched} emparejado{matched !== 1 ? "s" : ""}
                        </span>
                        {unmatched > 0 && (
                          <span className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-full text-xs font-medium text-amber-700">
                            <AlertTriangle size={12} /> {unmatched} sin emparejar
                          </span>
                        )}
                      </div>
                      <div className="border border-slate-200 rounded-md overflow-hidden divide-y divide-slate-100">
                        {fileMatches.map(({ file, expense: exp }, i) => (
                          <div key={i} className={`flex items-center gap-3 px-4 py-2.5 ${exp ? "" : "bg-amber-50/40"}`}>
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${exp ? "bg-emerald-50" : "bg-amber-50"}`}>
                              {exp ? <Check size={13} className="text-emerald-500" /> : <AlertTriangle size={13} className="text-amber-400" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs tabular-nums text-slate-700 truncate">{file.name}</p>
                              {exp ? <p className="text-xs text-emerald-600 mt-0.5">{exp.displayNumber} · {exp.supplier}</p>
                                : <p className="text-xs text-amber-500 mt-0.5">No se encontró ningún gasto con este ID</p>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
  </Modal>
          );
        })()}
    </>
  );
}
