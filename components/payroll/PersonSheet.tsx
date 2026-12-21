"use client";

// ─── Hoja de nómina de una persona ──────────────────────────────────────────
// Todo lo de una persona en un mes, de arriba abajo y en el orden en que se
// rellena: salario, días (un concepto por fila, un día por columna) y el resto
// de importes en una sola lista con buscador. Lo de "cada mes" y lo de "solo
// este mes" es la misma fila con un interruptor.

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Plus, Search, Trash2 } from "lucide-react";
import { AnchoredPanel, Button, Field, Input, Select, Textarea } from "@/components/ds";
import {
  AMOUNT_COLUMNS, DAY_STATES, GROUPS, PERIODICITIES, addDays, cutGroupOfItem, dayDiff, fmtDay, fullName, ibanValid, itemRate,
  monthEnd, monthStart, parseIso, personEnd, projectKey,
  type CutGroup, type GroupId, type Line, type MonthDays, type PayrollSettings, type PersonRun, type Window,
} from "@/lib/payroll/model";
import { cellOf, type CellChange } from "@/components/payroll/DaysGrid";

const NF = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions);
const eur = (n: number) => NF.format(n);
const numOrNull = (v: string) => { if (!v.trim()) return null; const n = parseFloat(v.replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
const DOW = ["D", "L", "M", "X", "J", "V", "S"];
const dowOf = (s: string) => { const { y, m0, d } = parseIso(s); return new Date(Date.UTC(y, m0, d)).getUTCDay(); };

/** Input que guarda al salir (o con Enter). */
function Lazy({ value, onSave, ...rest }: { value: string; onSave: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <Input {...rest} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v !== value) onSave(v); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />;
}

// ─── Conceptos ──────────────────────────────────────────────────────────────

export interface Concept { key: string; code?: string; label: string; group: GroupId }

export function conceptList(s: PayrollSettings): Concept[] {
  const out: Concept[] = AMOUNT_COLUMNS.filter((c) => !s.hiddenColumns.includes(String(c.code)))
    .map((c) => ({ key: String(c.code), code: String(c.code), label: c.label, group: c.group }));
  s.projectConcepts.forEach((c, i) => { if (c.label) out.push({ key: projectKey("p", i), code: c.code ? String(c.code) : undefined, label: c.label, group: "proyecto" }); });
  s.projectDiscounts.forEach((c, i) => { if (c.label) out.push({ key: projectKey("d", i), code: c.code ? String(c.code) : undefined, label: c.label, group: "descuentos" }); });
  return out;
}

function ConceptPicker({ concepts, onPick, onClose }: { concepts: Concept[]; onPick: (k: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return concepts.filter((c) => !t || `${c.code || ""} ${c.label} ${GROUPS.find((g) => g.id === c.group)?.label}`.toLowerCase().includes(t));
  }, [q, concepts]);
  useEffect(() => setHi(0), [q]);
  useEffect(() => {
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, [onClose]);
  let lastGroup = "";
  return (
    <AnchoredPanel className="w-[340px] rounded-lg border border-slate-200 bg-white shadow-lg">
      <div ref={box}>
        <div className="relative border-b border-slate-100 p-2">
          <Search size={14} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input autoFocus aria-label="Buscar concepto" placeholder="Buscar por nombre o código" value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(list.length - 1, h + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
              if (e.key === "Enter" && list[hi]) onPick(list[hi].key);
              if (e.key === "Escape") onClose();
            }} className="h-8 pl-8" />
        </div>
        <div className="max-h-[320px] overflow-y-auto p-1">
          {list.length === 0 && <p className="px-3 py-4 text-center text-xs text-slate-500">Ningún concepto coincide</p>}
          {list.map((c, i) => {
            const head = c.group !== lastGroup ? GROUPS.find((g) => g.id === c.group)?.label : null;
            lastGroup = c.group;
            return (
              <div key={c.key}>
                {head && <p className="px-2.5 pb-1 pt-2 text-[11px] font-medium text-slate-400">{head}</p>}
                <button onMouseEnter={() => setHi(i)} onClick={() => onPick(c.key)}
                  className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] ${i === hi ? "bg-slate-100" : ""}`}>
                  <span className="w-9 flex-shrink-0 font-mono text-[11px] text-slate-400">{c.code || ""}</span>
                  <span className="truncate text-slate-900">{c.label}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </AnchoredPanel>
  );
}

// ─── Hoja ───────────────────────────────────────────────────────────────────

export function PersonSheet({ line, runKey, run, settings, days, onRun, onPerson, onCrew, onCells }: {
  line: Line;
  runKey: string;
  run: PersonRun;
  settings: PayrollSettings;
  days: Record<string, MonthDays>;
  onRun: (patch: Partial<PersonRun>) => void;
  onPerson: (patch: Record<string, unknown>) => void;   // payrollPeople
  onCrew: (patch: Record<string, unknown>) => void;     // crew
  onCells: (changes: CellChange[]) => void;
}) {
  const p = line.person;
  const concepts = useMemo(() => conceptList(settings), [settings]);
  const conceptOf = (k: string) => concepts.find((c) => c.key === k) || { key: k, label: k, group: "complementos" as GroupId };
  const [picking, setPicking] = useState(false);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [more, setMore] = useState(false);

  // Importes de la lista: los fijos (cada mes) y los de este mes, por concepto.
  const fixed = p.fixed || {};
  const monthly = run.amounts || {};
  const listKeys = useMemo(() => {
    const ks = [...new Set([...Object.keys(fixed), ...Object.keys(monthly)])];
    const order = (k: string) => { const i = concepts.findIndex((c) => c.key === k); return i < 0 ? 999 : i; };
    return ks.sort((a, b) => order(a) - order(b));
  }, [fixed, monthly, concepts]);

  const setAmount = (k: string, v: number, every: boolean) => {
    if (every) onPerson({ fixed: { ...fixed, [k]: v } });
    else onRun({ amounts: { ...monthly, [k]: v } });
  };
  const removeAmount = (k: string) => {
    if (k in fixed) { const f = { ...fixed }; delete f[k]; onPerson({ fixed: f }); }
    if (k in monthly) { const a = { ...monthly }; delete a[k]; onRun({ amounts: a }); }
  };
  const toggleEvery = (k: string, every: boolean) => {
    const v = (fixed[k] || 0) + (monthly[k] || 0);
    const f = { ...fixed }, a = { ...monthly };
    delete f[k]; delete a[k];
    if (every) f[k] = v; else a[k] = v;
    onPerson({ fixed: f });
    onRun({ amounts: a });
  };

  const T = p.periodicity;
  const salaryNote = T === "Mensual"
    ? `${line.daysAlta ?? 0} días de alta${line.comp ? ` − ${line.comp} de compensación` : ""}${line.salaryDay != null ? ` × ${eur(line.salaryDay)}` : ""}`
    : T === "Cerrado" ? "Importe cerrado"
    : T ? `${line.worked} ${line.worked === 1 ? "día" : "días"}${line.holidaysOff ? ` (${line.holidaysOff} festivo no trabajado)` : ""}${line.salaryDay != null ? ` × ${eur(line.salaryDay)}` : ""}`
    : "Falta la periodicidad";

  const end = personEnd(p);
  const leavesThisMonth = !!end && end >= monthStart(runKey) && end <= monthEnd(runKey);

  return (
    <div className="min-w-0 text-[13px]">
      {/* Cabecera */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold tracking-tight text-slate-900">{fullName(p) || "Sin nombre"}</h2>
          <p className="truncate text-xs text-slate-500">{[p.role, p.department || "Sin departamento", p.periodicity].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex items-end gap-6 text-right">
          {line.totalDiscounts > 0 && (
            <div><p className="text-xs text-slate-500">Anticipos y descuentos</p><p className="tabular-nums text-slate-700">−{eur(line.totalDiscounts)}</p></div>
          )}
          <div><p className="text-xs text-slate-500">Total bruto</p><p className="text-xl font-semibold tabular-nums tracking-tight text-slate-900">{eur(line.totalGross)}</p></div>
        </div>
      </div>

      {(line.issues.length > 0 || line.warnings.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {line.issues.map((t) => <span key={t} className="rounded-md bg-rose-50 px-2 py-0.5 text-xs text-rose-700">{t}</span>)}
          {line.warnings.map((t) => <span key={t} className="rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-800">{t}</span>)}
        </div>
      )}

      {/* 1 · Salario */}
      <Block title="Salario" total={line.gross}>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Salario pactado">
            <Lazy inputMode="decimal" aria-label="Salario pactado" value={p.salary != null ? String(p.salary).replace(".", ",") : ""} onSave={(v) => onCrew({ salaryAmount: numOrNull(v) })} className="w-32 text-right tabular-nums" />
          </Field>
          <Field label="Periodicidad">
            <div className="w-32">
              <Select value={p.periodicity} onChange={(e) => {
                const v = e.target.value;
                onPerson({ periodicity: v });
                if (v === "Mensual" || v === "Semanal") onCrew({ salaryType: v === "Mensual" ? "monthly" : "weekly" });
              }}>
                <option value="">Sin indicar</option>
                {PERIODICITIES.map((x) => <option key={x} value={x}>{x}</option>)}
              </Select>
            </div>
          </Field>
          <p className="pb-2 text-slate-500">{salaryNote}</p>
        </div>
        {(overrideOpen || run.salaryOverride != null || run.workedOverride != null || run.compOverride != null || run.itOverride != null) ? (
          <div className="mt-3 flex flex-wrap items-end gap-3 rounded-md bg-[#FAFAFA] p-3">
            <Field label="Salario solo este mes"><Lazy inputMode="decimal" placeholder={p.salary != null ? eur(p.salary) : ""} value={run.salaryOverride != null ? String(run.salaryOverride).replace(".", ",") : ""} onSave={(v) => onRun({ salaryOverride: numOrNull(v) })} className="w-32 text-right tabular-nums" /></Field>
            <Field label="Días trabajados"><Lazy inputMode="numeric" placeholder={String(line.worked)} value={run.workedOverride != null ? String(run.workedOverride) : ""} onSave={(v) => onRun({ workedOverride: numOrNull(v) })} className="w-20 text-right tabular-nums" /></Field>
            <Field label="Compensación"><Lazy inputMode="numeric" placeholder={String(line.comp)} value={run.compOverride != null ? String(run.compOverride) : ""} onSave={(v) => onRun({ compOverride: numOrNull(v) })} className="w-20 text-right tabular-nums" /></Field>
            <Field label="Días de IT"><Lazy inputMode="numeric" placeholder={String(line.itDays)} value={run.itOverride != null ? String(run.itOverride) : ""} onSave={(v) => onRun({ itOverride: numOrNull(v) })} className="w-20 text-right tabular-nums" /></Field>
            <p className="pb-2 text-xs text-slate-500">Vacío = lo que sale de los días</p>
          </div>
        ) : (
          <button onClick={() => setOverrideOpen(true)} className="mt-2 text-xs text-slate-500 hover:text-slate-900">Ajustar solo este mes</button>
        )}
      </Block>

      {/* 2 · Días */}
      <DaysBlock line={line} settings={settings} days={days} onCells={onCells} />

      {/* 3 · Otros importes */}
      <Block title="Complementos, pluses y anticipos" total={null}>
        {listKeys.length > 0 && (
          <div className="mb-2 overflow-hidden rounded-md border border-slate-200">
            <div className="grid grid-cols-[minmax(0,1fr)_120px_92px_32px] items-center gap-2 border-b border-slate-200 bg-[#FAFAFA] px-3 py-1.5 text-[11px] text-slate-500">
              <span>Concepto</span><span className="text-right">Importe</span><span className="text-center">Cada mes</span><span />
            </div>
            {listKeys.map((k) => {
              const c = conceptOf(k);
              const every = k in fixed && !(k in monthly);
              const both = k in fixed && k in monthly;
              const value = (fixed[k] || 0) + (monthly[k] || 0);
              const disc = c.group === "descuentos";
              return (
                <div key={k} className="grid grid-cols-[minmax(0,1fr)_120px_92px_32px] items-center gap-2 border-b border-slate-100 px-3 py-1 last:border-0">
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="w-9 flex-shrink-0 font-mono text-[11px] text-slate-400">{c.code || ""}</span>
                    <span className="truncate text-slate-900">{c.label}</span>
                    {disc && <span className="text-[11px] text-slate-400">descuento</span>}
                  </span>
                  <Lazy autoFocus={focusKey === k} aria-label={c.label} inputMode="decimal" value={value ? String(value).replace(".", ",") : ""}
                    onSave={(v) => { const n = numOrNull(v) || 0; if (both) { onRun({ amounts: { ...monthly, [k]: n - (fixed[k] || 0) } }); } else setAmount(k, n, every); setFocusKey(null); }}
                    className="h-8 text-right tabular-nums" />
                  <span className="flex justify-center">
                    <Switch on={every} label={`${c.label} cada mes`} onChange={(v) => toggleEvery(k, v)} />
                  </span>
                  <button aria-label={`Quitar ${c.label}`} onClick={() => removeAmount(k)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-900"><Trash2 size={14} /></button>
                </div>
              );
            })}
          </div>
        )}
        <div className="relative inline-block">
          <Button size="sm" onClick={() => setPicking((x) => !x)}><Plus size={13} /> Añadir concepto</Button>
          {picking && (
            <ConceptPicker concepts={concepts.filter((c) => !listKeys.includes(c.key))} onClose={() => setPicking(false)}
              onPick={(k) => { setPicking(false); setFocusKey(k); onRun({ amounts: { ...monthly, [k]: 0 } }); }} />
          )}
        </div>
      </Block>

      {/* 4 · Notas para la gestoría */}
      <Block title="Notas para la gestoría" total={null}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Desglose nómina"><Textarea rows={2} defaultValue={run.breakdown || ""} onBlur={(e) => { if (e.target.value !== (run.breakdown || "")) onRun({ breakdown: e.target.value }); }} /></Field>
          <Field label="Comentarios"><Textarea rows={2} defaultValue={run.comment || ""} onBlur={(e) => { if (e.target.value !== (run.comment || "")) onRun({ comment: e.target.value }); }} /></Field>
        </div>
      </Block>

      {/* 5 · Datos, tarifas y liquidación (plegado) */}
      <section className="mt-6 border-t border-slate-200 pt-4">
        <button onClick={() => setMore((m) => !m)} aria-expanded={more} className="flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900">
          <ChevronRight size={13} className={`transition-transform ${more ? "rotate-90" : ""}`} /> Datos de la persona, tarifas propias y liquidación
        </button>
        {more && (
          <div className="mt-4 space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Field label="Nombre"><Lazy value={p.firstName} onSave={(v) => onCrew({ firstName: v.trim() })} /></Field>
              <Field label="DNI / NIE / Pasaporte"><Lazy value={p.dni} onSave={(v) => onCrew({ dni: v.trim().toUpperCase() })} /></Field>
              <Field label="% IRPF"><Lazy inputMode="decimal" value={p.irpf != null ? String(p.irpf) : ""} onSave={(v) => onCrew({ irpfRate: numOrNull(v) })} /></Field>
              <Field label="Embargo">
                <Select value={p.embargo ? "si" : "no"} onChange={(e) => onPerson({ embargo: e.target.value === "si" })}>
                  <option value="no">No</option><option value="si">Sí</option>
                </Select>
              </Field>
              <Field label="Alta en SS"><Lazy type="date" value={p.startDate} onSave={(v) => onCrew({ startDate: v })} /></Field>
              <Field label="Baja estimada"><Lazy type="date" value={p.endDateApprox} onSave={(v) => onCrew({ endDateApprox: v })} /></Field>
              <Field label="Baja definitiva"><Lazy type="date" value={p.ssEndDate} onSave={(v) => onPerson({ ssEndDate: v })} /></Field>
              <Field label="Horas pactadas"><Lazy inputMode="decimal" value={p.agreedHours != null ? String(p.agreedHours) : ""} onSave={(v) => onPerson({ agreedHours: numOrNull(v) })} /></Field>
              <Field label="IBAN" className="col-span-2"><Lazy value={p.iban} onSave={(v) => onCrew({ bankAccount: v.replace(/\s+/g, "").toUpperCase() })} className={p.iban && !ibanValid(p.iban) ? "border-rose-300" : ""} /></Field>
              <Field label="Cuenta"><Lazy className="font-mono" value={p.budgetAccount} onSave={(v) => onPerson({ budgetAccount: v.trim() })} /></Field>
              <Field label="Código control"><Lazy className="font-mono" value={p.controlCode} onSave={(v) => onPerson({ controlCode: v.trim() })} /></Field>
              <Field label="Job title"><Lazy value={p.jobTitle} onSave={(v) => onPerson({ jobTitle: v.trim() })} /></Field>
              <Field label="ID período"><Lazy className="font-mono" value={p.periodId} onSave={(v) => onPerson({ periodId: v.trim() })} /></Field>
            </div>

            <div>
              <h4 className="mb-2 text-xs font-medium text-slate-500">Tarifas propias</h4>
              <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 lg:grid-cols-3">
                {settings.items.filter((i) => i.active).map((it) => (
                  <label key={it.id} className="flex items-center justify-between gap-2">
                    <span className="truncate text-slate-700">{it.label}</span>
                    <Lazy aria-label={`Tarifa ${it.label}`} inputMode="decimal" placeholder={eur(p.artistic && it.rateArtistic != null ? it.rateArtistic : it.rate)} value={p.rates[it.id] != null ? String(p.rates[it.id]).replace(".", ",") : ""}
                      onSave={(v) => { const r = { ...p.rates }; const n = numOrNull(v); if (n == null) delete r[it.id]; else r[it.id] = n; onPerson({ rates: r }); }} className="h-8 w-24 text-right tabular-nums" />
                  </label>
                ))}
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-xs font-medium text-slate-500">Liquidación</h4>
              <div className="flex flex-wrap items-center gap-2">
                {leavesThisMonth && run.to !== end && <Button size="sm" onClick={() => onRun({ to: end })}>Liquidar hasta su baja ({fmtDay(end)})</Button>}
                <label className="flex items-center gap-2 text-xs text-slate-500">Variables hasta
                  <Input type="date" aria-label="Fin de variables" value={run.to || ""} onChange={(e) => onRun({ to: e.target.value || undefined })} className="h-8 w-36" />
                </label>
                {run.to && <Button size="sm" variant="ghost" onClick={() => onRun({ to: undefined })}>Como el equipo</Button>}
              </div>
              {run.to && <p className="mt-1.5 text-xs text-slate-500">Sus días hasta el {fmtDay(run.to)} van en esta nómina. La siguiente empieza el día después.</p>}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function Block({ title, total, children }: { title: string; total: number | null; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-xs font-medium text-slate-500">{title}</h3>
        {total != null && <span className="tabular-nums font-medium text-slate-900">{eur(total)}</span>}
      </div>
      {children}
    </section>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative h-[18px] w-8 rounded-full transition-colors ${on ? "bg-slate-900" : "bg-slate-200"}`}>
      <span className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow transition-[left] ${on ? "left-[16px]" : "left-[2px]"}`} />
    </button>
  );
}

// ─── Días: un concepto por fila, un día por columna ─────────────────────────

interface Row { id: string; label: string; short: string; unit: "day" | "km" | "hour"; state: boolean; win: Window; rate: number | null; code?: number }

function DaysBlock({ line, settings, days, onCells }: { line: Line; settings: PayrollSettings; days: Record<string, MonthDays>; onCells: (c: CellChange[]) => void }) {
  const p = line.person;
  const end = personEnd(p);
  const rows: Row[] = useMemo(() => [
    ...DAY_STATES.map((s) => ({ id: s.id, label: s.label, short: s.short, unit: "day" as const, state: true, win: line.windows.dias, rate: null })),
    ...settings.items.filter((i) => i.active).map((i) => {
      const g: CutGroup = cutGroupOfItem(i);
      return { id: i.id, label: i.label, short: i.short, unit: i.unit, state: false, win: line.windows[g], rate: itemRate(i, p), code: i.code };
    }),
  ], [settings.items, line.windows, p]);

  const range = useMemo(() => ({
    from: rows.reduce((a, r) => (r.win.from < a ? r.win.from : a), rows[0].win.from),
    to: rows.reduce((a, r) => (r.win.to > a ? r.win.to : a), rows[0].win.to),
  }), [rows]);
  const dates = useMemo(() => {
    const n = Math.max(0, Math.min(62, dayDiff(range.from, range.to) + 1));
    return Array.from({ length: n }, (_, i) => addDays(range.from, i));
  }, [range]);

  // Cantidad por defecto de km y horas (al marcar un día)
  const [qty, setQty] = useState<Record<string, number>>({});
  const [showAll, setShowAll] = useState(false);

  // Pintado con arrastre
  const [draft, setDraft] = useState<Map<string, CellChange>>(new Map());
  const paint = useRef<{ row: Row; add: boolean } | null>(null);
  const draftRef = useRef(draft); draftRef.current = draft;
  const cur = (d: string) => draft.get(d)?.cell || cellOf(days, p.id, d);
  const set = (row: Row, d: string, add: boolean) => {
    if (d < row.win.from || d > row.win.to) return;
    const base = { ...(draftRef.current.get(d)?.cell || cellOf(days, p.id, d)) };
    if (add) base[row.id] = row.unit === "day" ? 1 : qty[row.id] || 1; else delete base[row.id];
    setDraft((m) => new Map(m).set(d, { memberId: p.id, date: d, cell: base }));
  };
  useEffect(() => {
    const up = () => {
      if (!paint.current) return;
      paint.current = null;
      const ch = [...draftRef.current.values()];
      setDraft(new Map());
      if (ch.length) onCells(ch);
    };
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, [onCells]);

  const outOfAlta = (d: string) => (p.startDate && d < p.startDate) || (end && d > end);
  const countOf = (row: Row) => dates.reduce((a, d) => a + (d >= row.win.from && d <= row.win.to ? Number(cur(d)[row.id]) || 0 : 0), 0);

  /** Copia los días trabajados a la fila (o marca los laborables, en "Trabajado"). */
  const fill = (row: Row) => {
    const ch: CellChange[] = [];
    for (const d of dates) {
      if (d < row.win.from || d > row.win.to || outOfAlta(d)) continue;
      const c = cellOf(days, p.id, d);
      if (c[row.id]) continue;
      const dow = dowOf(d);
      const ok = row.id === "w" ? dow !== 0 && dow !== 6 : !!c.w;
      if (ok) ch.push({ memberId: p.id, date: d, cell: { ...c, [row.id]: row.unit === "day" ? 1 : qty[row.id] || 1 } });
    }
    if (ch.length) onCells(ch);
  };
  const clear = (row: Row) => {
    const ch: CellChange[] = [];
    for (const d of dates) {
      const c = cellOf(days, p.id, d);
      if (d < row.win.from || d > row.win.to || !c[row.id]) continue;
      const n = { ...c }; delete n[row.id];
      ch.push({ memberId: p.id, date: d, cell: n });
    }
    if (ch.length) onCells(ch);
  };

  // Por defecto solo las filas con algo apuntado, más Trabajado y las dietas básicas
  const visible = rows.filter((r) => showAll || r.id === "w" || countOf(r) > 0 || ["comida", "dieta", "mediaDieta", "alojamiento", "km"].includes(r.id));
  const hidden = rows.length - visible.length;
  const daysTotal = rows.reduce((a, r) => a + (r.rate != null ? countOf(r) * r.rate : 0), 0);

  return (
    <section className="mt-6">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-xs font-medium text-slate-500">Días, dietas y gastos <span className="font-normal text-slate-400">· clic para marcar, arrastra para varios días</span></h3>
        <span className="tabular-nums font-medium text-slate-900">{eur(daysTotal)}</span>
      </div>
      <div className="overflow-x-auto rounded-md border border-slate-200 select-none">
        <table className="border-collapse text-[11px]">
          <thead>
            <tr className="border-b border-slate-200 bg-[#FAFAFA]">
              <th className="sticky left-0 z-10 min-w-[210px] border-r border-slate-200 bg-[#FAFAFA] px-3 py-1 text-left text-[11px] font-medium text-slate-500">Concepto</th>
              {dates.map((d, i) => {
                const w = dowOf(d), wk = w === 0 || w === 6;
                const newMonth = i > 0 && d.slice(0, 7) !== dates[i - 1].slice(0, 7);
                return (
                  <th key={d} className={`w-[24px] min-w-[24px] px-0 py-0.5 text-center font-normal ${newMonth ? "border-l-2 border-slate-300" : ""}`}>
                    <div className={`text-[9px] ${wk ? "text-slate-300" : "text-slate-400"}`}>{DOW[w]}</div>
                    <div className={`tabular-nums ${wk ? "text-slate-400" : "text-slate-700"}`}>{Number(d.slice(8))}</div>
                  </th>
                );
              })}
              <th className="sticky right-0 z-10 min-w-[150px] border-l border-slate-200 bg-[#FAFAFA] px-3 text-right text-[11px] font-medium text-slate-500">Importe</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const n = countOf(row);
              return (
                <tr key={row.id} className={`group border-b border-slate-100 last:border-0 ${row.id === "it" ? "border-b-slate-200" : ""}`}>
                  <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-0.5">
                    <span className="flex items-center gap-1.5">
                      <span className={`text-[13px] ${row.state ? "text-slate-500" : "text-slate-900"}`}>{row.label}</span>
                      {row.unit !== "day" && (
                        <input aria-label={`${row.unit === "km" ? "Km" : "Horas"} por día`} inputMode="decimal" placeholder={row.unit === "km" ? "km" : "h"}
                          value={qty[row.id] ? String(qty[row.id]) : ""} onChange={(e) => setQty((q) => ({ ...q, [row.id]: parseFloat(e.target.value.replace(",", ".")) || 0 }))}
                          className="h-5 w-10 rounded border border-slate-200 px-1 text-right text-[11px] tabular-nums outline-none focus:border-slate-900" />
                      )}
                      <span className="ml-auto flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                        {(row.id === "w" || !row.state) && (
                          <button onClick={() => fill(row)} title={row.id === "w" ? "Marcar de lunes a viernes" : "Marcar en todos los días trabajados"} className="rounded px-1 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 hover:text-slate-900">
                            {row.id === "w" ? "L a V" : "Rellenar"}
                          </button>
                        )}
                        {n > 0 && <button onClick={() => clear(row)} className="rounded px-1 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 hover:text-slate-900">Borrar</button>}
                      </span>
                    </span>
                  </td>
                  {dates.map((d, i) => {
                    const c = cur(d);
                    const inWin = d >= row.win.from && d <= row.win.to;
                    const on = !!c[row.id];
                    const w = dowOf(d), wk = w === 0 || w === 6;
                    const newMonth = i > 0 && d.slice(0, 7) !== dates[i - 1].slice(0, 7);
                    const worked = !!c.w;
                    return (
                      <td key={d}
                        onMouseDown={(e) => { if (!inWin) return; e.preventDefault(); paint.current = { row, add: !on }; set(row, d, !on); }}
                        onMouseEnter={() => { if (paint.current && paint.current.row.id === row.id) set(row, d, paint.current.add); }}
                        title={`${row.label} · ${Number(d.slice(8))}/${Number(d.slice(5, 7))}${inWin ? "" : " · va en otra nómina"}`}
                        className={`h-7 p-0 text-center align-middle ${newMonth ? "border-l-2 border-slate-300" : "border-l border-slate-100"} ${inWin ? "cursor-pointer hover:bg-slate-100" : "cursor-not-allowed bg-slate-50 [&>span]:opacity-40"} ${inWin && outOfAlta(d) ? "bg-[repeating-linear-gradient(135deg,transparent,transparent_3px,#F1F1F3_3px,#F1F1F3_5px)]" : inWin && wk ? "bg-[#FBFBFC]" : ""}`}>
                        {on ? (
                          <span className={`mx-auto flex h-[18px] w-[18px] items-center justify-center rounded-[3px] text-[10px] font-medium ${row.state ? (row.id === "it" ? "bg-amber-500 text-white" : "bg-slate-700 text-white") : "bg-[#2F52E0] text-white"}`}>
                            {row.unit === "day" ? "" : c[row.id]}
                          </span>
                        ) : (
                          !row.state && worked && inWin ? <span className="mx-auto block h-1 w-1 rounded-full bg-slate-300" /> : null
                        )}
                      </td>
                    );
                  })}
                  <td className="sticky right-0 z-10 whitespace-nowrap border-l border-slate-200 bg-white px-3 text-right tabular-nums">
                    {n > 0 && row.rate != null ? (
                      <span><span className="text-[11px] text-slate-400">{n} × {eur(row.rate)}</span> <span className="ml-1.5 text-[13px] text-slate-900">{eur(n * row.rate)}</span></span>
                    ) : n > 0 ? <span className="text-[13px] text-slate-700">{n} {n === 1 ? "día" : "días"}</span> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>El punto gris marca los días trabajados. Lo sombreado va en otra nómina; lo rayado queda fuera del alta.</span>
        {(hidden > 0 || showAll) && (
          <button onClick={() => setShowAll((s) => !s)} className="text-slate-600 hover:text-slate-900">{showAll ? "Ver menos conceptos" : `Ver ${hidden} conceptos más`}</button>
        )}
      </div>
    </section>
  );
}

