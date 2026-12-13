"use client";

// ─── Disponibilidad ──────────────────────────────────────────────────────────
// Calendario de seis semanas con una fila por personaje del reparto y por
// localización, más una fila de festivos y descansos. Se marca con un clic
// (o arrastrando) qué días no se puede; los días que el plan ya ocupa salen
// en naranja y, si chocan con un día marcado, como conflicto. El plan de
// rodaje usa esto para sus avisos.

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { CalendarRange, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "@/lib/toast";
import { EmptyHint, PlanTabs, SectionPage } from "@/components/slate/ui";
import { numberCast } from "@/lib/slate/schedule";
import { planWarnings, scenesOfDay } from "@/lib/slate/planCheck";
import { updateSlateItem, usePlanSettings, useSlateItems, type DayItem, type SceneItem } from "@/lib/slate/production";

const WEEKS = 6;
const DOW = ["L", "M", "X", "J", "V", "S", "D"];

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const mondayOf = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  return addDays(iso, -((d.getUTCDay() + 6) % 7));
};
const todayIso = () => new Date().toISOString().slice(0, 10);
const monthLabel = (iso: string) => new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
const longDate = (iso: string) => new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

type RowKey = string; // "c:<id>", "l:<id>" o "h"

interface Row { key: RowKey; label: string; sub?: string; num?: number; unavailable: string[]; works: Map<string, number> }

