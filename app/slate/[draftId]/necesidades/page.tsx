"use client";

// ─── Necesidades ─────────────────────────────────────────────────────────────
// Todo lo marcado en las hojas de desglose, agrupado por departamento: cada
// elemento con las secuencias en que aparece y los días de rodaje en que hace
// falta. Es la lista que cada jefe de equipo necesita, y se descarga en CSV.

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Boxes, FileDown, Search } from "lucide-react";
import { EmptyHint, SectionPage } from "@/components/slate/ui";
import { ELEMENT_CATEGORIES, sortScenes, useSlateItems, type ElementCategory, type SceneItem } from "@/lib/slate/production";

interface Need { name: string; scenes: SceneItem[]; days: number[] }

const MO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export default function NecesidadesPage() {
  const { draftId } = useParams<{ draftId: string }>();
  const { items: scenes, loading } = useSlateItems(draftId, "scene");
  const { items: daysRaw } = useSlateItems(draftId, "day");
  const days = useMemo(() => [...daysRaw].sort((a, b) => a.order - b.order), [daysRaw]);
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<ElementCategory | "">("");

  const groups = useMemo(() => {
    const t = q.trim().toLowerCase();
    return ELEMENT_CATEGORIES.filter((c) => !only || c.key === only).map((cat) => {
      const map = new Map<string, Need>();
      for (const s of [...scenes].sort(sortScenes)) {
        for (const raw of s.elements?.[cat.key] || []) {
          const k = raw.trim().toLowerCase();
          if (t && !k.includes(t)) continue;
          const need = map.get(k) || { name: raw.trim(), scenes: [], days: [] };
          need.scenes.push(s);
          const di = days.findIndex((d) => d.id === s.dayId);
          if (di >= 0 && !need.days.includes(di)) need.days.push(di);
          map.set(k, need);
        }
      }
      const needs = [...map.values()].map((n) => ({ ...n, days: n.days.sort((a, b) => a - b) }))
        .sort((a, b) => (a.days[0] ?? 1e9) - (b.days[0] ?? 1e9) || a.name.localeCompare(b.name, "es"));
      return { cat, needs };
    }).filter((g) => g.needs.length);
  }, [scenes, days, q, only]);

  const code = (s: SceneItem) => `${s.episode ? `${s.episode}/` : ""}${s.number}`;
  const dayLabel = (i: number) => {
    const d = days[i];
    if (!d?.date) return `Día ${i + 1}`;
    const dt = new Date(`${d.date}T12:00:00`);
    return `Día ${i + 1} · ${dt.getDate()} ${MO[dt.getMonth()]}`;
  };

  const downloadCsv = () => {
    const rows = [["Departamento", "Elemento", "Secuencias", "Días de rodaje"]];
    for (const g of groups) for (const n of g.needs) rows.push([g.cat.label, n.name, n.scenes.map(code).join(", "), n.days.map(dayLabel).join(", ")]);
    const csv = "﻿" + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "Necesidades.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const anything = scenes.some((s) => Object.values(s.elements || {}).some((l) => l?.length));

  return (
    <SectionPage title="Necesidades" actions={anything ? (
      <>
        <div className="relative w-52">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar elemento"
            className="h-[34px] w-full rounded-lg border border-slate-200 pl-8 pr-2 text-[12.5px] text-slate-700 outline-none focus:border-[#E2762D]" />
        </div>
        <button onClick={downloadCsv} className="flex h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-700 hover:border-slate-300">
          <FileDown size={14} /> CSV
        </button>
      </>
    ) : undefined}>
      {!loading && !anything ? (
        <EmptyHint icon={Boxes} title="Marca atrezo, vestuario, vehículos y demás en el guion o en las hojas de desglose"
          action={<Link href={`/slate/${draftId}/guion`} className="rounded-lg border border-slate-200 px-3 py-1.5 text-[12px] font-medium text-slate-700 transition-colors hover:bg-slate-50">Ir al guion</Link>} />
      ) : (
        <>
          <div className="mb-6 flex flex-wrap gap-1.5">
            <Chip on={!only} onClick={() => setOnly("")}>Todos</Chip>
            {ELEMENT_CATEGORIES.filter((c) => scenes.some((s) => s.elements?.[c.key]?.length)).map((c) => (
              <Chip key={c.key} on={only === c.key} color={c.color} onClick={() => setOnly(only === c.key ? "" : c.key)}>{c.label}</Chip>
            ))}
          </div>
          <div className="grid gap-5 xl:grid-cols-2">
            {groups.map(({ cat, needs }) => (
              <section key={cat.key} className="overflow-hidden rounded-xl border border-slate-200">
                <header className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-2.5" style={{ boxShadow: `inset 3px 0 0 ${cat.color}` }}>
                  <span className="text-[13px] font-semibold text-slate-900">{cat.label}</span>
                </header>
                <table className="w-full text-[12.5px]">
                  <tbody>
                    {needs.map((n) => (
                      <tr key={n.name} className="border-t border-slate-100 first:border-0">
                        <td className="w-[38%] px-4 py-2 font-medium text-slate-900">{n.name}</td>
                        <td className="px-2 py-2">
                          <span className="flex flex-wrap gap-1">
                            {n.scenes.map((s) => (
                              <Link key={s.id} href={`/slate/${draftId}/desglose?sec=${s.id}`} title="Abrir hoja de desglose"
                                className="rounded bg-slate-100 px-1.5 py-px font-mono text-[11px] font-semibold text-slate-700 hover:bg-[#E2762D]/15 hover:text-[#8A3C17]">{code(s)}</Link>
                            ))}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-right text-[11.5px] text-slate-500">
                          {n.days.length ? n.days.map(dayLabel).join(", ") : <span className="text-slate-300">Sin planificar</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ))}
          </div>
          {!groups.length && <p className="py-10 text-center text-[13px] text-slate-400">Sin resultados</p>}
        </>
      )}
    </SectionPage>
  );
}

function Chip({ on, color, onClick, children }: { on: boolean; color?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick}
      className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors ${on ? "border-[#121212] bg-[#121212] text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>
      {color && <span className="h-2 w-2 rounded-full" style={{ background: color }} />}{children}
    </button>
  );
}
