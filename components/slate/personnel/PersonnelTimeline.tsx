"use client";

// Línea de tiempo de la Mesa de personal: los tramos con fecha se arrastran
// para moverlos o se estiran por los bordes. Lo relativo a la fase se mueve
// por semanas. Lo que no tiene fechas y los dailies van en bandas aparte.

import { useState } from "react";
import {
  PHASES, PHASE_LABEL, addDays, daysBetween, num, parseDate, phaseSpan,
  type PersonnelHeader, type PersonnelRow, type Phase, type RowResult,
} from "@/lib/slate/personnel";
import { money, useWidth } from "./parts";
import { whenSummary } from "./PersonnelTable";

const PHASE_COLOR: Record<Phase, string> = { prep: "#94A3B8", prod: "#E2762D", post: "#2F52E0" };
const LABEL_W = 220;
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

interface Drag { rowId: string; source: "tramo" | "rel"; index: number; kind: "move" | "left" | "right"; x0: number; delta: number }

export default function PersonnelTimeline({ rows, results, header, values, readOnly, onChange, onOpen }: {
  rows: PersonnelRow[]; results: Record<string, RowResult>; header: PersonnelHeader; values: Record<string, number>; readOnly: boolean;
  onChange: (id: string, patch: Partial<PersonnelRow>) => void; onOpen: (id: string) => void;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [drag, setDrag] = useState<Drag | null>(null);
  const sorted = [...rows].sort((a, b) => a.order - b.order);
  const dated = sorted.filter((r) => (results[r.id]?.spans.length || 0) > 0);
  const daily = sorted.filter((r) => r.mode === "daily");
  const undated = sorted.filter((r) => r.mode !== "daily" && !(results[r.id]?.spans.length));
  const phases = PHASES.map((p) => ({ p, sp: phaseSpan(header, p, values) })).filter((x) => x.sp);

  const all = [...dated.flatMap((r) => results[r.id].spans), ...phases.map((x) => x.sp!)];
  const min = all.length ? all.reduce((m, s) => (s.start < m ? s.start : m), all[0].start) : null;
  const max = all.length ? all.reduce((m, s) => (s.end > m ? s.end : m), all[0].end) : null;
  const from = min ? addDays(min, -7) : null;
  const days = from && max ? daysBetween(from, addDays(max, 14)) : 0;
  const dw = days ? Math.max(2, (Math.max(width, 600) - LABEL_W) / days) : 4;
  const x = (d: string) => (from ? (daysBetween(from, d) - 1) * dw : 0);

  const months: { label: string; left: number }[] = [];
  if (from) {
    const start = parseDate(from);
    for (let k = 0; k < days; k++) {
      const d = new Date(start.getTime() + k * 86400000);
      if (d.getUTCDate() === 1 || (k === 0 && d.getUTCDate() <= 20)) months.push({ label: `${MONTHS[d.getUTCMonth()]}${d.getUTCMonth() === 0 || !months.length ? ` ${d.getUTCFullYear()}` : ""}`, left: k * dw });
    }
  }

  const begin = (e: React.PointerEvent, rowId: string, source: Drag["source"], index: number, kind: Drag["kind"]) => {
    if (readOnly) return;
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ rowId, source, index, kind, x0: e.clientX, delta: 0 });
  };
  const snap = (d: Drag, px: number) => {
    const raw = Math.round(px / dw);
    return d.source === "rel" ? Math.round(raw / 7) * 7 : raw;
  };
  const move = (e: React.PointerEvent) => { if (drag) setDrag({ ...drag, delta: snap(drag, e.clientX - drag.x0) }); };
  const end = () => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (!d.delta) { onOpen(d.rowId); return; }
    const row = rows.find((r) => r.id === d.rowId);
    if (!row) return;
    if (d.source === "tramo") {
      const tramos = (row.tramos || []).map((t, i) => {
        if (i !== d.index) return t;
        const start = d.kind === "right" ? t.start : addDays(t.start, d.delta);
        const end = d.kind === "left" ? t.end : addDays(t.end, d.delta);
        return start <= end ? { ...t, start, end } : t;
      });
      onChange(row.id, { tramos });
    } else {
      const w = d.delta / 7;
      const rel = (row.rel || []).map((s, i) => {
        if (i !== d.index) return s;
        const fromW = num(s.fromWeek || "1", values).value || 1;
        const weeks = s.weeks.trim() ? num(s.weeks, values).value : num(header.phases[s.phase].weeks, values).value;
        if (d.kind === "move") return { ...s, fromWeek: String(Math.max(1, fromW + w)) };
        if (d.kind === "right") return { ...s, weeks: String(Math.max(1, weeks + w)) };
        const nf = Math.max(1, fromW + w);
        return { ...s, fromWeek: String(nf), weeks: String(Math.max(1, weeks - (nf - fromW))) };
      });
      onChange(row.id, { rel });
    }
  };

  return (
    <div className="space-y-6">
      <div ref={ref} className="overflow-hidden rounded-xl border border-slate-200">
        {!from ? (
          <p className="px-4 py-10 text-center text-[13px] text-slate-500">Nadie tiene fechas todavía. Pon fechas exactas a una fila o una fecha de inicio a las fases en la cabecera.</p>
        ) : (
          <div className="relative select-none" onPointerMove={move} onPointerUp={end} onPointerCancel={() => setDrag(null)}>
            <div className="flex h-8 border-b border-slate-200 bg-[#F7F7F6]">
              <div className="flex-shrink-0 border-r border-slate-200 px-3 text-[11px] font-medium leading-8 text-slate-500" style={{ width: LABEL_W }}>Persona</div>
              <div className="relative flex-1">
                {months.map((m) => <span key={m.left} className="absolute top-0 border-l border-slate-200 pl-1.5 text-[11px] leading-8 text-slate-500" style={{ left: m.left }}>{m.label}</span>)}
              </div>
            </div>
            {phases.length > 0 && (
              <div className="flex h-7 border-b border-slate-100">
                <div className="flex-shrink-0 border-r border-slate-200 px-3 text-[11px] leading-7 text-slate-400" style={{ width: LABEL_W }}>Fases</div>
                <div className="relative flex-1">
                  {phases.map(({ p, sp }) => (
                    <span key={p} className="absolute top-1.5 h-4 rounded px-1.5 text-[10.5px] font-medium leading-4 text-white" style={{ left: x(sp!.start), width: Math.max(dw, (daysBetween(sp!.start, sp!.end)) * dw), background: PHASE_COLOR[p], opacity: 0.85 }}>{PHASE_LABEL[p]}</span>
                  ))}
                </div>
              </div>
            )}
            {dated.map((row) => {
              const r = results[row.id];
              return (
                <div key={row.id} className="flex h-9 border-b border-slate-100 last:border-b-0 hover:bg-[#FAFAF9]">
                  <button onClick={() => onOpen(row.id)} className="flex-shrink-0 truncate border-r border-slate-200 px-3 text-left text-[12.5px] text-slate-800" style={{ width: LABEL_W }}>
                    {row.description || "Sin puesto"}{row.name && <span className="text-slate-400"> · {row.name}</span>}
                  </button>
                  <div className="relative flex-1">
                    {months.map((m) => <span key={m.left} className="absolute inset-y-0 border-l border-slate-100" style={{ left: m.left }} />)}
                    {r.spans.map((s) => {
                      const live = drag && drag.rowId === row.id && drag.index === s.index && drag.source === s.source ? drag : null;
                      const start = live && live.kind !== "right" ? addDays(s.start, live.delta) : s.start;
                      const endD = live && live.kind !== "left" ? addDays(s.end, live.delta) : s.end;
                      return (
                        <div key={`${s.source}${s.index}`} onPointerDown={(e) => begin(e, row.id, s.source, s.index, "move")}
                          title={`${PHASE_LABEL[s.phase]}: ${start.split("-").reverse().join("/")} a ${endD.split("-").reverse().join("/")}${s.source === "rel" ? " (relativo a la fase)" : ""}`}
                          className={`absolute top-2 h-5 rounded-md ${readOnly ? "" : "cursor-grab active:cursor-grabbing"} ${s.source === "rel" ? "bg-[repeating-linear-gradient(135deg,rgba(255,255,255,.18)_0_4px,transparent_4px_8px)]" : ""}`}
                          style={{ left: x(start), width: Math.max(dw, daysBetween(start, endD) * dw), backgroundColor: PHASE_COLOR[s.phase] }}>
                          {!readOnly && <span onPointerDown={(e) => begin(e, row.id, s.source, s.index, "left")} className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize rounded-l-md hover:bg-black/20" />}
                          {!readOnly && <span onPointerDown={(e) => begin(e, row.id, s.source, s.index, "right")} className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize rounded-r-md hover:bg-black/20" />}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {[{ title: "Sin fechas", list: undated }, { title: "Dailies", list: daily }].map(({ title, list }) => list.length > 0 && (
        <div key={title}>
          <p className="mb-2 text-[12px] font-semibold text-slate-900">{title}</p>
          <div className="flex flex-wrap gap-2">
            {list.map((row) => (
              <button key={row.id} onClick={() => onOpen(row.id)} className="rounded-lg border border-slate-200 px-3 py-2 text-left hover:border-slate-300">
                <span className="block text-[12.5px] text-slate-900">{row.description || "Sin puesto"}{row.name && <span className="text-slate-400"> · {row.name}</span>}</span>
                <span className="block text-[11.5px] text-slate-500">{whenSummary(row, header, values)} · {money(results[row.id]?.total || 0) || "0 €"}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
