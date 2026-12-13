"use client";

// ─── Framework ────────────────────────────────────────────────────────────────
import { useEffect, useRef, useState } from "react";

// ─── Icons ───────────────────────────────────────────────────────────────────
import { Bold, Clipboard, Copy, CopyPlus, Minus, Plus, Scissors, Sigma, SlidersHorizontal, Trash2, Type } from "lucide-react";

// ─── Internal ────────────────────────────────────────────────────────────────
import { ROW_HIGHLIGHTS, TEXT_LINE_COLORS } from "@/lib/budgeting";

// ─────────────────────────────────────────────────────────────────────────────
// Menú de clic derecho sobre una fila, igual en Top Sheet, Capítulo y
// Detalle: insertar una línea/línea de texto/subtotal justo debajo de la
// fila pulsada, (si la fila es de texto o subtotal) negrita/color, y
// copiar/cortar/pegar la fila entera. Un solo componente, montado una vez
// por página en la posición del clic.
// ─────────────────────────────────────────────────────────────────────────────

export interface BudgetingRowContextMenuState {
  x: number;
  y: number;
  /** null = clic en un hueco vacío de la tabla: insertar al principio de la lista. */
  rowId: string | null;
  /** Negrita (cualquier fila) y color de texto (solo filas de texto o subtotal). */
  style?: { bold: boolean; color?: string; onChangeBold: (v: boolean) => void; onChangeColor?: (c: string) => void };
  /** Color de fondo de la fila (o de toda la selección). */
  highlight?: { value: string | null; onChange: (c: string | null) => void };
  onDuplicate?: () => void;
  /** Cuántas filas afecta el menú (si hay selección múltiple). */
  count?: number;
  /** Abre la barra de "aplicar en bloque" con estas filas. */
  onBulk?: () => void;
  onDelete?: () => void;
  /** Copiar/cortar solo tienen sentido sobre una fila real (rowId !== null). */
  onCopy?: () => void;
  onCut?: () => void;
  /** Pegar vale tanto sobre una fila (pegar debajo) como en un hueco vacío; se omite si no hay nada en el portapapeles. */
  onPaste?: () => void;
}

