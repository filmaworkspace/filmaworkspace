"use client";

// Barra flotante de "aplicar en bloque": aparece al seleccionar líneas del
// Detalle (arrastrando, Shift/Cmd+clic o Cmd+A) y aplica el mismo cambio a
// todas de una vez: valores (Cantidad, Unidad, X, Tarifa o un % sobre la
// tarifa), cargas sociales, etiquetas, moneda y formato de fila.

import { useEffect, useRef, useState } from "react";
import { Coins, CopyPlus, Palette, Percent, SlidersHorizontal, Tag, Trash2, X } from "lucide-react";
import { ROW_HIGHLIGHTS, type BudgetingFringe } from "@/lib/budgeting";

export type BulkField = "units" | "unit" | "multiplier" | "rate";
const FIELD_LABEL: Record<BulkField, string> = { units: "Cantidad", unit: "Unidad", multiplier: "X", rate: "Tarifa" };

type Panel = "values" | "fringes" | "tags" | "currency" | "format" | null;

export default function BudgetBulkBar({
  count, fringes, currencies, baseCurrency, busy, message,
  onSetField, onAdjustRate, onFringe, onTag, onCurrency, onHighlight, onBold, onDuplicate, onDelete, onClear,
}: {
  count: number;
  fringes: BudgetingFringe[];
  /** Monedas extra del presupuesto (sin la base). */
  currencies: string[];
  baseCurrency: string;
  busy: boolean;
  message: string | null;
  onSetField: (field: BulkField, value: string) => void;
  onAdjustRate: (pct: number) => void;
  onFringe: (fringeId: string, add: boolean) => void;
  onTag: (tag: string, add: boolean) => void;
  onCurrency: (code: string | null) => void;
  onHighlight: (c: string | null) => void;
  onBold: (bold: boolean) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClear: () => void;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const [field, setField] = useState<BulkField>("rate");
  const [value, setValue] = useState("");
  const [pct, setPct] = useState("");
  const [tag, setTag] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setPanel(null); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const btn = (p: Panel, icon: React.ReactNode, label: string) => (
    <button
      onClick={() => setPanel(panel === p ? null : p)}
      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${panel === p ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}
    >
      {icon}{label}
    </button>
  );
  const input = "w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-slate-400 focus:outline-none";
  const apply = "rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40";

  return (
    <div ref={ref} onMouseDown={(e) => e.stopPropagation()} className="fixed bottom-6 left-1/2 z-40 -translate-x-1/2">
      {panel && (
        <div className="absolute bottom-full left-1/2 mb-2 w-[320px] -translate-x-1/2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
          {panel === "values" && (
            <div className="space-y-3">
              <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5">
                {(Object.keys(FIELD_LABEL) as BulkField[]).map((f) => (
                  <button key={f} onClick={() => setField(f)}
                    className={`flex-1 rounded-md py-1 text-[11px] font-medium ${field === f ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>
                    {FIELD_LABEL[f]}
                  </button>
                ))}
              </div>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (value.trim()) onSetField(field, value.trim()); }}>
                <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} className={input}
                  placeholder={field === "unit" ? "Día, Semana, Fijo…" : "Número o fórmula, p. ej. DIAS_RODAJE"} />
                <button className={apply} disabled={busy || !value.trim()}>Poner</button>
              </form>
              <div className="border-t border-slate-100 pt-3">
                <p className="mb-1.5 text-[11px] font-medium text-slate-500">Subir o bajar la tarifa</p>
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const n = Number(pct.replace(",", ".")); if (Number.isFinite(n) && n !== 0) onAdjustRate(n); }}>
                  <div className="relative flex-1">
                    <input value={pct} onChange={(e) => setPct(e.target.value)} className={`${input} pr-7`} placeholder="5 o -10" inputMode="decimal" />
                    <Percent size={11} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  </div>
                  <button className={apply} disabled={busy || !pct.trim()}>Ajustar</button>
                </form>
              </div>
            </div>
          )}
          {panel === "fringes" && (
            fringes.length === 0 ? <p className="py-2 text-center text-xs text-slate-400">No hay cargas sociales configuradas.</p> : (
              <div className="max-h-64 space-y-1 overflow-y-auto">
                {fringes.map((f) => (
                  <div key={f.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                    <span className="min-w-0 flex-1 truncate text-xs text-slate-700">{f.label}</span>
                    <button disabled={busy} onClick={() => onFringe(f.id, true)} className="rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100">Añadir</button>
                    <button disabled={busy} onClick={() => onFringe(f.id, false)} className="rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-slate-100">Quitar</button>
                  </div>
                ))}
              </div>
            )
          )}
          {panel === "tags" && (
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (tag.trim()) onTag(tag.trim(), true); }}>
              <input autoFocus value={tag} onChange={(e) => setTag(e.target.value)} className={input} placeholder="Etiqueta, p. ej. Segunda unidad" />
              <div className="flex gap-2">
                <button className={`${apply} flex-1`} disabled={busy || !tag.trim()}>Añadir</button>
                <button type="button" disabled={busy || !tag.trim()} onClick={() => onTag(tag.trim(), false)}
                  className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40">Quitar</button>
              </div>
            </form>
          )}
          {panel === "currency" && (
            <div className="space-y-1">
              <button disabled={busy} onClick={() => onCurrency(null)} className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-slate-50">
                <span className="font-medium text-slate-800">{baseCurrency}</span><span className="text-slate-400">Moneda del presupuesto</span>
              </button>
              {currencies.map((c) => (
                <button key={c} disabled={busy} onClick={() => onCurrency(c)} className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-50">{c}</button>
              ))}
              {currencies.length === 0 && <p className="px-2.5 pt-1 text-[11px] leading-relaxed text-slate-400">Añade otras monedas y su cambio en Ajustes del presupuesto, Monedas.</p>}
            </div>
          )}
          {panel === "format" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-700">Resaltar</span>
                <div className="flex items-center gap-1.5">
                  <button onClick={() => onHighlight(null)} title="Sin color" className="relative h-4 w-4 rounded-full border border-slate-300 bg-white">
                    <span className="absolute left-1/2 top-1/2 h-px w-3.5 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-slate-400" />
                  </button>
                  {ROW_HIGHLIGHTS.map((c) => (
                    <button key={c} onClick={() => onHighlight(c)} className="h-4 w-4 rounded-full border border-slate-300" style={{ background: c }} />
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-700">Negrita</span>
                <div className="flex gap-1">
                  <button onClick={() => onBold(true)} className="rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100">Poner</button>
                  <button onClick={() => onBold(false)} className="rounded-md px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100">Quitar</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center gap-1 rounded-full border border-slate-200 bg-white py-1 pl-4 pr-1 shadow-[0_18px_40px_-16px_rgba(15,23,42,0.35)]">
        <span className="mr-2 whitespace-nowrap text-xs font-semibold tabular-nums text-slate-900">
          {busy ? "Aplicando…" : message || `${count} ${count === 1 ? "línea" : "líneas"}`}
        </span>
        {btn("values", <SlidersHorizontal size={12} />, "Valores")}
        {btn("fringes", <Percent size={12} />, "Cargas")}
        {btn("tags", <Tag size={12} />, "Etiquetas")}
        {btn("currency", <Coins size={12} />, "Moneda")}
        {btn("format", <Palette size={12} />, "Formato")}
        <span className="mx-1 h-5 w-px bg-slate-200" />
        <button onClick={onDuplicate} disabled={busy} title="Duplicar (⌘D)" className="rounded-full p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><CopyPlus size={13} /></button>
        <button onClick={onDelete} disabled={busy} title="Eliminar (⌫)" className="rounded-full p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"><Trash2 size={13} /></button>
        <button onClick={onClear} title="Quitar selección (Esc)" className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={13} /></button>
      </div>
    </div>
  );
}

/** Lista de atajos de teclado de la tabla de Detalle. */
export const BUDGET_SHORTCUTS: [string, string][] = [
  ["Intro", "Bajar; en la última línea crea una nueva"],
  ["⇧ Intro", "Subir"],
  ["⌘ Intro", "Insertar línea debajo"],
  ["Tab / ← →", "Celda siguiente o anterior"],
  ["⌘ D", "Duplicar línea o selección"],
  ["Esc", "Salir de la celda y seleccionar la fila"],
  ["↑ ↓", "Mover la selección (⇧ para ampliarla)"],
  ["⌘ A", "Seleccionar todas las líneas"],
  ["⌫", "Eliminar la selección"],
  ["⌘ C / X / V", "Copiar, cortar y pegar líneas"],
  ["Arrastrar", "Seleccionar varias líneas con el ratón"],
];

