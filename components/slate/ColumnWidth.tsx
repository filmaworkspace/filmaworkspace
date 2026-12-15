"use client";

// Anchos de columna del presupuesto, como en una hoja de cálculo: se arrastra
// el borde derecho de la cabecera, o clic derecho en ella para escribir el
// ancho exacto. Doble clic en el borde la devuelve a automática. El ancho se
// guarda por nivel (Top Sheet, Capítulo, Detalle) en el borrador, así que vale
// para todas las tablas de ese nivel.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { deleteField, doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { COLUMN_WIDTH_MAX, COLUMN_WIDTH_MIN, type BudgetColumnWidths, type BudgetWidthLevel } from "@/lib/budgeting";

const clampW = (n: number) => Math.round(Math.min(COLUMN_WIDTH_MAX, Math.max(COLUMN_WIDTH_MIN, n)));

export interface LevelWidths {
  /** Ancho manual de cada columna (px); sin clave, automática. */
  widths: Record<string, number>;
  /** Mientras se arrastra: se ve al momento, sin guardar todavía. */
  preview: (col: string, px: number) => void;
  set: (col: string, px: number) => void;
  reset: (col: string) => void;
  resetAll: () => void;
  readOnly: boolean;
}

/** Anchos de un nivel: lo guardado en el borrador y, encima, lo que se está arrastrando. */
export function useLevelWidths(draftId: string, level: BudgetWidthLevel, saved: BudgetColumnWidths | undefined, readOnly = false): LevelWidths {
  const stored = saved?.[level] || {};
  // null = se ha pedido automática y aún no ha llegado del servidor.
  const [live, setLive] = useState<Record<string, number | null>>({});
  const storedKey = JSON.stringify(stored);
  useEffect(() => {
    setLive((l) => {
      const n = { ...l };
      for (const k of Object.keys(n)) if ((n[k] ?? undefined) === stored[k]) delete n[k];
      return n;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storedKey]);
  const widths: Record<string, number> = { ...stored };
  for (const [k, v] of Object.entries(live)) { if (v == null) delete widths[k]; else widths[k] = v; }
  const ref = doc(db, "budgetingDrafts", draftId);
  return {
    widths, readOnly,
    preview: (col, px) => setLive((l) => ({ ...l, [col]: clampW(px) })),
    set: (col, px) => { const w = clampW(px); setLive((l) => ({ ...l, [col]: w })); if (!readOnly) void updateDoc(ref, { [`columnWidths.${level}.${col}`]: w }); },
    reset: (col) => { setLive((l) => ({ ...l, [col]: null })); if (!readOnly) void updateDoc(ref, { [`columnWidths.${level}.${col}`]: deleteField() }); },
    resetAll: () => { setLive(Object.fromEntries(Object.keys(widths).map((k) => [k, null]))); if (!readOnly) void updateDoc(ref, { [`columnWidths.${level}`]: deleteField() }); },
  };
}

/** Ancho final de una columna: el manual si lo hay, si no el automático. */
export const colPx = (lw: LevelWidths, col: string, auto: number) => lw.widths[col] ?? auto;

/**
 * Celda de cabecera con borde arrastrable y ajuste numérico. Va dentro de la
 * rejilla de la cabecera, en el sitio de la columna.
 */
export function ColumnHeader({ col, label, lw, className = "", children }: {
  col: string; label: string; lw: LevelWidths; className?: string; children?: React.ReactNode;
}) {
  const cell = useRef<HTMLSpanElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState("");
  const manual = lw.widths[col] != null;
  const current = () => Math.round(cell.current?.getBoundingClientRect().width || 0);

  const startDrag = (e: React.MouseEvent) => {
    if (lw.readOnly || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX; const w0 = current();
    let last = w0;
    const move = (ev: MouseEvent) => { last = w0 + ev.clientX - x0; lw.preview(col, last); };
    const up = () => {
      window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up);
      document.body.style.cursor = ""; document.body.style.userSelect = "";
      if (Math.abs(last - w0) >= 1) lw.set(col, last);
    };
    document.body.style.cursor = "col-resize"; document.body.style.userSelect = "none";
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  };

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest("[data-colwidth-menu]")) setMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(null); };
    window.addEventListener("mousedown", close); window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("mousedown", close); window.removeEventListener("keydown", esc); };
  }, [menu]);

  const apply = () => { const n = Number(draft.replace(",", ".")); if (n > 0) lw.set(col, n); setMenu(null); };

  return (
    <span
      ref={cell}
      className={`relative ${className}`}
      title={lw.readOnly ? undefined : "Arrastra el borde para cambiar el ancho · clic derecho para escribirlo"}
      onContextMenu={(e) => {
        if (lw.readOnly) return;
        e.preventDefault();
        setDraft(String(current()));
        setMenu({ x: Math.min(e.clientX, window.innerWidth - 232), y: Math.min(e.clientY + 4, window.innerHeight - 150) });
      }}
    >
      {children ?? label}
      {manual && <span className="ml-1 h-1 w-1 flex-shrink-0 bg-[#E2762D]" title="Ancho fijado a mano" />}
      {!lw.readOnly && (
        <span
          role="separator"
          aria-label={`Ancho de ${label}`}
          onMouseDown={startDrag}
          onDoubleClick={(e) => { e.stopPropagation(); lw.reset(col); }}
          className="absolute -right-[4px] top-0 z-10 h-full w-[7px] cursor-col-resize hover:bg-[#E2762D]/40"
        />
      )}
      {menu && createPortal(
        <div data-colwidth-menu style={{ top: menu.y, left: menu.x }}
          className="fixed z-[200] w-56 border border-slate-300 bg-white p-2.5 text-[12px] normal-case tracking-normal text-slate-700 shadow-lg">
          <p className="mb-1.5 font-semibold text-slate-900">Ancho de «{label}»</p>
          <div className="flex items-center gap-1.5">
            <input autoFocus type="number" min={COLUMN_WIDTH_MIN} max={COLUMN_WIDTH_MAX} value={draft}
              onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") apply(); }}
              className="h-7 w-20 border border-slate-300 px-1.5 text-right tabular-nums focus:border-[#E2762D] focus:outline-none" aria-label="Ancho en píxeles" />
            <span className="text-slate-500">px</span>
            <button onClick={apply} className="ml-auto h-7 border border-slate-300 bg-[#F1F1EF] px-2.5 font-medium text-slate-900 hover:bg-[#E9E9E6]">Aplicar</button>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">Se aplica a todas las tablas de este nivel.</p>
          <div className="mt-2 flex gap-3 border-t border-slate-200 pt-2">
            <button onClick={() => { lw.reset(col); setMenu(null); }} disabled={!manual} className="font-medium text-slate-700 hover:text-slate-900 disabled:text-slate-300">Automático</button>
            <button onClick={() => { lw.resetAll(); setMenu(null); }} disabled={!Object.keys(lw.widths).length} className="font-medium text-slate-700 hover:text-slate-900 disabled:text-slate-300">Todas automáticas</button>
          </div>
        </div>,
        document.body,
      )}
    </span>
  );
}
