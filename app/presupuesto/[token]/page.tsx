"use client";

// ─── Presupuesto compartido (solo lectura) ───────────────────────────────────
// Lo que ve quien recibe el enlace: el Top Sheet con capítulos que se
// despliegan en cuentas y, si quien lo compartió lo permite, en líneas.
// Sin cuenta, sin editar. Se puede imprimir o guardar en PDF.

import { Fragment, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { ChevronRight, Printer } from "lucide-react";
import { inter } from "@/lib/fonts";
import { Spinner } from "@/components/ds";
import { fmtCurrency, fmtDecimal } from "@/lib/budgeting";
import type { BudgetShareView, ShareChapter, ShareSub } from "@/lib/slate/budgetShare";

const ACCENT = "#E2762D";
const when = (ms: number) => new Date(ms).toLocaleString("es-ES", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function SharedBudgetPage() {
  const { token } = useParams() as { token: string };
  const [view, setView] = useState<BudgetShareView | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetch("/api/budget-share", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (r.ok) setView(j); else setError(j.error || "No se ha podido abrir el enlace"); })
      .catch(() => setError("No se ha podido abrir el enlace"));
  }, [token]);

  const groups = useMemo(() => {
    if (!view) return [];
    if (!view.categories.length) return [{ id: "", label: "", chapters: view.chapters }];
    const g = view.categories.map((c) => ({ id: c.id, label: c.label, chapters: view.chapters.filter((ch) => ch.category === c.id) })).filter((g) => g.chapters.length);
    const rest = view.chapters.filter((ch) => !view.categories.some((c) => c.id === ch.category) && !ch.text);
    return rest.length ? [...g, { id: "_", label: "Sin categoría", chapters: rest }] : g;
  }, [view]);

  if (error) return (
    <main className={`${inter.className} flex min-h-screen items-center justify-center bg-slate-50 px-6`}>
      <div className="max-w-sm text-center">
        <p className="text-base font-semibold text-slate-900">{error}</p>
        <p className="mt-2 text-sm text-slate-500">Pide a quien te lo envió un enlace nuevo.</p>
      </div>
    </main>
  );
  if (!view) return <main className="flex min-h-screen items-center justify-center"><Spinner /></main>;

  const fmt = (n: number) => fmtCurrency(n, view.currency);
  const pct = (n: number) => (view.subtotal ? `${((n / view.subtotal) * 100).toFixed(1).replace(".", ",")} %` : "");
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const allKeys = view.chapters.flatMap((c, i) => [`c${i}`, ...c.subchapters.map((_, j) => `c${i}s${j}`)]);
  const expanded = open.size > 0;

  const chapterRow = (c: ShareChapter, i: number) => {
    if (c.text) return <tr key={`c${i}`}><td colSpan={3} className="px-4 pt-4 pb-1 text-xs font-medium text-slate-500">{c.description}</td></tr>;
    const k = `c${i}`; const isOpen = open.has(k);
    return (
      <Fragment key={k}>
        <tr onClick={() => toggle(k)} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50/70">
          <td className="py-2.5 pl-4 pr-2">
            <div className="flex items-center gap-2">
              <ChevronRight size={13} className={`shrink-0 text-slate-300 transition-transform print:hidden ${isOpen ? "rotate-90" : ""}`} />
              <span className="w-12 shrink-0 font-mono text-xs text-slate-500">{c.code}</span>
              <span className="text-sm font-medium text-slate-900">{c.description}</span>
            </div>
          </td>
          <td className="w-20 px-2 text-right text-xs tabular-nums text-slate-400">{pct(c.total)}</td>
          <td className="w-40 py-2.5 pl-2 pr-4 text-right text-sm font-medium tabular-nums text-slate-900">{fmt(c.total)}</td>
        </tr>
        {isOpen && c.subchapters.map((s, j) => subRow(s, `${k}s${j}`))}
      </Fragment>
    );
  };

  const subRow = (s: ShareSub, k: string) => {
    const canOpen = view.showDetail && s.lines.length > 0; const isOpen = canOpen && open.has(k);
    return (
      <Fragment key={k}>
        <tr onClick={() => canOpen && toggle(k)} className={`border-t border-slate-50 bg-slate-50/40 ${canOpen ? "cursor-pointer hover:bg-slate-50" : ""}`}>
          <td className="py-2 pl-10 pr-2">
            <div className="flex items-center gap-2">
              {canOpen ? <ChevronRight size={12} className={`shrink-0 text-slate-300 transition-transform print:hidden ${isOpen ? "rotate-90" : ""}`} /> : <span className="w-3" />}
              <span className="w-14 shrink-0 font-mono text-[11px] text-slate-500">{s.code}</span>
              <span className="text-[13px] text-slate-700">{s.description}</span>
            </div>
          </td>
          <td />
          <td className="py-2 pl-2 pr-4 text-right text-[13px] tabular-nums text-slate-700">{fmt(s.total)}</td>
        </tr>
        {isOpen && (
          <tr><td colSpan={3} className="bg-white px-4 pb-3 pl-16">
            <table className="w-full text-[12.5px]">
              <thead><tr className="text-[10.5px] uppercase tracking-wide text-slate-400">
                <th className="py-1.5 text-left font-medium">Línea</th>
                {view.source === "live" && <><th className="w-20 text-right font-medium">Cant.</th><th className="w-24 pl-3 text-left font-medium">Unidad</th><th className="w-12 text-right font-medium">X</th><th className="w-28 text-right font-medium">Tarifa</th></>}
                <th className="w-32 text-right font-medium">Total</th>
              </tr></thead>
              <tbody>
                {s.lines.map((l, n) => l.separator
                  ? <tr key={n}><td colSpan={6} className="py-1.5"><div className="h-px bg-slate-200" /></td></tr>
                  : l.text
                    ? <tr key={n} style={l.highlight ? { background: l.highlight } : undefined}><td colSpan={6} className={`py-1.5 text-slate-500 ${l.bold ? "font-semibold text-slate-700" : ""}`}>{l.description}</td></tr>
                    : (
                      <tr key={n} className="border-t border-slate-50" style={l.highlight ? { background: l.highlight } : undefined}>
                        <td className="py-1.5"><span className="mr-2 font-mono text-[11px] text-slate-400">{l.code}</span><span className="text-slate-700">{l.description}</span>{l.routed && <span className="ml-2 text-[11px] text-slate-400">cuenta en otra partida</span>}</td>
                        {view.source === "live" && <>
                          <td className="text-right tabular-nums text-slate-600">{fmtDecimal(l.units || 0)}</td>
                          <td className="pl-3 text-slate-500">{l.unit}</td>
                          <td className="text-right tabular-nums text-slate-600">{l.multiplier && l.multiplier !== 1 ? fmtDecimal(l.multiplier) : ""}</td>
                          <td className="text-right tabular-nums text-slate-600">{fmtDecimal(l.rate || 0)}{l.currency ? ` ${l.currency}` : ""}</td>
                        </>}
                        <td className={`text-right tabular-nums ${l.routed ? "text-slate-400" : "text-slate-800"}`}>{fmt(l.total)}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </td></tr>
        )}
      </Fragment>
    );
  };

  return (
    <main className={`${inter.className} min-h-screen bg-slate-50 print:bg-white`}>
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs font-medium" style={{ color: ACCENT }}>Presupuesto · solo lectura</div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{view.title}</h1>
            <p className="mt-1 text-xs text-slate-500">
              {view.source === "version" ? `Versión “${view.versionLabel}”` : `Al día a ${when(view.generatedAt)}`}
              {view.createdByName && ` · Compartido por ${view.createdByName}`}
            </p>
            {view.label && <p className="mt-2 text-sm text-slate-600">{view.label}</p>}
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-500">Total</div>
            <div className="text-2xl font-semibold tabular-nums text-slate-900">{fmt(view.total)}</div>
          </div>
        </header>

        <div className="mb-3 flex items-center justify-end gap-2 print:hidden">
          <button onClick={() => setOpen(expanded ? new Set() : new Set(allKeys))} className="rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100">
            {expanded ? "Plegar todo" : "Desplegar todo"}
          </button>
          <button onClick={() => window.print()} className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100">
            <Printer size={13} /> Imprimir
          </button>
        </div>

        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-slate-200">
          <table className="w-full min-w-[560px]">
            <tbody>
              {groups.map((g) => (
                <Fragment key={g.id || "all"}>
                  {g.label && (
                    <tr className="border-t border-slate-100 first:border-0">
                      <td colSpan={2} className="px-4 pt-4 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{g.label}</td>
                      <td className="px-4 pt-4 pb-1.5 text-right text-xs font-semibold tabular-nums text-slate-500">{fmt(g.chapters.reduce((s, c) => s + c.total, 0))}</td>
                    </tr>
                  )}
                  {g.chapters.map((c) => chapterRow(c, view.chapters.indexOf(c)))}
                </Fragment>
              ))}
              {view.fringeRows.map((r, i) => (
                <tr key={`f${i}`} className="border-t border-slate-100">
                  <td className="py-2.5 pl-4 pr-2"><div className="flex items-center gap-2"><span className="w-[13px]" /><span className="w-12 font-mono text-xs text-slate-500">{r.code}</span><span className="text-sm text-slate-700">{r.label}</span></div></td>
                  <td className="px-2 text-right text-xs tabular-nums text-slate-400">{pct(r.amount)}</td>
                  <td className="py-2.5 pl-2 pr-4 text-right text-sm tabular-nums text-slate-700">{fmt(r.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200">
                <td colSpan={2} className="px-4 py-3 text-sm font-semibold text-slate-900">{view.markups.length ? "Total costes" : "Total"}</td>
                <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums text-slate-900">{fmt(view.subtotal)}</td>
              </tr>
              {view.markups.map((m, i) => (
                <tr key={i}>
                  <td colSpan={2} className="px-4 py-1.5 text-[13px] text-slate-600">{m.label} <span className="text-slate-400">{String(m.pct).replace(".", ",")} %</span></td>
                  <td className="px-4 py-1.5 text-right text-[13px] tabular-nums text-slate-600">{fmt(m.amount)}</td>
                </tr>
              ))}
              {view.markups.length > 0 && (
                <tr className="border-t border-slate-200">
                  <td colSpan={2} className="px-4 py-3 text-sm font-semibold text-slate-900">Total</td>
                  <td className="px-4 py-3 text-right text-base font-semibold tabular-nums text-slate-900">{fmt(view.total)}</td>
                </tr>
              )}
            </tfoot>
          </table>
        </div>
        <p className="mt-6 text-center text-[11px] text-slate-400">Hecho con Filma Slate</p>
      </div>
    </main>
  );
}
