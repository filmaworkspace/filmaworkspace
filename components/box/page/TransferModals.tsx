"use client";
// Modales de transferencias y selectores de cuenta.
import { Modal, buttonClass } from "@/components/ds";
import { AnchoredPanel } from "@/components/ds";
import { ref } from "firebase/storage";
import { Banknote, ChevronDown, Paperclip, Plus, Scale, Trash2, Upload } from "lucide-react";
import { type Envelope, formatIban, validateIban } from "./types";
import { useBox } from "./context";

export function TransferModals() {
  const {
    saving,
    departments,
    subAccounts,
    nextTransferNumber,
    cardSuppliers,
    showCardAccountSelector,
    setShowCardAccountSelector,
    cardAccountSearch,
    setCardAccountSearch,
    cardAccountSelectorPos,
    editingCardExpenseIndex,
    setEditingCardExpenseIndex,
    selectedTransferEnvelope,
    showCreateTransferEnvelopeModal,
    setShowCreateTransferEnvelopeModal,
    showDeleteTransferEnvelopeModal,
    setShowDeleteTransferEnvelopeModal,
    showAddExpenseModal,
    setShowAddExpenseModal,
    showSettleModal,
    setShowSettleModal,
    showAddAdvanceModal,
    setShowAddAdvanceModal,
    advanceForm,
    setAdvanceForm,
    addingAdvance,
    transferEnvelopeForm,
    setTransferEnvelopeForm,
    expensesList,
    setExpensesList,
    settleForm,
    setSettleForm,
    showExpenseDepartmentDropdown,
    setShowExpenseDepartmentDropdown,
    showAccountSelector,
    setShowAccountSelector,
    accountSearchTerm,
    setAccountSearchTerm,
    accountSelectorPos,
    setAccountSelectorPos,
    editingExpenseIndex,
    setEditingExpenseIndex,
    showTypeDropdown,
    setShowTypeDropdown,
    typeDropdownPos,
    setTypeDropdownPos,
    showExpenseSupplierDropdown,
    setShowExpenseSupplierDropdown,
    expenseSupplierDropdownPos,
    setExpenseSupplierDropdownPos,
    expenseDepartmentDropdownRef,
    accountSelectorRef,
    fmt,
    updateCardItem,
    handleCreateTransferEnvelope,
    handleAddAdvance,
    handleDeleteTransferEnvelope,
    computeExpenseTotal,
    createEmptyExpense,
    updateExpenseInList,
    updateExpenseItem,
    addItemToExpense,
    removeItemFromExpense,
    removeExpenseFromList,
    handleAddAllExpenses,
    getTotalAdvance,
    getSettlementPreview,
    handleSettleEnvelope,
  } = useBox();
  return (
    <>
        {/* Create Transfer Envelope Modal */}
              <Modal
          open={!!(showCreateTransferEnvelopeModal)}
          onClose={() => setShowCreateTransferEnvelopeModal(false)}
          title={"Nuevo sobre de transferencias"}
          width="max-w-lg"
          footer={(showCreateTransferEnvelopeModal) ? <>
  <button onClick={() => setShowCreateTransferEnvelopeModal(false)} className={buttonClass("ghost")}>Cancelar</button>
                <button onClick={handleCreateTransferEnvelope} disabled={saving || !transferEnvelopeForm.personName.trim()}
                  className={buttonClass("primary")}>
                  {saving ? "Creando..." : "Crear sobre"}
                </button>
          </> : undefined}
          >
          {(showCreateTransferEnvelopeModal) && (
            <>
  <div className="flex-1 space-y-5 overflow-visible">
                <div className="p-3 bg-slate-50 rounded-md text-center">
                  <p className="text-slate-900 font-medium">PC-{String(nextTransferNumber).padStart(3, "0")}</p>
                </div>

                {/* Persona */}
                <div className="p-4 bg-slate-50 rounded-md space-y-3">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Persona</p>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-600">Nombre *</label>
                    <input type="text" value={transferEnvelopeForm.personName}
                      onChange={e => setTransferEnvelopeForm({ ...transferEnvelopeForm, personName: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900 bg-white text-[13px]" />
                  </div>
                  <div ref={expenseDepartmentDropdownRef} className="relative">
                    <label className="mb-1.5 block text-xs font-medium text-slate-600">Departamento</label>
                    <button type="button" onClick={() => setShowExpenseDepartmentDropdown(!showExpenseDepartmentDropdown)}
                      className="w-full px-4 py-1.5 border border-slate-200 rounded-md text-left flex items-center justify-between bg-white hover:border-slate-300 text-[13px]">
                      <span className={transferEnvelopeForm.personDepartment ? "text-slate-900" : "text-slate-400"}>{transferEnvelopeForm.personDepartment || "Seleccionar"}</span>
                      <ChevronDown size={16} className="text-slate-400" />
                    </button>
                    {showExpenseDepartmentDropdown && (
                      <AnchoredPanel className="bg-white border border-slate-200 rounded-md shadow-lg py-1 max-h-48 overflow-y-auto" match="width">
                        <button type="button" onClick={() => { setTransferEnvelopeForm({ ...transferEnvelopeForm, personDepartment: "" }); setShowExpenseDepartmentDropdown(false); }}
                          className="w-full px-4 py-2 text-left text-[13px] text-slate-400 hover:bg-slate-50">Sin departamento</button>
                        {departments.map(d => (
                          <button key={d} type="button" onClick={() => { setTransferEnvelopeForm({ ...transferEnvelopeForm, personDepartment: d }); setShowExpenseDepartmentDropdown(false); }}
                            className="w-full px-4 py-2 text-left text-[13px] hover:bg-slate-50">{d}</button>
                        ))}
                      </AnchoredPanel>
                    )}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Notas</label>
                  <textarea value={transferEnvelopeForm.notes}
                    onChange={e => setTransferEnvelopeForm({ ...transferEnvelopeForm, notes: e.target.value })}
                    rows={2} placeholder="Observaciones"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900 resize-none text-[13px]" />
                </div>
              </div>
            </>
          )}
        </Modal>

        {/* Delete Transfer Envelope Confirm */}
              <Modal
          open={!!(showDeleteTransferEnvelopeModal)}
          onClose={() => setShowDeleteTransferEnvelopeModal(null)}
          title={"Eliminar sobre"}
          width="max-w-sm"
          footer={(showDeleteTransferEnvelopeModal) ? <>
  <button onClick={() => setShowDeleteTransferEnvelopeModal(null)} className={buttonClass("secondary")}>Cancelar</button>
                  <button onClick={() => handleDeleteTransferEnvelope(showDeleteTransferEnvelopeModal)} disabled={saving} className={buttonClass("danger")}>
                    {saving ? "Eliminando..." : "Eliminar"}
                  </button>
          </> : undefined}
          >
          {(showDeleteTransferEnvelopeModal) && (
            <>
  <p className="text-[13px] text-slate-600">Se eliminará <strong>{showDeleteTransferEnvelopeModal.displayNumber}</strong> y todos sus gastos.</p>
            </>
          )}
        </Modal>

        {/* Add Transfer Expense Modal */}
              <Modal
          open={!!(showAddExpenseModal && selectedTransferEnvelope)}
          onClose={() => setShowAddExpenseModal(false)}
          title={"Añadir gastos"}
          width="max-w-5xl"
          footer={(showAddExpenseModal && selectedTransferEnvelope) ? <>
  <div className="text-[13px] text-slate-500">
                  Total: <strong className="text-slate-900 tabular-nums">{fmt(expensesList.reduce((sum, exp) => sum + computeExpenseTotal(exp).totalAmount, 0))} €</strong>
                </div>
                <div className="flex gap-3">
                  <button onClick={() => setShowAddExpenseModal(false)} className={buttonClass("ghost")}>Cancelar</button>
                  <button onClick={handleAddAllExpenses}
                    disabled={saving || expensesList.filter(e => e.supplier.trim() && e.items.some(item => item.baseAmount > 0 && item.subAccountCode)).length === 0}
                    className={buttonClass("primary")}>
                    {saving ? "Guardando..." : `Añadir ${expensesList.filter(e => e.supplier.trim() && e.items.some(item => item.baseAmount > 0 && item.subAccountCode)).length} gasto${expensesList.filter(e => e.supplier.trim() && e.items.some(item => item.baseAmount > 0 && item.subAccountCode)).length !== 1 ? "s" : ""}`}
                  </button>
                </div>
          </> : undefined}
          >
          {(showAddExpenseModal && selectedTransferEnvelope) && (
            <>
              <p className="-mt-1 mb-3 text-[13px] text-slate-500">Contra el sobre de {selectedTransferEnvelope.personName}</p>
  <div className="flex-1 overflow-y-auto space-y-6">
                {/* Gastos */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Gastos ({expensesList.length})</p>
                    <button onClick={() => setExpensesList([...expensesList, createEmptyExpense()])}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium text-slate-700 hover:bg-slate-100 rounded-lg">
                      <Plus size={14} /> Nuevo gasto
                    </button>
                  </div>
                  <div className="space-y-4">
                    {expensesList.map((exp, idx) => (
                      <div key={exp.id} className="p-4 border border-slate-200 rounded-md space-y-4">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Gasto {idx + 1}</span>
                          <div className="flex items-center gap-2">
                            {exp.file && <span className="flex items-center gap-1 text-xs text-emerald-600 bg-emerald-50 px-2 py-1 rounded-lg"><Paperclip size={12} /> {exp.file.name.substring(0, 20)}...</span>}
                            {expensesList.length > 1 && <button aria-label="Eliminar" onClick={() => removeExpenseFromList(idx)} className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded"><Trash2 size={14} /></button>}
                          </div>
                        </div>
                        <div className="grid grid-cols-12 gap-3">
                          <div className="col-span-3 relative">
                            <label className="block text-xs font-medium text-slate-600 mb-1">Tipo</label>
                            <button type="button" onClick={(e) => {
                              if (showTypeDropdown === idx) { setShowTypeDropdown(null); return; }
                              const rect = e.currentTarget.getBoundingClientRect();
                              setTypeDropdownPos({ top: rect.bottom + 4, left: rect.left, width: rect.width });
                              setShowTypeDropdown(idx);
                            }}
                              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-left text-[13px] flex items-center justify-between hover:border-slate-300">
                              <span className="text-slate-900">{exp.type === "ticket" ? "Ticket" : "Factura"}</span>
                              <ChevronDown size={14} className="text-slate-400" />
                            </button>
                            {showTypeDropdown === idx && typeDropdownPos && (
                              <div className="fixed z-50 bg-white border border-slate-200 rounded-lg shadow-lg py-1"
                                style={{ top: typeDropdownPos.top, left: typeDropdownPos.left, width: typeDropdownPos.width }}>
                                <button type="button" onClick={() => { updateExpenseInList(idx, "type", "ticket"); setShowTypeDropdown(null); }} className="w-full px-3 py-2 text-left text-[13px] hover:bg-slate-50">Ticket</button>
                                <button type="button" onClick={() => { updateExpenseInList(idx, "type", "invoice"); setShowTypeDropdown(null); }} className="w-full px-3 py-2 text-left text-[13px] hover:bg-slate-50">Factura</button>
                              </div>
                            )}
                          </div>
                          <div className="col-span-3">
                            <label className="block text-xs font-medium text-slate-600 mb-1">Fecha</label>
                            <input type="text" value={exp.date} onChange={e => updateExpenseInList(idx, "date", e.target.value)} placeholder="DD/MM/YYYY"
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                          </div>
                          <div className="col-span-3">
                            <label className="block text-xs font-medium text-slate-600 mb-1">IRPF %</label>
                            <input type="number" value={exp.irpfRate} onChange={e => updateExpenseInList(idx, "irpfRate", parseFloat(e.target.value) || 0)} step="1"
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900 tabular-nums" />
                          </div>
                          <div className="col-span-3">
                            <label className="block text-xs font-medium text-slate-600 mb-1">Documento</label>
                            <label className="w-full px-3 py-2 border border-dashed border-slate-300 rounded-lg text-[13px] flex items-center justify-center gap-2 cursor-pointer hover:border-slate-400 hover:bg-slate-50">
                              <Upload size={14} className="text-slate-400" />
                              <span className="text-slate-500">{exp.file ? "Cambiar" : "Subir"}</span>
                              <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden"
                                onChange={e => { if (e.target.files?.[0]) updateExpenseInList(idx, "file", e.target.files[0]); }} />
                            </label>
                          </div>
                          <div className="col-span-8 relative">
                            <label className="block text-xs font-medium text-slate-600 mb-1">Proveedor (empresa de la factura/ticket) *</label>
                            <input type="text" value={exp.supplier}
                              onChange={e => { updateExpenseInList(idx, "supplier", e.target.value); setShowExpenseSupplierDropdown(idx); }}
                              onFocus={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                setExpenseSupplierDropdownPos({ top: rect.bottom + 4, left: rect.left, width: rect.width });
                                setShowExpenseSupplierDropdown(idx);
                              }}
                              placeholder="Nombre del proveedor"
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                            {showExpenseSupplierDropdown === idx && expenseSupplierDropdownPos && (() => {
                              const filtered = cardSuppliers.filter(s =>
                                s.name.toLowerCase().includes(exp.supplier.toLowerCase()) || s.taxId.includes(exp.supplier)
                              );
                              if (filtered.length === 0) return null;
                              return (
                                <div className="fixed z-50 bg-white border border-slate-200 rounded-lg shadow-lg py-1 max-h-40 overflow-y-auto"
                                  style={{ top: expenseSupplierDropdownPos.top, left: expenseSupplierDropdownPos.left, width: expenseSupplierDropdownPos.width }}>
                                  {filtered.slice(0, 8).map(s => (
                                    <button key={s.taxId} type="button"
                                      onClick={() => {
                                        setExpensesList(prev => prev.map((e2, i2) => i2 === idx ? { ...e2, supplier: s.name, supplierTaxId: s.taxId } : e2));
                                        setShowExpenseSupplierDropdown(null);
                                      }}
                                      className="w-full px-3 py-2 text-left text-[13px] hover:bg-slate-50 flex items-center justify-between">
                                      <span className="text-slate-900">{s.name}</span>
                                      <span className="text-xs text-slate-400">{s.taxId}</span>
                                    </button>
                                  ))}
                                </div>
                              );
                            })()}
                          </div>
                          <div className="col-span-4">
                            <label className="block text-xs font-medium text-slate-600 mb-1">CIF / NIF</label>
                            <input type="text" value={exp.supplierTaxId} onChange={e => updateExpenseInList(idx, "supplierTaxId", e.target.value)}
                              placeholder="B12345678"
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                          </div>
                        </div>
                        <input type="text" value={(exp as any).description ?? ""} onChange={e => updateExpenseInList(idx, "description", e.target.value)} placeholder="Descripción del gasto"
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900" />
                        <div className="bg-slate-50 rounded-lg p-3">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-medium text-slate-500">Líneas de detalle ({exp.items.length})</span>
                            <button onClick={() => addItemToExpense(idx)} className="flex items-center gap-1 text-xs text-slate-700 hover:text-slate-900"><Plus size={12} /> Añadir línea</button>
                          </div>
                          <div className="space-y-2">
                            {exp.items.map((item, itemIdx) => (
                              <div key={item.id} className="grid grid-cols-12 gap-2 items-end">
                                <div className="col-span-6">
                                  {itemIdx === 0 && <label className="block text-xs font-medium text-slate-500 mb-1">Cuenta *</label>}
                                  <button type="button"
                                    onClick={(e) => {
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      setAccountSelectorPos({ top: rect.bottom + 4, left: rect.left });
                                      setEditingExpenseIndex(idx * 1000 + itemIdx);
                                      setShowAccountSelector(true);
                                      setAccountSearchTerm("");
                                    }}
                                    className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-left text-xs flex items-center justify-between hover:border-slate-300 bg-white">
                                    {item.subAccountCode ? <span className="font-mono text-slate-700 truncate">{item.subAccountCode}</span> : <span className="text-slate-400">Cuenta</span>}
                                    <ChevronDown size={12} className="text-slate-400 flex-shrink-0" />
                                  </button>
                                </div>
                                <div className="col-span-3">
                                  {itemIdx === 0 && <label className="block text-xs font-medium text-slate-500 mb-1">Base *</label>}
                                  <input type="number" value={item.baseAmount || ""} onChange={e => updateExpenseItem(idx, itemIdx, "baseAmount", parseFloat(e.target.value) || 0)} step="0.01"
                                    className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900 tabular-nums" />
                                </div>
                                <div className="col-span-2">
                                  {itemIdx === 0 && <label className="block text-xs font-medium text-slate-500 mb-1">IVA %</label>}
                                  <input type="number" value={item.vatRate} onChange={e => updateExpenseItem(idx, itemIdx, "vatRate", parseFloat(e.target.value) || 0)} step="1"
                                    className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900 tabular-nums" />
                                </div>
                                <div className="col-span-1 flex justify-center">
                                  {exp.items.length > 1 && <button aria-label="Eliminar" onClick={() => removeItemFromExpense(idx, itemIdx)} className="p-1 text-red-400 hover:text-red-600 hover:bg-red-50 rounded"><Trash2 size={12} /></button>}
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

        {/* Mark Transferred Modal */}
        {showSettleModal && selectedTransferEnvelope && (() => {
          const preview = getSettlementPreview(selectedTransferEnvelope);
          return (
            <Modal open onClose={() => setShowSettleModal(false)} title={"Liquidación"} width="max-w-md" footer={<>
  <button onClick={() => setShowSettleModal(false)} className={buttonClass("ghost")}>Cancelar</button>
                  <button onClick={handleSettleEnvelope} disabled={saving || (preview.direction !== "none" && !settleForm.proofFile)}
                    className={buttonClass("primary")}>
                    <Scale size={14} /> {saving ? "Liquidando..." : "Confirmar liquidación"}
                  </button>
  </>}>
  <div className="space-y-4">
                  <div className="p-4 bg-slate-50 rounded-md space-y-1.5 text-[13px]">
                    <div className="flex justify-between"><span className="text-slate-500">Anticipo{selectedTransferEnvelope.advances.length > 1 ? "s" : ""}</span><span className="tabular-nums text-slate-900">{fmt(getTotalAdvance(selectedTransferEnvelope))} €</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Total gastos</span><span className="tabular-nums text-slate-900">{fmt(selectedTransferEnvelope.totalAmount)} €</span></div>
                    <div className="border-t border-slate-200 my-1.5" />
                    <div className="flex justify-between">
                      <span className="text-slate-700 font-medium">{preview.direction === "none" ? "Resultado" : preview.label}</span>
                      <span className={`tabular-nums font-bold ${preview.direction === "none" ? "text-slate-500" : "text-slate-900"}`}>
                        {preview.direction === "none" ? "0,00 €" : `${fmt(preview.diff)} €`}
                      </span>
                    </div>
                  </div>
                  {preview.direction !== "none" && (
                    <>
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-600">Extracto del banco *</label>
                        <label className="flex items-center gap-2 px-4 py-1.5 border border-dashed border-slate-300 rounded-md bg-white cursor-pointer hover:border-slate-400 text-[13px] text-slate-500">
                          <Upload size={15} />
                          {settleForm.proofFile ? settleForm.proofFile.name : "Subir fichero"}
                          <input type="file" className="hidden" onChange={e => setSettleForm({ ...settleForm, proofFile: e.target.files?.[0] || null })} />
                        </label>
                      </div>
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-600">Referencia (opcional)</label>
                        <input type="text" value={settleForm.reference} onChange={e => setSettleForm({ ...settleForm, reference: e.target.value })} placeholder="2024-PC-001"
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900 tabular-nums text-[13px]" />
                      </div>
                    </>
                  )}
                </div>
  </Modal>
          );
        })()}

        {/* Add Advance Modal */}
              <Modal
          open={!!(showAddAdvanceModal && selectedTransferEnvelope)}
          onClose={() => setShowAddAdvanceModal(false)}
          title={"Añadir anticipo"}
          width="max-w-md"
          footer={(showAddAdvanceModal && selectedTransferEnvelope) ? <>
  <button onClick={() => setShowAddAdvanceModal(false)} className={buttonClass("ghost")}>Cancelar</button>
                <button onClick={handleAddAdvance} disabled={addingAdvance}
                  className={buttonClass("primary")}>
                  <Banknote size={14} /> {addingAdvance ? "Añadiendo..." : "Añadir anticipo"}
                </button>
          </> : undefined}
          >
          {(showAddAdvanceModal && selectedTransferEnvelope) && (
            <>
              <p className="-mt-1 mb-3 text-[13px] text-slate-500">{selectedTransferEnvelope.advances.length > 0
                      ? `Ya hay ${fmt(getTotalAdvance(selectedTransferEnvelope))} € anticipados en este sobre`
                      : `Sobre ${selectedTransferEnvelope.displayNumber} · ${selectedTransferEnvelope.personName}`}</p>
  <div className="space-y-4">
                {/* Las transferencias siempre se hacen por banco: el efectivo va por
                    las cajas de Efectivo (Petty Cash), que funcionan aparte. */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Importe transferido *</label>
                  <input type="number" min="0" step="0.01" value={advanceForm.amount}
                    onChange={e => setAdvanceForm({ ...advanceForm, amount: e.target.value, method: "bank" })}
                    placeholder="500,00"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900 tabular-nums text-[13px]" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Fecha</label>
                  <input type="date" value={advanceForm.date}
                    onChange={e => setAdvanceForm({ ...advanceForm, date: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:outline-none focus:ring-4 focus:ring-slate-900/10 focus:border-slate-900 text-[13px]" />
                </div>
                {(
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-600">IBAN de {selectedTransferEnvelope.personName} (opcional)</label>
                    <input type="text" value={advanceForm.iban}
                      onChange={e => setAdvanceForm({ ...advanceForm, iban: formatIban(e.target.value) })}
                      placeholder="ES00 0000 0000 0000 0000 0000"
                      className={`w-full px-2.5 py-1.5 border rounded-md focus:outline-none focus:ring-4 font-mono text-xs whitespace-nowrap transition-colors ${
                        advanceForm.iban && !validateIban(advanceForm.iban) ? "border-red-300 focus:ring-red-400"
                          : advanceForm.iban && validateIban(advanceForm.iban) ? "border-emerald-300 focus:ring-emerald-400"
                          : "border-slate-200 focus:ring-slate-900/10 focus:border-slate-900"
                      }`} />
                  </div>
                )}
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">
                    Comprobante de transferencia *
                  </label>
                  <label className="flex items-center gap-2 px-4 py-1.5 border border-dashed border-slate-300 rounded-md cursor-pointer hover:border-slate-400 text-[13px] text-slate-500">
                    <Upload size={15} />
                    {advanceForm.proofFile ? advanceForm.proofFile.name : "Subir fichero"}
                    <input type="file" className="hidden" onChange={e => setAdvanceForm({ ...advanceForm, proofFile: e.target.files?.[0] || null })} />
                  </label>
                </div>
              </div>
            </>
          )}
        </Modal>

        {/* Account Selector (Transfer modal) */}
        {showAccountSelector && accountSelectorPos && editingExpenseIndex !== null && (
          <>
            <div className="fixed inset-0 z-[60]" onClick={() => { setShowAccountSelector(false); setEditingExpenseIndex(null); }} />
            <div ref={accountSelectorRef}
              className="fixed z-[70] w-80 bg-white border border-slate-200 rounded-md shadow-xl"
              style={{ top: Math.min(accountSelectorPos.top, window.innerHeight - 300), left: accountSelectorPos.left }}>
              <div className="p-2 border-b border-slate-100">
                <input type="text" value={accountSearchTerm} onChange={e => setAccountSearchTerm(e.target.value)} placeholder="Buscar cuenta"
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-1 focus:ring-slate-900/10 focus:border-slate-900" autoFocus />
              </div>
              <div className="max-h-64 overflow-y-auto">
                {subAccounts
                  .filter(sa => !accountSearchTerm || sa.code.toLowerCase().includes(accountSearchTerm.toLowerCase()) || sa.description.toLowerCase().includes(accountSearchTerm.toLowerCase()))
                  .slice(0, 50)
                  .map(sa => (
                    <button key={sa.id} type="button"
                      onClick={() => {
                        const expIndex = Math.floor(editingExpenseIndex / 1000);
                        const itemIndex = editingExpenseIndex % 1000;
                        if (editingExpenseIndex >= 1000) {
                          updateExpenseItem(expIndex, itemIndex, "subAccountCode", sa.code);
                          updateExpenseItem(expIndex, itemIndex, "subAccountDescription", sa.description);
                        } else {
                          setExpensesList(prev => prev.map((exp, i) =>
                            i === editingExpenseIndex
                              ? { ...exp, items: exp.items.map((item, j) => j === 0 ? { ...item, subAccountCode: sa.code, subAccountDescription: sa.description } : item) }
                              : exp
                          ));
                        }
                        setShowAccountSelector(false);
                        setEditingExpenseIndex(null);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2 border-b border-slate-50 last:border-0">
                      <span className="font-mono text-xs text-slate-600 w-16 flex-shrink-0">{sa.code}</span>
                      <span className="text-[13px] text-slate-700 truncate">{sa.description}</span>
                    </button>
                  ))}
                {subAccounts.filter(sa => !accountSearchTerm || sa.code.toLowerCase().includes(accountSearchTerm.toLowerCase()) || sa.description.toLowerCase().includes(accountSearchTerm.toLowerCase())).length === 0 && (
                  <p className="px-3 py-4 text-[13px] text-slate-400 text-center">Sin resultados</p>
                )}
              </div>
            </div>
          </>
        )}

        {/* Account Selector (Card modal) */}
        {showCardAccountSelector && cardAccountSelectorPos && editingCardExpenseIndex !== null && (
          <>
            <div className="fixed inset-0 z-[60]" onClick={() => { setShowCardAccountSelector(false); setEditingCardExpenseIndex(null); }} />
            <div className="fixed z-[70] w-80 bg-white border border-slate-200 rounded-md shadow-xl"
              style={{ top: Math.min(cardAccountSelectorPos.top, window.innerHeight - 300), left: cardAccountSelectorPos.left }}>
              <div className="p-2 border-b border-slate-100">
                <input type="text" value={cardAccountSearch} onChange={e => setCardAccountSearch(e.target.value)} placeholder="Buscar cuenta"
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:ring-1 focus:ring-slate-900/10 focus:border-slate-900" autoFocus />
              </div>
              <div className="max-h-64 overflow-y-auto">
                {subAccounts
                  .filter(sa => !cardAccountSearch || sa.code.toLowerCase().includes(cardAccountSearch.toLowerCase()) || sa.description.toLowerCase().includes(cardAccountSearch.toLowerCase()))
                  .slice(0, 50)
                  .map(sa => (
                    <button key={sa.id} type="button"
                      onClick={() => {
                        const expIdx  = Math.floor(editingCardExpenseIndex / 1000);
                        const itemIdx = editingCardExpenseIndex % 1000;
                        updateCardItem(expIdx, itemIdx, "subAccountCode", sa.code);
                        updateCardItem(expIdx, itemIdx, "subAccountDescription", sa.description);
                        setShowCardAccountSelector(false);
                        setEditingCardExpenseIndex(null);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2 border-b border-slate-50 last:border-0">
                      <span className="font-mono text-xs text-slate-600 w-16 flex-shrink-0">{sa.code}</span>
                      <span className="text-[13px] text-slate-700 truncate">{sa.description}</span>
                    </button>
                  ))}
                {subAccounts.filter(sa => !cardAccountSearch || sa.code.toLowerCase().includes(cardAccountSearch.toLowerCase()) || sa.description.toLowerCase().includes(cardAccountSearch.toLowerCase())).length === 0 && (
                  <p className="px-3 py-4 text-[13px] text-slate-400 text-center">Sin resultados</p>
                )}
              </div>
            </div>
          </>
        )}
    </>
  );
}
