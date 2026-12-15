"use client";

// ─── Desplegable de Slate ────────────────────────────────────────────────────
// Sustituye al <select> nativo en todo Slate: botón compacto y una lista
// flotante (en un portal, para que no la corten tablas ni modales) con la
// opción marcada, puntos de color opcionales y búsqueda cuando hay muchas.
// Teclado: ↑ ↓ para moverse, Enter para elegir, Esc para cerrar, y escribir
// filtra. Variantes: "inline" (celda de tabla, sin borde hasta pasar por
// encima), "cell" (ocupa toda la celda de una rejilla, sin redondeo), "field" (campo de formulario), "pill" (filtro redondeado) y
// "dark" (sobre fondo negro).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";

export interface SlateOption<T extends string = string> { value: T; label: string; color?: string; hint?: string }

const TRIGGER: Record<string, string> = {
  inline: "h-7 rounded px-1.5 text-[12.5px] text-slate-900 hover:bg-slate-100/80",
  field: "h-8 rounded-md border border-slate-200 bg-white px-2.5 text-[12.5px] text-slate-900 hover:border-slate-300",
  pill: "h-[28px] rounded-full border px-3 text-[12px] font-medium",
  dark: "h-7 rounded-md px-2 text-[12px] text-white/80 hover:bg-white/10",
  cell: "h-7 w-full rounded-none px-1.5 text-[12px] text-slate-900 hover:bg-slate-50",
};

export function SlateSelect<T extends string>({ value, options, onChange, placeholder = "Elegir", variant = "inline", ariaLabel, className = "", clearable, align = "left", minWidth = 180, disabled }: {
  value: T | ""; options: SlateOption<T>[]; onChange: (v: T | "") => void; placeholder?: string;
  variant?: "inline" | "field" | "pill" | "dark" | "cell"; ariaLabel?: string; className?: string; clearable?: boolean; align?: "left" | "right"; minWidth?: number; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; up: boolean } | null>(null);
  const current = options.find((o) => o.value === value);
  const searchable = options.length > 8;
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? options.filter((o) => o.label.toLowerCase().includes(t)) : options;
  }, [options, q]);

  const place = useCallback(() => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.max(r.width, minWidth);
    const h = Math.min(320, options.length * 30 + (searchable ? 44 : 8));
    const up = r.bottom + h + 8 > window.innerHeight && r.top > h + 8;
    let left = align === "right" ? r.right - width : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    setPos({ top: up ? r.top - h - 4 : r.bottom + 4, left, width, up });
  }, [align, minWidth, options.length, searchable]);

  useLayoutEffect(() => { if (open) place(); }, [open, place]);
  useEffect(() => {
    if (!open) return;
    setQ(""); setHi(Math.max(0, options.findIndex((o) => o.value === value)));
    const away = (e: MouseEvent) => {
      if (!panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    const reflow = (e: Event) => { if (!panel.current?.contains(e.target as Node)) place(); };
    document.addEventListener("mousedown", away);
    window.addEventListener("scroll", reflow, true);
    window.addEventListener("resize", place);
    return () => { document.removeEventListener("mousedown", away); window.removeEventListener("scroll", reflow, true); window.removeEventListener("resize", place); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`)?.scrollIntoView({ block: "nearest" });
  }, [hi, open]);

  const choose = (v: T | "") => { onChange(v); setOpen(false); btn.current?.focus(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); if (!open) setOpen(true); else setHi((h) => Math.min(h + 1, list.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter" && open) { e.preventDefault(); if (list[hi]) choose(list[hi].value); }
    else if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
    else if (e.key === "Tab") setOpen(false);
  };

  const active = variant === "pill" && !!value;
  const pillTone = variant === "pill"
    ? (active ? "border-[#E2762D] bg-[#E2762D]/[0.07] text-[#8A3C17]" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300")
    : "";

  return (
    <>
      <button ref={btn} type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={ariaLabel} disabled={disabled}
        onClick={() => setOpen((o) => !o)} onKeyDown={onKey}
        className={`group/sel flex min-w-0 max-w-full items-center gap-1.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#E2762D]/30 disabled:pointer-events-none disabled:opacity-60 ${variant === "cell" ? "focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#E2762D]/60" : ""} ${TRIGGER[variant]} ${pillTone} ${open && variant !== "pill" ? (variant === "dark" ? "bg-white/10" : "bg-slate-100/80") : ""} ${className}`}>
        {current?.color && <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ background: current.color }} />}
        <span className={`min-w-0 flex-1 truncate ${current ? "" : variant === "dark" ? "text-white/40" : variant === "pill" ? "" : "text-slate-400"}`}>
          {variant === "pill" && current ? <><span className="font-normal opacity-70">{placeholder}:</span> {current.label}</> : current?.label || placeholder}
        </span>
        {variant === "pill" && active && clearable ? (
          <span role="button" aria-label={`Quitar filtro ${placeholder}`} onClick={(e) => { e.stopPropagation(); onChange(""); }} className="-mr-1 rounded-full p-0.5 hover:bg-[#E2762D]/15"><X size={11} /></span>
        ) : (
          <ChevronDown size={12} className={`flex-shrink-0 transition-[transform,opacity] ${open ? "rotate-180" : ""} ${variant === "inline" || variant === "cell" ? "opacity-0 group-hover/sel:opacity-50" : "opacity-45"} ${(variant === "inline" || variant === "cell") && open ? "opacity-50" : ""}`} />
        )}
      </button>
      {open && pos && createPortal(
        <div ref={panel} role="listbox" onKeyDown={onKey}
          className="fixed z-[90] overflow-hidden rounded-lg border border-slate-200 bg-white text-[12.5px] shadow-[0_12px_32px_-8px_rgba(18,18,18,0.22)]"
          style={{ top: pos.top, left: pos.left, width: pos.width, animation: "slateFade 100ms ease-out" }}>
          {searchable && (
            <div className="flex items-center gap-1.5 border-b border-slate-100 px-2.5">
              <Search size={12} className="text-slate-400" />
              <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setHi(0); }} placeholder="Buscar"
                className="h-9 min-w-0 flex-1 bg-transparent text-[12.5px] text-slate-900 outline-none placeholder:text-slate-400" />
            </div>
          )}
          <div className="max-h-[276px] overflow-y-auto p-1">
            {clearable && value && !q && (
              <button type="button" onClick={() => choose("")} className="flex h-[28px] w-full items-center gap-2 rounded px-2 text-left text-slate-500 hover:bg-slate-50">
                <X size={12} /> Quitar
              </button>
            )}
            {list.map((o, i) => (
              <button key={o.value} type="button" data-i={i} role="option" aria-selected={o.value === value}
                onMouseEnter={() => setHi(i)} onClick={() => choose(o.value)}
                className={`flex h-[28px] w-full items-center gap-2 rounded px-2 text-left ${i === hi ? "bg-[#F4F3F1]" : ""} ${o.value === value ? "font-medium text-slate-900" : "text-slate-700"}`}>
                {o.color && <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ background: o.color }} />}
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {o.hint && <span className="flex-shrink-0 text-[11px] text-slate-400">{o.hint}</span>}
                {o.value === value && <Check size={13} className="flex-shrink-0 text-[#E2762D]" />}
              </button>
            ))}
            {list.length === 0 && <p className="px-2 py-2 text-slate-400">Sin resultados</p>}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
