"use client";

// Piezas comunes de las secciones de un proyecto de Slate: cabecera de
// sección, campos en línea (sin borde hasta que se tocan) y aviso de vacío.

import { forwardRef, useEffect, useState } from "react";
import { Plus, type LucideIcon } from "lucide-react";
import { SLATE_ACCENT } from "@/lib/slate";

export const INLINE =
  "w-full min-w-0 rounded-md bg-transparent px-2 py-1.5 text-[13px] text-slate-900 placeholder:text-slate-300 transition-colors hover:bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#E2762D]/50";

/** Ancho único para todas las secciones de un proyecto de Slate. */
export const SLATE_PAGE = "mx-auto w-full max-w-[1400px] px-10";

export function SectionPage({ title, actions, children }: { title: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={`${SLATE_PAGE} pb-20 pt-8`}>
      <div className="mb-6 flex min-h-[36px] flex-wrap items-center gap-3">
        <h1 className="text-[22px] font-semibold tracking-tight text-slate-900">{title}</h1>
        <div className="ml-auto flex items-center gap-2">{actions}</div>
      </div>
      {children}
    </div>
  );
}

export function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick}
      className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-[filter] hover:brightness-110"
      style={{ background: `linear-gradient(135deg, #EE9A5E, ${SLATE_ACCENT})` }}>
      <Plus size={13} /> {children}
    </button>
  );
}

export function EmptyHint({ icon: Icon, title, action }: { icon: LucideIcon; title: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-6 py-16 text-center">
      <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#E2762D]/10" style={{ color: SLATE_ACCENT }}><Icon size={18} /></span>
      <p className="text-[14px] font-medium text-slate-700">{title}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Texto que se edita en el sitio y se guarda al salir (o con Enter). */
export const InlineText = forwardRef<HTMLInputElement, {
  value: string; onSave: (v: string) => void; placeholder?: string; className?: string; ariaLabel?: string;
}>(function InlineText({ value, onSave, placeholder, className, ariaLabel }, ref) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input ref={ref} value={v} placeholder={placeholder} aria-label={ariaLabel || placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => { if (v !== value) onSave(v); }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setV(value); } }}
      className={`${INLINE} ${className || ""}`} />
  );
});

export function InlineSelect<T extends string>({ value, options, onChange, className, ariaLabel }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string; ariaLabel?: string;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as T)} aria-label={ariaLabel} className={`${INLINE} cursor-pointer ${className || ""}`}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export const TH = "px-2 pb-2 text-left text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-400";