export default function DisponibilidadPage() {
  const { draftId } = useParams<{ draftId: string }>();
  const { items: days, loading } = useSlateItems(draftId, "day");
  const { items: scenes } = useSlateItems(draftId, "scene");
  const { items: characters } = useSlateItems(draftId, "character");
  const { items: locations } = useSlateItems(draftId, "location");
  const { settings, save } = usePlanSettings(draftId);

  // Ventana: desde el lunes de la primera fecha de rodaje (o de hoy)
  const firstDate = useMemo(() => days.map((d) => d.date).filter(Boolean).sort()[0] || todayIso(), [days]);
  const [start, setStart] = useState<string | null>(null);
  const from = start || mondayOf(firstDate);
  const dates = useMemo(() => Array.from({ length: WEEKS * 7 }, (_, i) => addDays(from, i)), [from]);

  // Qué día de rodaje cae en cada fecha
  const sorted = useMemo(() => [...days].sort((a, b) => a.order - b.order), [days]);
  const dayByDate = useMemo(() => {
    const m = new Map<string, { day: DayItem; n: number; scenes: SceneItem[] }>();
    sorted.forEach((d, i) => { if (d.date && !m.has(d.date)) m.set(d.date, { day: d, n: i + 1, scenes: scenesOfDay(scenes, d.id) }); });
    return m;
  }, [sorted, scenes]);

  const rows = useMemo(() => {
    const cast = numberCast(characters, scenes);
    const rest = characters.filter((c) => !cast.some((x) => x.id === c.id)).sort((a, b) => a.order - b.order);
    const charRows: Row[] = [...cast.map((c) => ({ ...c, number: c.number as number | undefined })), ...rest.map((c) => ({ ...c, number: undefined }))].map((c) => {
      const works = new Map<string, number>();
      for (const [date, info] of dayByDate) if (info.scenes.some((s) => s.characterIds.includes(c.id))) works.set(date, info.n);
      return { key: `c:${c.id}`, label: c.name, sub: c.actor || undefined, num: c.number, unavailable: c.unavailable || [], works };
    });
    const locRows: Row[] = [...locations].sort((a, b) => a.order - b.order).map((l) => {
      const works = new Map<string, number>();
      for (const [date, info] of dayByDate) if (info.scenes.some((s) => s.locationId === l.id)) works.set(date, info.n);
      return { key: `l:${l.id}`, label: l.name, sub: l.status !== "Confirmada" ? l.status : undefined, unavailable: l.unavailable || [], works };
    });
    return { charRows, locRows };
  }, [characters, locations, scenes, dayByDate]);

  // Pintar arrastrando: se acumula en local y se guarda al soltar
  const [draft, setDraft] = useState<Record<RowKey, string[]>>({});
  const paint = useRef<{ key: RowKey; add: boolean } | null>(null);
  const current = (row: { key: RowKey; unavailable: string[] }) => draft[row.key] ?? row.unavailable;
  const holidays = draft.h ?? settings.holidays;

  const apply = (key: RowKey, base: string[], date: string, add: boolean) => {
    const set = new Set(draft[key] ?? base);
    if (add) set.add(date); else set.delete(date);
    setDraft((d) => ({ ...d, [key]: [...set].sort() }));
  };
  const down = (key: RowKey, base: string[], date: string) => {
    const add = !(draft[key] ?? base).includes(date);
    paint.current = { key, add };
    apply(key, base, date, add);
  };
  const enter = (key: RowKey, base: string[], date: string) => {
    if (paint.current?.key === key) apply(key, base, date, paint.current.add);
  };

  useEffect(() => {
    const up = async () => {
      if (!paint.current) return;
      paint.current = null;
      const entries = Object.entries(draft);
      if (!entries.length) return;
      try {
        await Promise.all(entries.map(([key, list]) =>
          key === "h" ? save({ holidays: list }) : updateSlateItem(draftId, key.slice(2), { unavailable: list })));
      } catch {
        toast.error("No se ha podido guardar la disponibilidad");
      }
      setDraft({});
    };
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, [draft, draftId, save]);

  // Avisos de disponibilidad del plan (con lo guardado)
  const warnings = useMemo(() => planWarnings({ days, scenes, characters, locations }, settings)
    .filter((w) => w.kind === "cast" || w.kind === "location" || w.kind === "holiday" || w.kind === "date"), [days, scenes, characters, locations, settings]);

  // Meses de la cabecera
  const months = useMemo(() => {
    const out: { label: string; span: number }[] = [];
    for (const d of dates) {
      const label = monthLabel(d);
      if (out.at(-1)?.label === label) out.at(-1)!.span++; else out.push({ label, span: 1 });
    }
    return out;
  }, [dates]);

  const empty = !loading && characters.length === 0 && locations.length === 0;
  const cols = `minmax(200px,240px) repeat(${dates.length}, minmax(20px,1fr))`;

  return (
    <SectionPage title="Plan de rodaje" tabs={<PlanTabs draftId={draftId} active="disponibilidad" />} actions={!empty && (
      <div className="flex items-center gap-1">
        <button onClick={() => setStart(addDays(from, -7))} aria-label="Semana anterior" className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900"><ChevronLeft size={15} /></button>
        <button onClick={() => setStart(null)} className="h-8 rounded-lg border border-slate-200 px-3 text-[12px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900">Inicio del rodaje</button>
        <button onClick={() => setStart(addDays(from, 7))} aria-label="Semana siguiente" className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900"><ChevronRight size={15} /></button>
      </div>
    )}>
      {empty ? (
        <EmptyHint icon={CalendarRange} title="Añade personajes y localizaciones para marcar qué días no están disponibles" />
      ) : (
        <>
          <div className="select-none overflow-x-auto rounded-lg border border-slate-200">
            <div className="min-w-[1060px]">
              {/* Meses */}
              <div className="grid border-b border-slate-200 bg-[#FAFAF9] text-[11px] text-slate-500" style={{ gridTemplateColumns: cols }}>
                <div />
                {months.map((m, i) => <div key={i} className="truncate border-l border-slate-200 px-1.5 py-1 first-letter:uppercase" style={{ gridColumn: `span ${m.span}` }}>{m.label}</div>)}
              </div>
              {/* Días */}
              <div className="grid border-b border-slate-300 bg-[#FAFAF9]" style={{ gridTemplateColumns: cols }}>
                <div className="px-3 py-1 text-[11px] text-slate-400 self-end">Días de rodaje en naranja</div>
                {dates.map((d, i) => {
                  const shoot = dayByDate.get(d);
                  const weekend = i % 7 >= 5;
                  return (
                    <div key={d} title={`${longDate(d)}${shoot ? ` · Día ${shoot.n} de rodaje` : ""}`}
                      className={`flex flex-col items-center border-l py-1 leading-none ${i % 7 === 0 ? "border-slate-300" : "border-slate-100"} ${weekend ? "bg-slate-100/70" : ""}`}>
                      <span className="text-[9.5px] text-slate-400">{DOW[i % 7]}</span>
                      <span className={`mt-0.5 text-[11px] tabular-nums ${d === todayIso() ? "font-bold text-slate-900" : "text-slate-600"}`}>{Number(d.slice(8))}</span>
                      <span className={`mt-1 h-[14px] min-w-[16px] rounded-sm px-0.5 text-center text-[9.5px] font-semibold leading-[14px] tabular-nums ${shoot ? "bg-[#E2762D] text-white" : ""}`}>{shoot ? shoot.n : ""}</span>
                    </div>
                  );
                })}
              </div>

              {/* Festivos y descansos */}
              <GridRow cols={cols} label="Festivos y descansos" sub="Sin rodaje" dates={dates}
                cell={(d) => {
                  const off = holidays.includes(d);
                  const clash = off && dayByDate.has(d);
                  return { state: clash ? "clash" : off ? "off" : dayByDate.has(d) ? "work" : "free", label: dayByDate.get(d)?.n };
                }}
                onDown={(d) => down("h", settings.holidays, d)} onEnter={(d) => enter("h", settings.holidays, d)} />

              {rows.charRows.length > 0 && <GroupLabel cols={cols}>Reparto</GroupLabel>}
              {rows.charRows.map((r) => {
                const un = current(r);
                return (
                  <GridRow key={r.key} cols={cols} label={r.label} sub={r.sub} num={r.num} dates={dates}
                    cell={(d) => {
                      const off = un.includes(d);
                      const w = r.works.get(d);
                      return { state: off && w ? "clash" : off ? "off" : w ? "work" : "free", label: w };
                    }}
                    onDown={(d) => down(r.key, r.unavailable, d)} onEnter={(d) => enter(r.key, r.unavailable, d)} />
                );
              })}

              {rows.locRows.length > 0 && <GroupLabel cols={cols}>Localizaciones</GroupLabel>}
              {rows.locRows.map((r) => {
                const un = current(r);
                return (
                  <GridRow key={r.key} cols={cols} label={r.label} sub={r.sub} dates={dates}
                    cell={(d) => {
                      const off = un.includes(d);
                      const w = r.works.get(d);
                      return { state: off && w ? "clash" : off ? "off" : w ? "work" : "free", label: w };
                    }}
                    onDown={(d) => down(r.key, r.unavailable, d)} onEnter={(d) => enter(r.key, r.unavailable, d)} />
                );
              })}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-slate-500">
            <Legend state="work">Rueda ese día</Legend>
            <Legend state="off">No disponible</Legend>
            <Legend state="clash">Conflicto</Legend>
            <span className="text-slate-400">Haz clic o arrastra sobre los días para marcarlos o desmarcarlos.</span>
          </div>

          {warnings.length > 0 && (
            <div className="mt-6 overflow-hidden rounded-lg border border-slate-200">
              <div className="border-b border-slate-200 bg-[#FAFAF9] px-3 py-2 text-[12px] font-semibold text-slate-900">Conflictos con el plan</div>
              <ul className="divide-y divide-slate-100">
                {warnings.map((w, i) => (
                  <li key={i} className="flex items-center gap-2.5 px-3 py-2 text-[12.5px] text-slate-700">
                    <span className="h-2 w-2 flex-shrink-0 rounded-full bg-[#C2410C]" />{w.text}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </SectionPage>
  );
}

type CellState = "free" | "work" | "off" | "clash";

const HATCH = "repeating-linear-gradient(135deg, #CBD5E1 0 2px, transparent 2px 5px)";
const CLASH = "repeating-linear-gradient(135deg, #C2410C 0 2px, #FDBA8C 2px 5px)";

function cellStyle(state: CellState): React.CSSProperties {
  if (state === "work") return { background: "#E2762D" };
  if (state === "off") return { background: HATCH, backgroundColor: "#F1F5F9" };
  if (state === "clash") return { background: CLASH };
  return {};
}

function GridRow({ cols, label, sub, num, dates, cell, onDown, onEnter }: {
  cols: string; label: string; sub?: string; num?: number; dates: string[];
  cell: (d: string) => { state: CellState; label?: number };
  onDown: (d: string) => void; onEnter: (d: string) => void;
}) {
  return (
    <div className="group/row grid border-b border-slate-100 last:border-b-0 hover:bg-[#FAFAF9]" style={{ gridTemplateColumns: cols }}>
      <div className="flex min-w-0 items-center gap-2 px-3 py-1.5 text-[12.5px]">
        {num !== undefined && <span className="w-5 flex-shrink-0 text-right text-[11px] tabular-nums text-slate-400">{num}</span>}
        <span className="truncate font-medium text-slate-900">{label}</span>
        {sub && <span className="truncate text-slate-400">{sub}</span>}
      </div>
      {dates.map((d, i) => {
        const c = cell(d);
        return (
          <div key={d} onMouseDown={(e) => { e.preventDefault(); onDown(d); }} onMouseEnter={() => onEnter(d)}
            className={`flex cursor-pointer items-center justify-center border-l p-[3px] ${i % 7 === 0 ? "border-slate-300" : "border-slate-100"} ${i % 7 >= 5 ? "bg-slate-100/50" : ""}`}>
            <span className={`flex h-[18px] w-full items-center justify-center rounded-[3px] text-[9.5px] font-semibold tabular-nums transition-colors ${c.state === "free" ? "hover:bg-slate-200/70" : ""} ${c.state === "work" || c.state === "clash" ? "text-white" : "text-transparent"}`}
              style={cellStyle(c.state)}>
              {c.state === "work" ? c.label : c.state === "clash" ? "!" : ""}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function GroupLabel({ cols, children }: { cols: string; children: React.ReactNode }) {
  return (
    <div className="grid border-b border-slate-200 bg-[#FAFAF9]" style={{ gridTemplateColumns: cols }}>
      <div className="px-3 py-1 text-[11px] font-semibold text-slate-500">{children}</div>
    </div>
  );
}

function Legend({ state, children }: { state: CellState; children: React.ReactNode }) {
  return <span className="flex items-center gap-1.5"><span className="h-3 w-4 rounded-[3px] ring-1 ring-black/5" style={cellStyle(state)} />{children}</span>;
}
