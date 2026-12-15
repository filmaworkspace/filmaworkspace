"use client";

// Parámetros de cotización por año. Cada versión vale desde una fecha y puede
// ser provisional mientras no se publique la orden. Las versiones viven en Mi
// biblioteca y cada presupuesto guarda su propia copia.

import { useEffect, useState } from "react";
import { BookmarkPlus, Plus, Trash2 } from "lucide-react";
import { Checkbox } from "@/components/ds";
import { ssOvertimeRate, ssRate, type PersonnelParams } from "@/lib/slate/personnel";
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
            <button key={v.id} onClick={() => setSel(v.id)} className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] transition-colors ${v.id === p.id ? "bg-slate-100 font-medium text-slate-900" : "text-slate-600 hover:bg-slate-50"}`}>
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
              <button key={l.id} onClick={() => { onChange([...params, l]); setSel(l.id); }} className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-[12.5px] text-slate-600 hover:bg-slate-50">
                {l.label}{l.provisional ? " (provisional)" : ""} <Plus size={12} />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-6">
        <div className="flex flex-wrap items-end gap-3">
          <label className="w-28"><span className={LABEL}>Nombre</span><input disabled={dis} value={p.label} onChange={(e) => set({ label: e.target.value })} className={BOX} /></label>
          <label className="w-40"><span className={LABEL}>Vigente desde</span><input type="date" disabled={dis} value={p.validFrom} onChange={(e) => e.target.value && set({ validFrom: e.target.value })} className={BOX} /></label>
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

        <section>
          <p className="mb-2 text-[12px] font-semibold text-slate-900">Complementos</p>
          <div className="grid grid-cols-4 gap-3">
            <NumField disabled={dis} label="Dieta completa (día)" value={p.dietaCompleta} onChange={(v) => set({ dietaCompleta: v })} />
            <NumField disabled={dis} label="Media dieta (día)" value={p.mediaDieta} onChange={(v) => set({ mediaDieta: v })} />
            <NumField disabled={dis} label="Comida prep / post" value={p.comida} onChange={(v) => set({ comida: v })} />
            <NumField disabled={dis} label="Kilometraje (km)" value={p.km} onChange={(v) => set({ km: v })} />
            <NumField disabled={dis} label="Coche (semana)" value={p.cocheSemana} onChange={(v) => set({ cocheSemana: v })} />
            <NumField disabled={dis} label="Exento: dieta con pernocta" value={p.exentoDieta} onChange={(v) => set({ exentoDieta: v })} />
            <NumField disabled={dis} label="Exento: dieta sin pernocta" value={p.exentoMediaDieta} onChange={(v) => set({ exentoMediaDieta: v })} />
            <NumField disabled={dis} label="Exento: kilometraje" value={p.exentoKm} onChange={(v) => set({ exentoKm: v })} />
          </div>
          <div className="mt-3 flex gap-6">
            <Checkbox checked={p.comidasCotizan} onChange={(v) => !dis && set({ comidasCotizan: v })} label="Las comidas cotizan" />
            <Checkbox checked={p.cocheCotiza} onChange={(v) => !dis && set({ cocheCotiza: v })} label="El coche cotiza" />
          </div>
        </section>
      </div>
    </div>
  );
}
