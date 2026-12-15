"use client";

// Piezas de la Mesa de personal: explicación al pasar el ratón, campo que
// admite Globales y formato de importes.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { num, unknownCodes } from "@/lib/slate/personnel";

/** Miles con punto también en cifras de cuatro dígitos (1.734,87). */
export function fmtNum(n: number, decimals = 2): string {
  const fixed = Math.abs(n).toFixed(decimals);
  const [int, dec] = fixed.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${n < 0 && Number(fixed) !== 0 ? "−" : ""}${grouped}${dec ? `,${dec}` : ""}`;
}
export const money = (n: number) => (Math.abs(n) < 0.005 ? "" : `${fmtNum(n)} €`);
export const money0 = (n: number) => `${fmtNum(n, 0)} €`;
export const signed0 = (n: number) => `${n > 0.5 ? "+" : ""}${fmtNum(n, 0)} €`;

/** Explicación de una celda calculada al pasar el ratón. */
export function HoverTip({ lines, children, className = "" }: { lines: (string | false | null | undefined)[]; children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; up: boolean } | null>(null);
  const items = lines.filter(Boolean) as string[];
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || !items.length) return;
    const up = r.bottom + 160 > window.innerHeight;
    setPos({ x: Math.min(r.left, window.innerWidth - 340), y: up ? r.top - 6 : r.bottom + 6, up });
  };
  return (
    <span ref={ref} onMouseEnter={show} onMouseLeave={() => setPos(null)} className={className}>
      {children}
      {pos && typeof document !== "undefined" && createPortal(
        <div role="tooltip" className="pointer-events-none fixed z-[90] w-max max-w-[320px] rounded-lg bg-[#121212] px-3 py-2 text-[11.5px] leading-relaxed text-white/90 shadow-xl"
          style={{ left: pos.x, top: pos.y, transform: pos.up ? "translateY(-100%)" : undefined }}>
          {items.map((l, i) => <p key={i}>{l}</p>)}
        </div>,
        document.body,
      )}
    </span>
  );
}

/**
 * Campo numérico que admite Globales y fórmulas. Si se escribe un código que
 * no existe, ofrece crearlo.
 */
export function ExprInput({ value, onChange, values, onCreateGlobal, placeholder, className = "", disabled, ariaLabel, align = "right" }: {
  value: string; onChange: (v: string) => void; values: Record<string, number>; onCreateGlobal?: (code: string) => void;
  placeholder?: string; className?: string; disabled?: boolean; ariaLabel?: string; align?: "left" | "right";
}) {
  const [draft, setDraft] = useState(value);
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setDraft(value); }, [value, focus]);
  const res = num(draft, values);
  const unknown = res.error ? unknownCodes(draft, values).filter((c) => /^[A-Z_][A-Z0-9_]*$/.test(c)) : [];
  const isFormula = !!draft.trim() && !/^-?\d+([.,]\d+)?$/.test(draft.trim());
  const commit = () => { setFocus(false); if (draft !== value) onChange(draft); };
  return (
    <span className="relative block">
      <input value={draft} disabled={disabled} aria-label={ariaLabel} placeholder={placeholder}
        onFocus={() => setFocus(true)} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setDraft(value); setFocus(false); (e.target as HTMLInputElement).blur(); } }}
        title={isFormula && !res.error ? `${draft} = ${res.value.toLocaleString("es-ES", { maximumFractionDigits: 4 })}` : res.error}
        className={`w-full min-w-0 rounded bg-transparent px-1.5 py-1 text-[12.5px] tabular-nums text-slate-900 placeholder:text-slate-300 transition-colors hover:bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#E2762D]/50 disabled:hover:bg-transparent ${align === "right" ? "text-right" : ""} ${res.error ? "text-red-600 underline decoration-red-300 decoration-dotted" : isFormula && !focus ? "text-[#2F52E0]" : ""} ${className}`} />
      {res.error && unknown.length > 0 && onCreateGlobal && !disabled && (
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => onCreateGlobal(unknown[0])}
          className="absolute right-0 top-full z-20 mt-0.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 shadow-sm hover:border-slate-300">
          Crear global {unknown[0]}
        </button>
      )}
    </span>
  );
}

/** Mide el ancho de un contenedor (para la línea de tiempo). */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export const LABEL = "mb-1 block text-[11.5px] font-medium text-slate-500";
export const BOX = "h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-[12.5px] text-slate-900 outline-none focus:border-[#E2762D] disabled:bg-slate-50";
