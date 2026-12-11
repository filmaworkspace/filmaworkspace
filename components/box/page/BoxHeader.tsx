"use client";
// Cabecera con pestañas y acciones.
import { Banknote, CreditCard, Plus, Send, Settings, Inbox as InboxIcon, LayoutDashboard } from "lucide-react";

import { useBox } from "./context";

export function BoxHeader() {
  const {
    mainTab,
    setMainTab,
    inboxCount,
    setSearchTerm,
    setShowExportConfigModal,
    setSelectedBox,
    setSelectedEnvelope,
    setShowCreateBoxModal,
    setBoxForm,
    setSelectedTransferEnvelope,
    setShowCreateTransferEnvelopeModal,
    setTransferEnvelopeForm,
    emptyTransferEnvelopeForm,
    openEnvelopes,
    pendingFormSubmissions,
  } = useBox();
  return (
    <>
        {/* Header */}
        <div className="mt-[53px]">
          <div className="px-6 pt-8 sm:px-10">
            <div className="flex h-[61px] items-center justify-between border-b border-slate-200 pb-4">
              <div className="flex items-center gap-4">
                <h1 className="text-xl font-semibold tracking-tight text-slate-900">Cajas</h1>
                <div className="ml-4 flex items-center gap-1">
                  <button
                    onClick={() => { setMainTab("hoy"); setSelectedBox(null); setSelectedEnvelope(null); setSelectedTransferEnvelope(null); setSearchTerm(""); }}
                    className={`flex items-center gap-2 px-2.5 py-1 rounded-md text-[13px] transition-colors ${mainTab === "hoy" ? "font-medium text-slate-900 bg-[#F1F1F3]" : "text-slate-500 hover:text-slate-700"}`}>
                    <LayoutDashboard size={15} /> Hoy
                  </button>
                  <button
                    onClick={() => { setMainTab("bandeja"); setSelectedBox(null); setSelectedEnvelope(null); setSelectedTransferEnvelope(null); setSearchTerm(""); }}
                    className={`flex items-center gap-2 px-2.5 py-1 rounded-md text-[13px] transition-colors ${mainTab === "bandeja" ? "font-medium text-slate-900 bg-[#F1F1F3]" : "text-slate-500 hover:text-slate-700"}`}>
                    <InboxIcon size={15} /> Bandeja
                    {inboxCount > 0 && <span className="text-xs tabular-nums text-amber-800">{inboxCount}</span>}
                  </button>
                  <span aria-hidden className="mx-1 h-4 w-px bg-slate-200" />
                  <button
                    onClick={() => { setMainTab("tarjetas"); setSelectedBox(null); setSelectedEnvelope(null); setSelectedTransferEnvelope(null); setSearchTerm(""); }}
                    className={`flex items-center gap-2 px-2.5 py-1 rounded-md text-[13px] transition-colors ${mainTab === "tarjetas" ? "font-medium text-slate-900 bg-[#F1F1F3]" : "text-slate-500 hover:text-slate-700"}`}>
                    <CreditCard size={15} /> Tarjetas
                    {openEnvelopes > 0 && (
                      <span className="text-xs tabular-nums text-amber-800">{openEnvelopes}</span>
                    )}
                  </button>
                  <button
                    onClick={() => { setMainTab("transfers"); setSelectedBox(null); setSelectedEnvelope(null); setSelectedTransferEnvelope(null); setSearchTerm(""); }}
                    className={`flex items-center gap-2 px-2.5 py-1 rounded-md text-[13px] transition-colors ${mainTab === "transfers" ? "font-medium text-slate-900 bg-[#F1F1F3]" : "text-slate-500 hover:text-slate-700"}`}>
                    <Send size={15} /> Transferencias
                    {pendingFormSubmissions > 0 && (
                      <span className="text-xs tabular-nums text-amber-800">{pendingFormSubmissions}</span>
                    )}
                  </button>
                  <button
                    onClick={() => { setMainTab("cash"); setSelectedBox(null); setSelectedEnvelope(null); setSelectedTransferEnvelope(null); setSearchTerm(""); }}
                    className={`flex items-center gap-2 px-2.5 py-1 rounded-md text-[13px] transition-colors ${mainTab === "cash" ? "font-medium text-slate-900 bg-[#F1F1F3]" : "text-slate-500 hover:text-slate-700"}`}>
                    <Banknote size={15} /> Efectivo
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setShowExportConfigModal(true)}
                  title="Configurar exportación a servicio de tarjetas"
                  className="p-1.5 text-slate-400 rounded-md hover:bg-[#F4F4F5] hover:text-slate-900 transition-colors">
                  <Settings size={16} />
                </button>
                {/* En Efectivo el botón se oculta pero conserva su hueco, para que la
                    cabecera no cambie de altura al cambiar de pestaña. */}
                <button
                  aria-hidden={!["tarjetas", "transfers"].includes(mainTab)}
                  tabIndex={!["tarjetas", "transfers"].includes(mainTab) ? -1 : 0}
                  onClick={() => mainTab === "tarjetas"
                    ? (setBoxForm({ name: "", code: "", department: "" }), setShowCreateBoxModal(true))
                    : (setTransferEnvelopeForm(emptyTransferEnvelopeForm), setShowCreateTransferEnvelopeModal(true))}
                  className={`flex items-center gap-2 px-3 py-1.5 border border-[#E4E4E7] bg-[#F1F1F3] text-slate-900 hover:bg-[#E8E8EB] rounded-md text-[13px] font-medium ${!["tarjetas", "transfers"].includes(mainTab) ? "invisible" : ""}`}>
                  <Plus size={16} /> {mainTab === "tarjetas" ? "Nueva tarjeta" : "Nuevo sobre"}
                </button>
              </div>
            </div>
          </div>
        </div>
    </>
  );
}
