"use client";

// ─── Selector de fecha de Slate ──────────────────────────────────────────────
// Sustituye al <input type="date"> nativo: botón con la fecha en texto corto
// y un calendario flotante (en un portal, como SlateSelect). El valor es
// siempre "AAAA-MM-DD" o "" (sin fecha). Variantes: "field" (formulario) y
// "cell" (ocupa la celda de una rejilla).

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DOW = ["L", "M", "X", "J", "V", "S", "D"];

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
function parse(v: string): { y: number; m: number; d: number } | null {
  const r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || "");
  return r ? { y: +r[1], m: +r[2] - 1, d: +r[3] } : null;
}
export function fmtShortDate(v: string): string {
  const p = parse(v);
  return p ? `${p.d} ${SHORT[p.m]} ${p.y}` : "";
}

const TRIGGER = {
  field: "h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-[12.5px] hover:border-slate-300",
  cell: "h-7 w-full rounded-none px-1.5 text-[12px] hover:bg-slate-50",
};

export function SlateDate({ value, onChange, min, disabled, placeholder = "Sin fecha", variant = "field", ariaLabel, className = "" }: {
  value: string; onChange: (v: string) => void; min?: string; disabled?: boolean; placeholder?: string;
  variant?: "field" | "cell"; ariaLabel?: string; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const today = new Date();
  const cur = (value && !(min && value < min) ? parse(value) : null) || parse(min || "") || parse(value) || { y: today.getFullYear(), m: today.getMonth(), d: today.getDate() };
  const [view, setView] = useState({ y: cur.y, m: cur.m });

  const place = useCallback(() => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const W = 248, H = 292;
    const up = r.bottom + H + 8 > window.innerHeight && r.top > H + 8;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - W - 8));
    setPos({ top: up ? r.top - H - 4 : r.bottom + 4, left });
  }, []);
  useLayoutEffect(() => { if (open) place(); }, [open, place]);
  useEffect(() => {
    if (!open) return;
    setView({ y: cur.y, m: cur.m });
    const away = (e: MouseEvent) => {
      if (!panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); btn.current?.focus(); } };
    const reflow = (e: Event) => { if (!panel.current?.contains(e.target as Node)) place(); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key, true);
    window.addEventListener("scroll", reflow, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("mousedown", away); document.removeEventListener("keydown", key, true);
      window.removeEventListener("scroll", reflow, true); window.removeEventListener("resize", place);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (v: string) => { onChange(v); setOpen(false); btn.current?.focus(); };
  const shift = (n: number) => setView((v) => { const m = v.m + n; return { y: v.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 }; });

  const first = new Date(view.y, view.m, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const todayIso = iso(today.getFullYear(), today.getMonth(), today.getDate());

  return (
    <>
      <button ref={btn} type="button" disabled={disabled} aria-label={ariaLabel} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`group/date flex min-w-0 items-center gap-1.5 text-left text-slate-900 outline-none transition-colors focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#E2762D]/60 disabled:pointer-events-none disabled:opacity-60 ${TRIGGER[variant]} ${open ? "bg-slate-50" : ""} ${className}`}>
        <span className={`min-w-0 flex-1 truncate tabular-nums ${value ? "" : "text-slate-400"}`}>{value ? fmtShortDate(value) : placeholder}</span>
        <CalendarDays size={12} className={`flex-shrink-0 text-slate-400 ${variant === "cell" ? "opacity-0 group-hover/date:opacity-100" : ""}`} />
      </button>
      {open && pos && createPortal(
        <div ref={panel} role="dialog" aria-label="Elegir fecha"
          className="fixed z-[90] w-[248px] border border-slate-300 bg-white p-2 text-[12px] shadow-[0_12px_32px_-8px_rgba(18,18,18,0.22)]"
          style={{ top: pos.top, left: pos.left, animation: "slateFade 100ms ease-out" }}>
          <div className="mb-1 flex items-center justify-between">
            <button type="button" onClick={() => shift(-1)} aria-label="Mes anterior" className="flex h-6 w-6 items-center justify-center text-slate-500 hover:bg-slate-100"><ChevronLeft size={14} /></button>
            <span className="text-[12.5px] font-semibold capitalize text-slate-900">{MONTHS[view.m]} {view.y}</span>
            <button type="button" onClick={() => shift(1)} aria-label="Mes siguiente" className="flex h-6 w-6 items-center justify-center text-slate-500 hover:bg-slate-100"><ChevronRight size={14} /></button>
          </div>
          <div className="grid grid-cols-7 text-center text-[10.5px] font-medium text-slate-400">
            {DOW.map((d) => <span key={d} className="py-1">{d}</span>)}
          </div>
          <div className="grid grid-cols-7">
            {cells.map((d, i) => {
              if (!d) return <span key={i} className="h-[30px]" />;
              const v = iso(view.y, view.m, d);
              const sel = v === value;
              const off = !!min && v < min;
              return (
                <button key={i} type="button" disabled={off} onClick={() => choose(v)}
                  className={`h-[30px] tabular-nums transition-colors disabled:text-slate-300 ${sel ? "bg-[#E2762D] font-semibold text-white" : v === todayIso ? "font-semibold text-[#E2762D] hover:bg-slate-100" : i % 7 > 4 ? "text-slate-500 hover:bg-slate-100" : "text-slate-800 hover:bg-slate-100"}`}>
                  {d}
                </button>
              );
            })}
          </div>
          <div className="mt-1 flex items-center justify-between border-t border-slate-100 pt-1.5">
            <button type="button" onClick={() => choose("")} className="px-1.5 py-0.5 text-[11.5px] text-slate-500 hover:text-slate-900">Borrar</button>
            <button type="button" onClick={() => choose(todayIso)} className="px-1.5 py-0.5 text-[11.5px] font-medium text-slate-700 hover:text-slate-900">Hoy</button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
