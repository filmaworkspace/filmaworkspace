"use client";

// ─── Modal de Slate ──────────────────────────────────────────────────────────
// Diseño propio para todo Slate: fondo oscuro con desenfoque, filo naranja
// arriba, título grande con antetítulo opcional y pie gris claro. Se cierra
// con Esc o pulsando fuera.

import { useEffect } from "react";
import { X } from "lucide-react";

export function SlateModal({ open, onClose, title, eyebrow, children, footer, width = "max-w-md", bodyClass = "px-6 pb-6 pt-4" }: {
  open: boolean; onClose: () => void; title: string; eyebrow?: string; children: React.ReactNode;
  footer?: React.ReactNode; width?: string; bodyClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#121212]/45 p-4 backdrop-blur-[3px]"
      style={{ animation: "slateFade 140ms ease-out" }}>
      <div role="dialog" aria-modal="true" aria-label={title}
        className={`relative flex max-h-[88vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-[0_30px_90px_-20px_rgba(0,0,0,0.45)] ring-1 ring-black/5 ${width}`}
        style={{ animation: "slateRise 180ms cubic-bezier(.2,.8,.2,1)" }}>
        <div className="h-[3px] flex-shrink-0 bg-gradient-to-r from-[#EE9A5E] to-[#E2762D]" />
        <div className="flex flex-shrink-0 items-start gap-4 pl-6 pr-4 pt-5">
          <div className="min-w-0 flex-1">
            {eyebrow && <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#E2762D]">{eyebrow}</p>}
            <h3 className="text-[17px] font-semibold leading-tight tracking-tight text-slate-900">{title}</h3>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="-mt-1 flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800">
            <X size={16} />
          </button>
        </div>
        <div className={`min-h-0 flex-1 overflow-y-auto ${bodyClass}`}>{children}</div>
        {footer && <div className="flex flex-shrink-0 items-center justify-end gap-2 border-t border-slate-100 bg-[#FAFAF9] px-6 py-3.5">{footer}</div>}
      </div>
    </div>
  );
}

/** Etiqueta de campo dentro de un modal de Slate. */
export function ModalLabel({ children }: { children: React.ReactNode }) {
  return <p className="mb-1.5 text-[12px] font-medium text-slate-600">{children}</p>;
}

/** Botón principal de un modal de Slate (naranja). */
export function ModalPrimary({ onClick, disabled, loading, children, type = "button" }: {
  onClick?: () => void; disabled?: boolean; loading?: boolean; children: React.ReactNode; type?: "button" | "submit";
}) {
  return (
    <button type={type} onClick={onClick} disabled={disabled || loading}
      className="flex h-9 items-center gap-2 rounded-lg bg-gradient-to-b from-[#EE9A5E] to-[#E2762D] px-4 text-[13px] font-semibold text-white shadow-sm transition-[filter,opacity] hover:brightness-105 disabled:opacity-45">
      {loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
      {children}
    </button>
  );
}
