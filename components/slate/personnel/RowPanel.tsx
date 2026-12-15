"use client";

// Panel lateral de una fila de la Mesa de personal: persona, tarifa, cuándo
// trabaja (cuatro modos) y complementos, con el resultado explicado.

import { useEffect } from "react";
import { AlertTriangle, Copy, Plus, Trash2, X } from "lucide-react";
import { Checkbox, Segmented } from "@/components/ds";
import { SlateSelect } from "@/components/slate/SlateSelect";
import {
  MODE_LABEL, PHASES, PHASE_LABEL, PHASE_SHORT, RATE_LABEL, eur, extraKey, guessGrupo, relSpan,
  type ExtraConcept, type GrupoRule, type Phase, type PersonnelHeader, type PersonnelRow, type RateType, type RowMode, type RowResult,
} from "@/lib/slate/personnel";
import { BOX, ExprInput, LABEL } from "./parts";

const FIELD = "h-8 rounded-md border border-slate-200 bg-white hover:bg-white";
const newId = () => Math.random().toString(36).slice(2, 10);
const fmtD = (s: string) => s.split("-").reverse().join("/");

export default function RowPanel({ row, result, header, values, concepts, grupoRules, readOnly, onChange, onClose, onCreateGlobal, onDelete, onDuplicate }: {
  row: PersonnelRow; result?: RowResult; header: PersonnelHeader; values: Record<string, number>; concepts: ExtraConcept[]; grupoRules: GrupoRule[]; readOnly: boolean;
  onChange: (patch: Partial<PersonnelRow>) => void; onClose: () => void; onCreateGlobal: (code: string) => void;
  onDelete: () => void; onDuplicate: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const X_ = (field: keyof PersonnelRow, label: string, placeholder?: string) => (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <ExprInput value={(row[field] as string) || ""} onChange={(v) => onChange({ [field]: v } as Partial<PersonnelRow>)} values={values}
        onCreateGlobal={onCreateGlobal} disabled={readOnly} ariaLabel={label} placeholder={placeholder} className={FIELD} align="left" />
    </label>
  );
  const unitWord = row.rateType === "dia" ? "Días" : row.rateType === "semana" ? "Semanas" : row.rateType === "mes" ? "Meses" : "Parte";
  const years = Array.from({ length: 6 }, (_, i) => header.year - 1 + i);

  const yearBlock = (
    <div className="mt-3">
      <div className="flex items-end gap-2">
        <label className="w-28">
          <span className={LABEL}>Año</span>
          <SlateSelect variant="field" value={String(row.year || "")} onChange={(v) => onChange({ year: v ? Number(v) : null })} ariaLabel="Año" placeholder={`${header.year} (cabecera)`} clearable
            options={years.map((y) => ({ value: String(y), label: String(y) }))} />
        </label>
        {!readOnly && !(row.split || []).length && (
          <button onClick={() => onChange({ split: [{ year: (row.year || header.year) + 1, pct: "50" }] })} className="mb-1 text-[12px] font-medium text-slate-600 hover:text-slate-900">Repartir entre años</button>
        )}
      </div>
      {(row.split || []).map((s, i) => (
        <div key={i} className="mt-2 flex items-center gap-2 text-[12px] text-slate-600">
          <span>y el</span>
          <div className="w-16"><ExprInput value={s.pct} onChange={(v) => onChange({ split: (row.split || []).map((x, j) => (j === i ? { ...x, pct: v } : x)) })} values={values} disabled={readOnly} className={FIELD} ariaLabel="Porcentaje" /></div>
          <span>% en</span>
          <select value={s.year} disabled={readOnly} onChange={(e) => onChange({ split: (row.split || []).map((x, j) => (j === i ? { ...x, year: Number(e.target.value) } : x)) })} className={`${BOX} w-24`}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          {!readOnly && <button onClick={() => onChange({ split: (row.split || []).filter((_, j) => j !== i) })} aria-label="Quitar" className="text-slate-400 hover:text-slate-800"><X size={13} /></button>}
        </div>
      ))}
    </div>
  );

  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-black/10" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="flex h-full w-[440px] max-w-full flex-col bg-white shadow-[0_0_60px_-10px_rgba(0,0,0,0.3)]" style={{ animation: "slateRise 160ms ease-out" }}>
        <div className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[11px] text-slate-400">{row.account || "Sin cuenta"}</p>
            <p className="truncate text-[16px] font-semibold text-slate-900">{row.description || "Sin puesto"}{row.name && <span className="font-normal text-slate-500"> · {row.name}</span>}</p>
          </div>
          {!readOnly && <button onClick={onDuplicate} title="Duplicar" aria-label="Duplicar" className="p-1.5 text-slate-400 hover:text-slate-900"><Copy size={15} /></button>}
          {!readOnly && <button onClick={onDelete} title="Borrar" aria-label="Borrar" className="p-1.5 text-slate-400 hover:text-red-600"><Trash2 size={15} /></button>}
          <button onClick={onClose} aria-label="Cerrar" className="p-1.5 text-slate-400 hover:text-slate-900"><X size={16} /></button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <section className="grid grid-cols-2 gap-3">
            <label className="col-span-2"><span className={LABEL}>Grupo (capítulo o cuenta)</span><input disabled={readOnly} value={row.group} onChange={(e) => onChange({ group: e.target.value })} placeholder="03.02 Producción" className={BOX} /></label>
            <label className="col-span-2"><span className={LABEL}>Puesto</span><input disabled={readOnly} value={row.description} onChange={(e) => onChange({ description: e.target.value })} className={BOX} /></label>
            <label><span className={LABEL}>Nombre</span><input disabled={readOnly} value={row.name} onChange={(e) => onChange({ name: e.target.value })} className={BOX} /></label>
            <label><span className={LABEL}>Cuenta</span><input disabled={readOnly} value={row.account} onChange={(e) => onChange({ account: e.target.value })} placeholder="02.01.01" className={`${BOX} font-mono`} /></label>
            <label><span className={LABEL}>Régimen</span>
              <Segmented value={row.regime} onChange={(v) => !readOnly && onChange({ regime: v as PersonnelRow["regime"] })} options={[{ value: "artista", label: "Artistas" }, { value: "general", label: "General" }]} />
            </label>
            <label><span className={LABEL}>Grupo de cotización</span>
              <select disabled={readOnly} value={row.grupoAuto ? "auto" : String(row.grupo)} onChange={(e) => onChange(e.target.value === "auto" ? { grupoAuto: true } : { grupoAuto: false, grupo: Number(e.target.value) })} className={BOX}>
                <option value="auto">Automático ({guessGrupo(row.description, grupoRules)})</option>
                {Array.from({ length: 11 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
              </select>
            </label>
            <label><span className={LABEL}>Tarifa por</span>
              <select disabled={readOnly} value={row.rateType} onChange={(e) => onChange({ rateType: e.target.value as RateType })} className={BOX}>
                {(Object.keys(RATE_LABEL) as RateType[]).map((k) => <option key={k} value={k}>{k === "ta" ? "Tanto alzado" : RATE_LABEL[k]}</option>)}
              </select>
            </label>
            {X_("rate", "Tarifa (€)")}
          </section>

          <section>
            <p className="mb-2 text-[12px] font-semibold text-slate-900">Cuándo</p>
            <div className="mb-3 flex flex-wrap gap-1 bg-slate-100 p-0.5">
              {(Object.keys(MODE_LABEL) as RowMode[]).map((m) => (
                <button key={m} disabled={readOnly} onClick={() => onChange({ mode: m, ...(m === "daily" ? { rateType: "dia" as RateType } : {}) })}
                  className={`flex-1 rounded-md px-2 py-1 text-[12px] font-medium transition-colors ${row.mode === m ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>{MODE_LABEL[m]}</button>
              ))}
            </div>

            {row.mode === "units" && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {PHASES.map((p) => (
                    <label key={p}><span className={LABEL}>{unitWord} {PHASE_LABEL[p].toLowerCase()}</span>
                      <ExprInput value={row.units[p]} onChange={(v) => onChange({ units: { ...row.units, [p]: v } })} values={values} onCreateGlobal={onCreateGlobal} disabled={readOnly} className={FIELD} ariaLabel={PHASE_LABEL[p]} />
                    </label>
                  ))}
                </div>
                {row.rateType === "ta" && <div className="mt-2 w-40">{X_("taMonths", "Meses de alta")}</div>}
                {yearBlock}
              </>
            )}

            {row.mode === "relative" && (
              <div className="space-y-2">
                {(row.rel || []).map((s, i) => {
                  const sp = relSpan(s, header, values);
                  const set = (patch: Partial<typeof s>) => onChange({ rel: (row.rel || []).map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                  return (
                    <div key={s.id} className="border border-slate-200 p-2.5">
                      <div className="flex items-end gap-2">
                        <label className="flex-1"><span className={LABEL}>Fase</span>
                          <select disabled={readOnly} value={s.phase} onChange={(e) => set({ phase: e.target.value as Phase })} className={BOX}>
                            {PHASES.map((p) => <option key={p} value={p}>{PHASE_LABEL[p]}</option>)}
                          </select>
                        </label>
                        <label className="w-24"><span className={LABEL}>Desde semana</span><ExprInput value={s.fromWeek} onChange={(v) => set({ fromWeek: v })} values={values} onCreateGlobal={onCreateGlobal} disabled={readOnly} className={FIELD} placeholder="1" /></label>
                        <label className="w-24"><span className={LABEL}>Semanas</span><ExprInput value={s.weeks} onChange={(v) => set({ weeks: v })} values={values} onCreateGlobal={onCreateGlobal} disabled={readOnly} className={FIELD} placeholder="Toda" /></label>
                        {!readOnly && <button onClick={() => onChange({ rel: (row.rel || []).filter((_, j) => j !== i) })} aria-label="Quitar" className="mb-2 text-slate-400 hover:text-slate-800"><X size={14} /></button>}
                      </div>
                      <p className="mt-1.5 text-[11.5px] text-slate-500">{sp ? `${fmtD(sp.start)} a ${fmtD(sp.end)}` : "Sin fecha de inicio de la fase: cuenta en semanas sobre el año"}</p>
                    </div>
                  );
                })}
                {!readOnly && (
                  <button onClick={() => onChange({ rel: [...(row.rel || []), { id: newId(), phase: "prod", fromWeek: "1", weeks: "" }] })} className="flex items-center gap-1 text-[12px] font-medium text-slate-600 hover:text-slate-900"><Plus size={13} /> Tramo</button>
                )}
                {!(row.rel || []).some((s) => relSpan(s, header, values)) && yearBlock}
              </div>
            )}

            {row.mode === "dates" && (
              <div className="space-y-2">
                {(row.tramos || []).map((t, i) => {
                  const set = (patch: Partial<typeof t>) => onChange({ tramos: (row.tramos || []).map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                  return (
                    <div key={t.id} className="flex items-end gap-2">
                      <label className="w-32"><span className={LABEL}>Fase</span>
                        <select disabled={readOnly} value={t.phase} onChange={(e) => set({ phase: e.target.value as Phase })} className={BOX}>
                          {PHASES.map((p) => <option key={p} value={p}>{PHASE_LABEL[p]}</option>)}
                        </select>
                      </label>
                      <label className="flex-1"><span className={LABEL}>Alta</span><input type="date" disabled={readOnly} value={t.start} onChange={(e) => set({ start: e.target.value })} className={BOX} /></label>
                      <label className="flex-1"><span className={LABEL}>Baja</span><input type="date" disabled={readOnly} value={t.end} min={t.start} onChange={(e) => set({ end: e.target.value })} className={BOX} /></label>
                      {!readOnly && <button onClick={() => onChange({ tramos: (row.tramos || []).filter((_, j) => j !== i) })} aria-label="Quitar" className="mb-2 text-slate-400 hover:text-slate-800"><X size={14} /></button>}
                    </div>
                  );
                })}
                {!readOnly && (
                  <button onClick={() => {
                    const last = (row.tramos || []).at(-1);
                    const start = last?.end || header.phases.prod.start || `${header.year}-01-01`;
                    onChange({ tramos: [...(row.tramos || []), { id: newId(), phase: last?.phase || "prod", start, end: start }] });
                  }} className="flex items-center gap-1 text-[12px] font-medium text-slate-600 hover:text-slate-900"><Plus size={13} /> Tramo</button>
                )}
                {row.rateType === "dia" && <p className="text-[11.5px] text-slate-500">Con tarifa por día se pagan {header.daysPerWeek} jornadas por semana; cotizan los días naturales de alta.</p>}
              </div>
            )}

            {row.mode === "daily" && (
              <>
                <div className="flex items-end gap-3">
                  <div className="w-28">{X_("jornadas", "Jornadas")}</div>
                  <label className="w-36"><span className={LABEL}>Fase</span>
                    <select disabled={readOnly} value={row.dailyPhase || "prod"} onChange={(e) => onChange({ dailyPhase: e.target.value as Phase })} className={BOX}>
                      {PHASES.map((p) => <option key={p} value={p}>{PHASE_LABEL[p]}</option>)}
                    </select>
                  </label>
                </div>
                <div className="mt-3"><Checkbox checked={!!row.dailyGrouped} onChange={(v) => !readOnly && onChange({ dailyGrouped: v })} label="Un solo contrato para todas las jornadas" /></div>
                {yearBlock}
              </>
            )}
          </section>

          <section>
            <p className="mb-2 text-[12px] font-semibold text-slate-900">Horas extra</p>
            <div className="grid grid-cols-2 gap-3">
              {X_("overtimeHours", "Horas")}
              {X_("overtimeRate", "€ por hora")}
            </div>
          </section>

          <section>
            <p className="mb-2 text-[12px] font-semibold text-slate-900">Complementos</p>
            {concepts.length === 0 && <p className="text-[12px] text-slate-500">El proyecto no tiene complementos. Se definen en Parámetros.</p>}
            <div className="border border-slate-200">
              {concepts.map((c) => {
                const set = (k: string, v: string) => onChange({ extras: { ...(row.extras || {}), [k]: v } });
                return (
                  <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-slate-100 px-2.5 py-1.5 last:border-0">
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-medium text-slate-800">{c.label}</p>
                      <p className="text-[10.5px] text-slate-400">{c.unit}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      {(c.byPhase ? PHASES : [null]).map((ph) => (
                        <div key={ph || "-"} className="w-[62px]" title={ph ? PHASE_LABEL[ph] : undefined}>
                          {ph && <span className="block text-center text-[9.5px] font-semibold text-slate-400">{PHASE_SHORT[ph]}</span>}
                          <ExprInput value={row.extras?.[extraKey(c.id, ph)] || ""} onChange={(v) => set(extraKey(c.id, ph), v)} values={values} onCreateGlobal={onCreateGlobal} disabled={readOnly} className="h-7 rounded-none border border-slate-200 bg-white" ariaLabel={`${c.label}${ph ? ` ${PHASE_SHORT[ph]}` : ""}`} />
                        </div>
                      ))}
                      <div className="w-[70px]" title="Precio propio para esta persona">
                        {c.byPhase && <span className="block text-center text-[9.5px] font-semibold text-slate-400">€/{c.unit}</span>}
                        <ExprInput value={row.extraPrices?.[c.id] || ""} onChange={(v) => onChange({ extraPrices: { ...(row.extraPrices || {}), [c.id]: v } })} values={values} onCreateGlobal={onCreateGlobal} disabled={readOnly} placeholder={c.price} className="h-7 rounded-none border border-dashed border-slate-200 bg-white" ariaLabel={`Precio ${c.label}`} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {result && (
            <section className="border border-slate-200 bg-[#F7F7F6] p-4 text-[12.5px]">
              {result.errors.map((e) => <p key={e} className="mb-1 text-red-600">{e}</p>)}
              {[
                ["Salario", result.salary, result.explain.salary],
                ["Horas extra", result.overtime, result.explain.overtime],
                ["Seguridad Social", result.ss, result.explain.ss],
                ["Complementos", result.extrasTotal, result.explain.extras || []],
              ].filter(([, v]) => v).map(([label, v, ex]) => (
                <div key={label as string} className="mb-2">
                  <div className="flex justify-between"><span className="text-slate-600">{label as string}</span><span className="tabular-nums font-medium text-slate-900">{eur(v as number)}</span></div>
                  {(ex as string[]).map((l) => <p key={l} className="text-[11.5px] text-slate-500">{l}</p>)}
                </div>
              ))}
              <div className="mt-3 flex justify-between border-t border-slate-200 pt-2 text-[13px] font-semibold"><span>Total</span><span className="tabular-nums">{eur(result.total)}</span></div>
              <p className="mt-1 text-[11.5px] text-slate-500">Grupo {result.grupo}{row.grupoAuto ? " (automático)" : ""} · Base de cotización {eur(result.base)} · {Math.round(result.days * 100) / 100} días de alta{result.contracts > 1 ? ` · ${result.contracts} contratos` : ""}</p>
              {result.warnings.map((w) => (
                <p key={w.text} className="mt-2 flex items-start gap-1.5 text-[11.5px] text-[#B4561B]"><AlertTriangle size={12} className="mt-0.5 flex-shrink-0" /> {w.text}</p>
              ))}
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}