export default function BudgetingRowContextMenu({
  state, onClose, onInsertLine, onInsertText, onInsertSubtotal, onInsertSeparator,
}: {
  state: BudgetingRowContextMenuState;
  onClose: () => void;
  onInsertLine: () => void;
  onInsertText: () => void;
  onInsertSubtotal: () => void;
  onInsertSeparator?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: state.x, y: state.y });

  useEffect(() => {
    const onClick = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onClick); document.removeEventListener("keydown", onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const x = Math.min(state.x, window.innerWidth - rect.width - 8);
    const y = Math.min(state.y, window.innerHeight - rect.height - 8);
    setPos({ x: Math.max(8, x), y: Math.max(8, y) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.x, state.y]);

  const itemClass = "w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50";

  return (
    <div ref={ref} className="fixed z-[60] w-56 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5" style={{ left: pos.x, top: pos.y }}>
      <button className={itemClass} onClick={() => { onInsertLine(); onClose(); }}>
        <Plus size={13} className="text-slate-400" /> Insertar línea
      </button>
      <button className={itemClass} onClick={() => { onInsertText(); onClose(); }}>
        <Type size={13} className="text-slate-400" /> Insertar línea de texto
      </button>
      <button className={itemClass} onClick={() => { onInsertSubtotal(); onClose(); }}>
        <Sigma size={13} className="text-slate-400" /> Insertar subtotal
      </button>
      {onInsertSeparator && (
        <button className={itemClass} onClick={() => { onInsertSeparator(); onClose(); }}>
          <Minus size={13} className="text-slate-400" /> Insertar separador
        </button>
      )}

      {(state.onCopy || state.onCut || state.onPaste || state.onDuplicate) && (
        <>
          <div className="border-t border-slate-100 my-1.5" />
          {state.onDuplicate && (
            <button className={itemClass} onClick={() => { state.onDuplicate!(); onClose(); }}>
              <CopyPlus size={13} className="text-slate-400" /> Duplicar{state.count && state.count > 1 ? ` ${state.count} líneas` : ""}
              <Kbd>⌘D</Kbd>
            </button>
          )}
          {state.onCopy && (
            <button className={itemClass} onClick={() => { state.onCopy!(); onClose(); }}>
              <Copy size={13} className="text-slate-400" /> Copiar<Kbd>⌘C</Kbd>
            </button>
          )}
          {state.onCut && (
            <button className={itemClass} onClick={() => { state.onCut!(); onClose(); }}>
              <Scissors size={13} className="text-slate-400" /> Cortar<Kbd>⌘X</Kbd>
            </button>
          )}
          {state.onPaste && (
            <button className={itemClass} onClick={() => { state.onPaste!(); onClose(); }}>
              <Clipboard size={13} className="text-slate-400" /> Pegar<Kbd>⌘V</Kbd>
            </button>
          )}
        </>
      )}

      {state.onBulk && (
        <>
          <div className="border-t border-slate-100 my-1.5" />
          <button className={itemClass} onClick={() => { state.onBulk!(); onClose(); }}>
            <SlidersHorizontal size={13} className="text-slate-400" /> Aplicar a {state.count && state.count > 1 ? `${state.count} líneas` : "la línea"}…
          </button>
        </>
      )}

      {(state.style || state.highlight) && <div className="border-t border-slate-100 my-1.5" />}
      {state.highlight && (
        <div className="flex items-center justify-between px-3 py-1.5">
          <span className="text-xs text-slate-700">Resaltar</span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => state.highlight!.onChange(null)}
              title="Sin color"
              className={`relative w-3.5 h-3.5 rounded-full border bg-white ${!state.highlight.value ? "border-slate-900" : "border-slate-300"}`}
            >
              <span className="absolute left-1/2 top-1/2 h-px w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-slate-400" />
            </button>
            {ROW_HIGHLIGHTS.map((c) => (
              <button
                key={c}
                onClick={() => state.highlight!.onChange(c)}
                className={`w-3.5 h-3.5 rounded-full border transition-transform ${c === state.highlight!.value ? "border-slate-900 scale-110" : "border-slate-300"}`}
                style={{ background: c }}
                title="Resaltar fila"
              />
            ))}
          </div>
        </div>
      )}
      {state.style && (
        <>
          <div className="flex items-center justify-between px-3 py-1">
            <span className="text-xs text-slate-700">Negrita</span>
            <button aria-label="Negrita"
              onClick={() => state.style!.onChangeBold(!state.style!.bold)}
              className={`p-1 rounded transition-colors ${state.style!.bold ? "text-[#E2762D] bg-[#E2762D]/[0.1]" : "text-slate-300 hover:text-slate-500"}`}
            >
              <Bold size={12} />
            </button>
          </div>
          {state.style.color && state.style.onChangeColor && <div className="flex items-center justify-between px-3 py-1.5">
            <span className="text-xs text-slate-700">Color del texto</span>
            <div className="flex items-center gap-1">
              {TEXT_LINE_COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => state.style!.onChangeColor!(c)}
                  className={`w-3.5 h-3.5 rounded-full border transition-transform ${c === state.style!.color ? "border-slate-900 scale-110" : "border-slate-200"}`}
                  style={{ background: c }}
                  title={c}
                />
              ))}
            </div>
          </div>}
        </>
      )}

      {state.onDelete && (
        <>
          <div className="border-t border-slate-100 my-1.5" />
          <button className={`${itemClass} text-red-500 hover:bg-red-50`} onClick={() => { state.onDelete!(); onClose(); }}>
            <Trash2 size={13} /> Eliminar{state.count && state.count > 1 ? ` ${state.count} líneas` : ""}<Kbd>⌫</Kbd>
          </button>
        </>
      )}
    </div>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <span className="ml-auto text-[10px] text-slate-400 tabular-nums">{children}</span>;
}
