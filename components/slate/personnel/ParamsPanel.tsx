"use client";

// Parámetros de cotización por año (versionados, con copia en Mi biblioteca)
// y, del proyecto, los complementos y la tabla de grupo de cotización.

import { SlateDate } from "@/components/slate/SlateDate";
import { SlateSelect } from "@/components/slate/SlateSelect";
import { useEffect, useState } from "react";
import { BookmarkPlus, Plus, Trash2 } from "lucide-react";
import { Checkbox } from "@/components/ds";
import {
  COTIZA_LABEL, DEFAULT_GRUPO_RULES, GRUPO_FALLBACK, ssOvertimeRate, ssRate,
  type Cotiza, type ExtraConcept, type GrupoRule, type PersonnelParams,
} from "@/lib/slate/personnel";
import { BOX, LABEL } from "./parts";

function NumField({ value, onChange, pct, disabled, label, suffix }: { value: number; onChange: (n: number) => void; pct?: boolean; disabled?: boolean; label: string; suffix?: string }) {
  const show = (n: number) => String(Math.round((pct ? n * 100 : n) * 10000) / 10000).replace(".", ",");
  const [t, setT] = useState(show(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setT(show(value)); }, [value, focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    setFocus(false);
    const n = Number(t.replace(/\./g, "").replace(",", "."));
    if (Number.isFinite(n)) onChange(pct ? n / 100 : n); else setT(show(value));
  };
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <span className="relative block">
        <input disabled={disabled} value={t} onFocus={() => setFocus(true)} onChange={(e) => setT(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          inputMode="decimal" aria-label={label} className={`${BOX} pr-7 text-right tabular-nums`} />
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11.5px] text-slate-400">{pct ? "%" : suffix ?? "€"}</span>
      </span>
    </label>
  );
}

const GTH = "h-7 border-b border-r border-slate-300 bg-[#F3F3F1] px-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500 last:border-r-0";
const GTD = "h-7 border-b border-r border-slate-200 p-0 last:border-r-0";
const GIN = "h-7 w-full rounded-none bg-transparent px-2 text-[12px] text-slate-900 placeholder:text-slate-300 focus:bg-white focus:outline-none focus:ring-1 focus:ring-inset focus:ring-[#E2762D]/60";
const uid = () => Math.random().toString(36).slice(2, 8);

/** Complementos del proyecto: nombre, unidad, precio, si cotizan y si van por fase. */
export function ConceptsEditor({ concepts, readOnly, onChange }: { concepts: ExtraConcept[]; readOnly: boolean; onChange: (c: ExtraConcept[]) => void }) {
  const set = (id: string, patch: Partial<ExtraConcept>) => onChange(concepts.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  return (
    <section>
      <p className="mb-1 text-[12px] font-semibold text-slate-900">Complementos del proyecto</p>
      <p className="mb-2 text-[11.5px] text-slate-500">Cada proyecto los suyos. El precio admite Globales; cada persona puede tener el suyo propio en su ficha.</p>
      <div className="overflow-x-auto border border-slate-300">
        <table className="w-full min-w-[720px] table-fixed border-collapse">
          <thead><tr>
            <th className={GTH}>Concepto</th><th className={`${GTH} w-[80px]`}>Unidad</th><th className={`${GTH} w-[100px] text-right`}>Precio</th>
            <th className={`${GTH} w-[150px]`}>Cotización</th><th className={`${GTH} w-[100px] text-right`}>Exento</th><th className={`${GTH} w-[80px]`}>Por fase</th><th className={`${GTH} w-[32px]`} />
          </tr></thead>
          <tbody>
            {concepts.map((c) => (
              <tr key={c.id}>
                <td className={GTD}><input disabled={readOnly} value={c.label} onChange={(e) => set(c.id, { label: e.target.value })} className={GIN} aria-label="Concepto" /></td>
                <td className={GTD}><input disabled={readOnly} value={c.unit} onChange={(e) => set(c.id, { unit: e.target.value })} className={GIN} aria-label="Unidad" /></td>
                <td className={GTD}><input disabled={readOnly} value={c.price} onChange={(e) => set(c.id, { price: e.target.value })} className={`${GIN} text-right tabular-nums`} aria-label="Precio" /></td>
                <td className={GTD}>
                  <SlateSelect variant="cell" disabled={readOnly} value={c.cotiza} onChange={(v) => v && set(c.id, { cotiza: v as Cotiza })} ariaLabel="Cotización" minWidth={200}
                    options={(Object.keys(COTIZA_LABEL) as Cotiza[]).map((k) => ({ value: k, label: COTIZA_LABEL[k] }))} />
                </td>
                <td className={GTD}><input disabled={readOnly || c.cotiza !== "exceso"} value={c.cotiza === "exceso" ? c.exempt : ""} onChange={(e) => set(c.id, { exempt: e.target.value })} placeholder={c.cotiza === "exceso" ? "0" : "·"} className={`${GIN} text-right tabular-nums`} aria-label="Exento" /></td>
                <td className={`${GTD} text-center`}><input type="checkbox" disabled={readOnly} checked={c.byPhase} onChange={(e) => set(c.id, { byPhase: e.target.checked })} className="accent-slate-900" aria-label="Por fase" /></td>
                <td className={`${GTD} text-center`}>{!readOnly && <button onClick={() => onChange(concepts.filter((x) => x.id !== c.id))} aria-label="Quitar" className="text-slate-300 hover:text-red-600"><Trash2 size={13} /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!readOnly && (
        <button onClick={() => onChange([...concepts, { id: `c_${uid()}`, label: "Nuevo complemento", unit: "ud", price: "", exempt: "", cotiza: "si", byPhase: false }])}
          className="mt-1.5 flex items-center gap-1 text-[12px] font-medium text-slate-600 hover:text-slate-900"><Plus size={13} /> Complemento</button>
      )}
    </section>
  );
}

/** Tabla del grupo de cotización automático: palabras del puesto → grupo. */
export function GrupoRulesEditor({ rules, readOnly, onChange }: { rules: GrupoRule[]; readOnly: boolean; onChange: (r: GrupoRule[]) => void }) {
  const set = (id: string, patch: Partial<GrupoRule>) => onChange(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  return (
    <section>
      <p className="mb-1 text-[12px] font-semibold text-slate-900">Grupo de cotización automático</p>
      <p className="mb-2 max-w-3xl text-[11.5px] text-slate-500">
        El convenio no fija grupos: son categorías de la Seguridad Social y solo cambian el importe cuando lo que cobra alguien al día queda por debajo de la base mínima del grupo.
        Las filas en «auto» toman el grupo de la primera regla cuyo texto aparece en el puesto; si ninguna, el {GRUPO_FALLBACK} (del 4 al 11 la base mínima es la misma).
      </p>
      <div className="max-w-3xl border border-slate-300">
        <table className="w-full table-fixed border-collapse">
          <thead><tr><th className={`${GTH} w-[36px] text-center`}>#</th><th className={GTH}>El puesto contiene (separado por comas)</th><th className={`${GTH} w-[80px] text-right`}>Grupo</th><th className={`${GTH} w-[32px]`} /></tr></thead>
          <tbody>
            {rules.map((r, i) => (
              <tr key={r.id}>
                <td className={`${GTD} text-center text-[11px] tabular-nums text-slate-400`}>{i + 1}</td>
                <td className={GTD}><input disabled={readOnly} value={r.match} onChange={(e) => set(r.id, { match: e.target.value })} className={GIN} aria-label="Palabras" /></td>
                <td className={GTD}>
                  <SlateSelect variant="cell" disabled={readOnly} value={String(r.grupo)} onChange={(v) => v && set(r.id, { grupo: Number(v) })} ariaLabel="Grupo" minWidth={110}
                    options={Array.from({ length: 11 }, (_, k) => ({ value: String(k + 1), label: `Grupo ${k + 1}` }))} />
                </td>
                <td className={`${GTD} text-center`}>{!readOnly && <button onClick={() => onChange(rules.filter((x) => x.id !== r.id))} aria-label="Quitar" className="text-slate-300 hover:text-red-600"><Trash2 size={13} /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!readOnly && (
        <div className="mt-1.5 flex gap-4">
          <button onClick={() => onChange([...rules, { id: `g_${uid()}`, match: "", grupo: GRUPO_FALLBACK }])} className="flex items-center gap-1 text-[12px] font-medium text-slate-600 hover:text-slate-900"><Plus size={13} /> Regla</button>
          <button onClick={() => onChange(DEFAULT_GRUPO_RULES.map((r) => ({ ...r })))} className="text-[12px] font-medium text-slate-500 hover:text-slate-900">Restablecer tabla</button>
        </div>
      )}
    </section>
  );
}

export default function ParamsPanel({ params, library, readOnly, onChange, onSaveToLibrary }: {
  params: PersonnelParams[]; library: PersonnelParams[]; readOnly: boolean;
  onChange: (list: PersonnelParams[]) => void; onSaveToLibrary: (p: PersonnelParams) => void;
}) {
  const sorted = [...params].sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  const [sel, setSel] = useState(sorted.at(-1)?.id || "");
  const p = params.find((x) => x.id === sel) || sorted.at(-1);
  const set = (patch: Partial<PersonnelParams>) => p && onChange(params.map((x) => (x.id === p.id ? { ...x, ...patch } : x)));
  const inLib = library.find((l) => l.id === p?.id);
  const fromLib = library.filter((l) => !params.some((x) => x.id === l.id));

  const addVersion = () => {
    if (!p) return;
    const y = Number(p.validFrom.slice(0, 4)) + 1;
    const nv: PersonnelParams = { ...p, id: `p${y}_${Math.random().toString(36).slice(2, 6)}`, label: String(y), validFrom: `${y}-01-01`, provisional: true, source: "" };
    onChange([...params, nv]);
    setSel(nv.id);
  };

  if (!p) return null;
  const dis = readOnly;
  return (
    <div className="grid grid-cols-[220px_1fr] gap-6">
      <div>
        <div className="space-y-1">
          {sorted.map((v) => (
            <button key={v.id} onClick={() => setSel(v.id)} className={`flex w-full items-center justify-between px-3 py-2 text-left text-[13px] transition-colors ${v.id === p.id ? "bg-slate-100 font-medium text-slate-900" : "text-slate-600 hover:bg-slate-50"}`}>
              <span>{v.label}<span className="block text-[11px] font-normal text-slate-400">desde {v.validFrom.split("-").reverse().join("/")}</span></span>
              {v.provisional && <span className="rounded bg-[#FDF0E6] px-1.5 py-0.5 text-[10px] font-medium text-[#B4561B]">Provisional</span>}
            </button>
          ))}
        </div>
        {!dis && <button onClick={addVersion} className="mt-2 flex items-center gap-1 px-3 text-[12px] font-medium text-slate-600 hover:text-slate-900"><Plus size={13} /> Nueva versión</button>}
        {!dis && fromLib.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-3">
            <p className="mb-1 px-3 text-[11px] font-medium text-slate-400">En Mi biblioteca</p>
            {fromLib.map((l) => (
              <button key={l.id} onClick={() => { onChange([...params, l]); setSel(l.id); }} className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[12.5px] text-slate-600 hover:bg-slate-50">
                {l.label}{l.provisional ? " (provisional)" : ""} <Plus size={12} />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-6">
        <div className="flex flex-wrap items-end gap-3">
          <label className="w-28"><span className={LABEL}>Nombre</span><input disabled={dis} value={p.label} onChange={(e) => set({ label: e.target.value })} className={BOX} /></label>
          <label className="w-40"><span className={LABEL}>Vigente desde</span><SlateDate disabled={dis} value={p.validFrom} onChange={(v) => v && set({ validFrom: v })} ariaLabel="Vigente desde" /></label>
          <label className="w-56"><span className={LABEL}>Origen</span><input disabled={dis} value={p.source || ""} onChange={(e) => set({ source: e.target.value })} placeholder="Orden de cotización" className={BOX} /></label>
          <div className="pb-1"><Checkbox checked={!!p.provisional} onChange={(v) => !dis && set({ provisional: v })} label="Provisional" /></div>
          <div className="ml-auto flex gap-2 pb-0.5">
            <button onClick={() => onSaveToLibrary(p)} className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-700 hover:border-slate-300">
              <BookmarkPlus size={14} /> {inLib ? "Actualizar en Mi biblioteca" : "Guardar en Mi biblioteca"}
            </button>
            {!dis && params.length > 1 && (
              <button onClick={() => { onChange(params.filter((x) => x.id !== p.id)); setSel(""); }} aria-label="Quitar versión" title="Quitar versión" className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-red-600"><Trash2 size={14} /></button>
            )}
          </div>
        </div>

        <section>
          <p className="mb-2 text-[12px] font-semibold text-slate-900">Cotización a cargo de la empresa <span className="font-normal text-slate-500">· total {(ssRate(p) * 100).toLocaleString("es-ES", { maximumFractionDigits: 2 })} % sobre base, {(ssOvertimeRate(p) * 100).toLocaleString("es-ES", { maximumFractionDigits: 2 })} % sobre horas extra</span></p>
          <div className="grid grid-cols-4 gap-3">
            <NumField pct disabled={dis} label="Contingencias comunes" value={p.ssCc} onChange={(v) => set({ ssCc: v })} />
            <NumField pct disabled={dis} label="MEI" value={p.ssMei} onChange={(v) => set({ ssMei: v })} />
            <NumField pct disabled={dis} label="Desempleo (temporal)" value={p.ssDesempleo} onChange={(v) => set({ ssDesempleo: v })} />
            <NumField pct disabled={dis} label="FOGASA" value={p.ssFogasa} onChange={(v) => set({ ssFogasa: v })} />
            <NumField pct disabled={dis} label="Formación profesional" value={p.ssFp} onChange={(v) => set({ ssFp: v })} />
            <NumField pct disabled={dis} label="AT/EP" value={p.ssAtep} onChange={(v) => set({ ssAtep: v })} />
            <NumField pct disabled={dis} label="Horas extra (adicional)" value={p.ssHeAdicional} onChange={(v) => set({ ssHeAdicional: v })} />
            <NumField disabled={dis} label="Contrato de menos de 30 días" value={p.shortContract} onChange={(v) => set({ shortContract: v })} />
          </div>
        </section>

        <section>
          <p className="mb-2 text-[12px] font-semibold text-slate-900">Bases</p>
          <div className="grid grid-cols-4 gap-3">
            <NumField disabled={dis} label="Base máxima mensual" value={p.baseMaxMonthly} onChange={(v) => set({ baseMaxMonthly: v })} />
          </div>
          <p className="mb-2 mt-4 text-[11.5px] font-medium text-slate-500">Base mínima diaria por grupo</p>
          <div className="grid grid-cols-6 gap-2">
            {p.baseMinDaily.map((v, i) => (
              <NumField key={i} disabled={dis} label={`Grupo ${i + 1}`} value={v} onChange={(n) => set({ baseMinDaily: p.baseMinDaily.map((x, j) => (j === i ? n : x)) })} />
            ))}
          </div>
          <p className="mb-2 mt-4 text-[11.5px] font-medium text-slate-500">Artistas: base máxima diaria según retribución diaria</p>
          <div className="grid grid-cols-4 gap-x-3 gap-y-2">
            {p.artistMax.map((b, i) => (
              <div key={i} className="flex gap-2">
                <NumField disabled={dis} label="Desde" value={b.from} onChange={(n) => set({ artistMax: p.artistMax.map((x, j) => (j === i ? { ...x, from: n } : x)) })} />
                <NumField disabled={dis} label="Base máx." value={b.max} onChange={(n) => set({ artistMax: p.artistMax.map((x, j) => (j === i ? { ...x, max: n } : x)) })} />
              </div>
            ))}
          </div>
        </section>

      </div>
    </div>
  );
}
