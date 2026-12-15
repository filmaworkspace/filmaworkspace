"use client";

// Enviar al presupuesto: conceptos de envío (las partidas del presupuesto y
// cómo se escriben), reglas que llevan cada importe a uno de ellos (de arriba
// abajo, la primera que cumple se queda el importe) y la diferencia con lo
// que ya hay antes de enviar.

import { SlateSelect } from "@/components/slate/SlateSelect";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, Plus, Send, Trash2 } from "lucide-react";
import { PHASES, PHASE_SHORT, type ExtraConcept, type PersonnelRow } from "@/lib/slate/personnel";
import {
  BASE_CONCEPTS, PRESET_LABEL, ROUTE_CONCEPT_LABEL, TARGET_LABEL, conceptLabel, newBucket, newRule, presetRoutes,
  type RouteBucket, type RouteCategory, type RoutePreset, type RouteRule, type RouteTarget, type Routing, type SendPlan,
} from "@/lib/slate/personnelRoutes";
import { DIFF_LABEL, pendingCount, type DiffItem, type DiffStatus } from "@/lib/slate/personnelSend";
import { money, signed0 } from "./parts";

const STATUS_TONE: Record<DiffStatus, string> = {
  new: "text-[#2F52E0]", adopt: "text-[#2F52E0]", update: "text-[#B4561B]", same: "text-slate-400", detached: "text-red-600", remove: "text-red-600",
};
const TH = "h-7 whitespace-nowrap border-b border-r border-slate-300 bg-[#F3F3F1] px-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500 last:border-r-0";
const TD = "h-7 border-b border-r border-slate-200 p-0 align-middle last:border-r-0";
const IN = "h-7 w-full min-w-0 rounded-none bg-transparent px-1.5 text-[12px] text-slate-900 placeholder:text-slate-300 hover:bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-inset focus:ring-[#E2762D]/60 disabled:hover:bg-transparent";
const CODE_HINT: Record<RouteTarget, string> = { row: "", code: "10.01.09", chapter: "99.01", account: "99", fringe: "" };
const uid = () => Math.random().toString(36).slice(2, 8);

/** Selección múltiple en una celda, con la lista en un portal (no la corta el scroll de la tabla). */
function MultiPicker({ value, options, disabled, placeholder, onChange, ariaLabel }: {
  value: string[]; options: { id: string; label: string; sep?: boolean }[]; disabled: boolean; placeholder: string; onChange: (v: string[]) => void; ariaLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    const r = btn.current?.getBoundingClientRect();
    if (r) setPos({ top: Math.min(r.bottom + 2, window.innerHeight - 320), left: Math.min(r.left, window.innerWidth - 248) });
    const close = (e: MouseEvent) => { if (!panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const scroll = (e: Event) => { if (!panel.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc); window.addEventListener("scroll", scroll, true);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); window.removeEventListener("scroll", scroll, true); };
  }, [open]);
  const labels = value.map((v) => options.find((o) => o.id === v)?.label || v);
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <>
      <button ref={btn} disabled={disabled} onClick={() => setOpen((o) => !o)} aria-label={ariaLabel} className={`${IN} group/mp flex items-center gap-1 text-left`} title={labels.join(", ")}>
        <span className={`min-w-0 flex-1 truncate ${value.length ? "" : "text-slate-400"}`}>{value.length ? labels.join(", ") : placeholder}</span>
        <ChevronDown size={12} className="flex-shrink-0 text-slate-400 opacity-0 group-hover/mp:opacity-100" />
      </button>
      {open && pos && createPortal(
        <div ref={panel} className="fixed z-[90] max-h-[300px] w-60 overflow-y-auto border border-slate-300 bg-white py-1 shadow-[0_12px_32px_-8px_rgba(18,18,18,0.22)]" style={{ top: pos.top, left: pos.left }}>
          {options.map((o) => (
            <label key={o.id} className={`flex cursor-pointer items-center gap-2 px-2.5 py-1 text-[12px] text-slate-700 hover:bg-slate-50 ${o.sep ? "mt-1 border-t border-slate-100 pt-1.5" : ""}`}>
              <input type="checkbox" checked={value.includes(o.id)} onChange={() => toggle(o.id)} className="accent-slate-900" /> {o.label}
            </label>
          ))}
          {value.length > 0 && <button onClick={() => onChange([])} className="mt-1 w-full border-t border-slate-100 px-2.5 pt-1.5 text-left text-[11.5px] text-slate-500 hover:text-slate-900">Quitar todo</button>}
        </div>,
        document.body,
      )}
    </>
  );
}

export default function SendPanel({ routing, onRouting, categories, concepts, rows, plan, diff, locked, sending, onSend }: {
  routing: Routing; onRouting: (r: Routing) => void; categories: RouteCategory[]; concepts: ExtraConcept[]; rows: PersonnelRow[];
  plan: SendPlan; diff: DiffItem[]; locked: boolean; sending: boolean; onSend: (relink: Set<string>) => void;
}) {
  const { rules, buckets } = routing;
  const [relink, setRelink] = useState<Set<string>>(new Set());
  const [showSame, setShowSame] = useState(false);
  const pending = pendingCount(diff) + relink.size;
  const visible = diff.filter((d) => showSame || d.status !== "same");
  const sum = (f: (d: DiffItem) => number) => diff.reduce((a, d) => a + f(d), 0);
  const setRules = (next: RouteRule[]) => onRouting({ buckets, rules: next });
  const setBuckets = (next: RouteBucket[]) => onRouting({ rules, buckets: next });
  const set = (id: string, patch: Partial<RouteRule>) => setRules(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const setB = (id: string, patch: Partial<RouteBucket>) => setBuckets(buckets.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rules.length) return;
    const next = [...rules];
    [next[i], next[j]] = [next[j], next[i]];
    setRules(next);
  };
  const addBucket = (forRule?: string) => {
    const b = newBucket(`b_${uid()}`, { label: `Concepto ${buckets.length + 1}` });
    onRouting({ buckets: [...buckets, b], rules: forRule ? rules.map((r) => (r.id === forRule ? { ...r, bucketId: b.id } : r)) : rules });
  };
  const removeBucket = (id: string) => {
    const used = rules.filter((r) => r.bucketId === id).length;
    if (used && !window.confirm(`${used} ${used === 1 ? "regla usa" : "reglas usan"} este concepto y se quedarán sin destino. ¿Quitarlo?`)) return;
    onRouting({ buckets: buckets.filter((b) => b.id !== id), rules: rules.map((r) => (r.bucketId === id ? { ...r, bucketId: "" } : r)) });
  };
  const rowLabel = (id: string) => { const r = rows.find((x) => x.id === id); return r ? [r.description, r.name].filter(Boolean).join(" · ") || "Sin nombre" : id; };
  const unroutedTotal = plan.unrouted.reduce((a, u) => a + u.amount, 0);
  const amountOptions = [
    ...BASE_CONCEPTS.map((c) => ({ id: c as string, label: ROUTE_CONCEPT_LABEL[c] })),
    { id: "extras", label: ROUTE_CONCEPT_LABEL.extras, sep: true },
    ...concepts.map((c) => ({ id: `x:${c.id}`, label: c.label })),
  ];
  const catOptions = categories.map((c) => ({ id: c.id, label: c.code ? `${c.code} · ${c.label}` : c.label }));
  const bucketOptions = [
    ...buckets.map((b) => ({ value: b.id, label: b.label || "Sin nombre", hint: b.target === "code" ? b.code || "sin código" : b.target === "fringe" ? "fringe" : b.target === "row" ? "fila" : b.target === "chapter" ? "capítulo" : "cuenta" })),
    ...(locked ? [] : [{ value: "__new", label: "Nuevo concepto…" }]),
  ];

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-[12px] text-slate-500">El salario va siempre a la cuenta de la ficha de cada persona. Para lo demás: los <span className="font-medium text-slate-800">conceptos de envío</span> (las partidas que pide el presupuesto, p. ej. SS ATL y SS BTL); después las <span className="font-medium text-slate-800">reglas</span> que llevan cada importe a uno de ellos.</p>
        {!locked && (
          <div className="ml-auto">
            <SlateSelect variant="field" value="" placeholder="Cargar plantilla" align="right" minWidth={240} ariaLabel="Cargar plantilla de envío"
              onChange={(v) => { const p = v as RoutePreset; if (p && window.confirm(`¿Sustituir conceptos y reglas por «${PRESET_LABEL[p]}»?`)) onRouting(presetRoutes(p, categories)); }}
              options={(Object.keys(PRESET_LABEL) as RoutePreset[]).map((p) => ({ value: p, label: PRESET_LABEL[p] }))} />
          </div>
        )}
      </div>

      <section>
        <p className="mb-2 text-[12px] font-semibold text-slate-900">Conceptos de envío</p>
        <div className="overflow-x-auto border border-slate-300 bg-white">
          <table className="w-full min-w-[1080px] table-fixed border-collapse text-[12px]">
            <thead>
              <tr>
                <th className={`${TH} w-[200px]`}>Concepto</th>
                <th className={`${TH} w-[170px]`}>Destino</th>
                <th className={`${TH} w-[96px]`}>Código</th>
                <th className={`${TH} w-[56px] text-center`} title="Una línea por fase">x Fase</th>
                <th className={`${TH} w-[60px] text-center`} title="Una línea por persona">x Pers.</th>
                <th className={TH}>Descripción de la línea</th>
                <th className={`${TH} w-[110px] text-right`}>Recibe</th>
                <th className={`${TH} w-[30px]`} />
              </tr>
            </thead>
            <tbody>
              <tr className="bg-[#FAFAF9]" title="El salario no se configura: va siempre a la cuenta de la ficha de cada persona">
                <td className={`${TD} px-1.5 font-medium text-slate-900`}>Salario</td>
                <td className={`${TD} px-1.5 text-slate-600`}>Cuenta de la persona</td>
                <td className={`${TD} px-1.5 text-[11px] text-slate-400`}>De la ficha</td>
                <td className={`${TD} text-center text-slate-300`}>·</td>
                <td className={`${TD} text-center text-slate-500`}>✓</td>
                <td className={`${TD} px-1.5 text-slate-500`}>Puesto · Nombre</td>
                <td className={`${TD} whitespace-nowrap px-2 text-right tabular-nums text-slate-900`}>{plan.byBucket.b_salary ? money(plan.byBucket.b_salary) : "·"}</td>
                <td className={TD} />
              </tr>
              {buckets.map((b) => (
                <tr key={b.id}>
                  <td className={TD}><input disabled={locked} value={b.label} onChange={(e) => setB(b.id, { label: e.target.value })} placeholder="SS ATL" className={`${IN} font-medium`} aria-label="Nombre del concepto" /></td>
                  <td className={TD}>
                    <SlateSelect variant="cell" disabled={locked} value={b.target} onChange={(v) => v && setB(b.id, { target: v as RouteTarget })} ariaLabel="Destino" minWidth={200}
                      options={(Object.keys(TARGET_LABEL) as RouteTarget[]).map((t) => ({ value: t, label: TARGET_LABEL[t] }))} />
                  </td>
                  <td className={TD}>
                    {b.target === "row" || b.target === "fringe"
                      ? <span className="block px-1.5 text-[11px] text-slate-400">{b.target === "row" ? "De la fila" : "%"}</span>
                      : <input disabled={locked} value={b.code} onChange={(e) => setB(b.id, { code: e.target.value })} placeholder={CODE_HINT[b.target]} className={`${IN} font-mono`} aria-label="Código" />}
                  </td>
                  <td className={`${TD} text-center`}><input type="checkbox" disabled={locked || b.target === "fringe"} checked={b.splitPhase} onChange={(e) => setB(b.id, { splitPhase: e.target.checked })} className="accent-slate-900" aria-label="Una línea por fase" /></td>
                  <td className={`${TD} text-center`}><input type="checkbox" disabled={locked || b.target === "fringe"} checked={b.perRow} onChange={(e) => setB(b.id, { perRow: e.target.checked })} className="accent-slate-900" aria-label="Una línea por persona" /></td>
                  <td className={TD}><input disabled={locked || b.target === "fringe"} value={b.description} onChange={(e) => setB(b.id, { description: e.target.value })} placeholder="Nombre del concepto · {fase} {puesto} {nombre} {capitulo}" className={IN} aria-label="Descripción" /></td>
                  <td className={`${TD} whitespace-nowrap px-2 text-right tabular-nums ${plan.byBucket[b.id] ? "text-slate-900" : "text-slate-300"}`}>{plan.byBucket[b.id] ? money(plan.byBucket[b.id]) : "·"}</td>
                  <td className={`${TD} text-center`}>{!locked && <button onClick={() => removeBucket(b.id)} aria-label="Quitar concepto" className="text-slate-300 hover:text-red-600"><Trash2 size={13} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!locked && <button onClick={() => addBucket()} className="mt-1.5 flex items-center gap-1 text-[12px] font-medium text-slate-600 hover:text-slate-900"><Plus size={13} /> Concepto</button>}
      </section>

      <section>
        <div className="mb-2 flex flex-wrap items-baseline gap-3">
          <p className="text-[12px] font-semibold text-slate-900">Reglas</p>
          <span className="text-[11.5px] text-slate-500">De arriba abajo: cada importe va con la primera regla que cumple. Cuenta admite prefijos separados por coma y «!» para excluir.</span>
        </div>
        <div className="overflow-x-auto border border-slate-300 bg-white">
          <table className="w-full min-w-[1120px] table-fixed border-collapse text-[12px]">
            <thead>
              <tr>
                <th className={`${TH} w-[52px] text-center`}>#</th>
                <th className={`${TH} w-[34px] text-center`} title="Activa">On</th>
                <th className={TH}>Importes</th>
                <th className={`${TH} w-[120px]`} title="Categoría del capítulo de la fila">Categoría</th>
                <th className={`${TH} w-[100px]`}>Cuenta</th>
                <th className={`${TH} w-[96px]`}>Grupo</th>
                <th className={`${TH} w-[90px]`}>Régimen</th>
                <th className={`${TH} w-[80px]`}>Fase</th>
                <th className={`${TH} w-[200px]`}>Va a</th>
                <th className={`${TH} w-[104px] text-right`} title="Importe que recoge la regla">Recoge</th>
                <th className={`${TH} w-[30px]`} />
              </tr>
            </thead>
            <tbody>
              {rules.map((r, i) => (
                <tr key={r.id} className={r.enabled ? "" : "opacity-45"}>
                  <td className={`${TD} text-center`}>
                    <span className="inline-flex items-center gap-0.5 text-[11px] tabular-nums text-slate-400">
                      {i + 1}
                      {!locked && <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="Subir" className="text-slate-300 hover:text-slate-800 disabled:opacity-0"><ArrowUp size={11} /></button>}
                      {!locked && <button onClick={() => move(i, 1)} disabled={i === rules.length - 1} aria-label="Bajar" className="text-slate-300 hover:text-slate-800 disabled:opacity-0"><ArrowDown size={11} /></button>}
                    </span>
                  </td>
                  <td className={`${TD} text-center`}><input type="checkbox" disabled={locked} checked={r.enabled} onChange={(e) => set(r.id, { enabled: e.target.checked })} className="accent-slate-900" aria-label="Activa" /></td>
                  <td className={TD}><MultiPicker value={r.concepts} options={amountOptions} disabled={locked} placeholder="Elegir" ariaLabel="Importes" onChange={(v) => set(r.id, { concepts: v })} /></td>
                  <td className={TD}>
                    {categories.length
                      ? <MultiPicker value={r.categories} options={catOptions} disabled={locked} placeholder="Todas" ariaLabel="Categoría" onChange={(v) => set(r.id, { categories: v })} />
                      : <span className="block px-1.5 text-[11px] text-slate-400" title="El presupuesto no usa categorías">·</span>}
                  </td>
                  <td className={TD}><input disabled={locked} value={r.account} onChange={(e) => set(r.id, { account: e.target.value })} placeholder="Todas" className={`${IN} font-mono`} aria-label="Cuenta" /></td>
                  <td className={TD}><input disabled={locked} value={r.group} onChange={(e) => set(r.id, { group: e.target.value })} placeholder="Todos" className={IN} aria-label="Grupo" /></td>
                  <td className={TD}>
                    <SlateSelect variant="cell" disabled={locked} value={r.regime || "*"} onChange={(v) => set(r.id, { regime: (v === "*" ? "" : v) as RouteRule["regime"] })} ariaLabel="Régimen" minWidth={140}
                      options={[{ value: "*", label: "Todos" }, { value: "artista", label: "Artistas" }, { value: "general", label: "General" }]} />
                  </td>
                  <td className={TD}>
                    <SlateSelect variant="cell" disabled={locked} value={r.phase || "*"} onChange={(v) => set(r.id, { phase: (v === "*" ? "" : v) as RouteRule["phase"] })} ariaLabel="Fase" minWidth={140}
                      options={[{ value: "*", label: "Todas" }, ...PHASES.map((p) => ({ value: p, label: PHASE_SHORT[p] }))]} />
                  </td>
                  <td className={TD}>
                    <SlateSelect variant="cell" disabled={locked} value={r.bucketId} placeholder="Elegir concepto" ariaLabel="Concepto de envío" minWidth={240}
                      onChange={(v) => { if (v === "__new") addBucket(r.id); else if (v) set(r.id, { bucketId: v }); }} options={bucketOptions}
                      className={r.bucketId && buckets.some((b) => b.id === r.bucketId) ? "font-medium" : "text-[#B4561B]"} />
                  </td>
                  <td className={`${TD} whitespace-nowrap px-2 text-right tabular-nums ${plan.byRule[r.id] ? "text-slate-900" : "text-slate-300"}`}>{plan.byRule[r.id] ? money(plan.byRule[r.id]) : "·"}</td>
                  <td className={`${TD} text-center`}>{!locked && <button onClick={() => setRules(rules.filter((x) => x.id !== r.id))} aria-label="Quitar regla" className="text-slate-300 hover:text-red-600"><Trash2 size={13} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!locked && (
          <button onClick={() => setRules([...rules, newRule(`r_${uid()}`)])} className="mt-1.5 flex items-center gap-1 text-[12px] font-medium text-slate-600 hover:text-slate-900"><Plus size={13} /> Regla</button>
        )}
        {plan.unrouted.length > 0 && (
          <div className="mt-3 border border-[#F5D5BE] bg-[#FDF6F1] px-3 py-2 text-[12px] text-slate-700">
            <p className="mb-1 flex items-center gap-1.5 font-medium text-[#B4561B]"><AlertTriangle size={13} /> Sin destino: {money(unroutedTotal)} no se envía</p>
            {plan.unrouted.slice(0, 12).map((u, i) => (
              <p key={i} className="text-[11.5px] text-slate-600">{rowLabel(u.rowId)} · {conceptLabel(u.concept, concepts)}{u.phase ? ` ${PHASE_SHORT[u.phase]}` : ""} · {money(u.amount)} · {u.reason}</p>
            ))}
            {plan.unrouted.length > 12 && <p className="text-[11.5px] text-slate-500">y {plan.unrouted.length - 12} más</p>}
          </div>
        )}
      </section>

      <section>
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <p className="text-[12px] font-semibold text-slate-900">Antes de enviar</p>
          <span className="text-[12px] text-slate-500">{pending ? `${pending} ${pending === 1 ? "cambio" : "cambios"} sin enviar` : "Todo enviado"} · en el presupuesto {money(sum((d) => d.before)) || "0 €"} → {money(sum((d) => d.after)) || "0 €"}</span>
          <label className="ml-auto flex items-center gap-1.5 text-[12px] text-slate-500"><input type="checkbox" checked={showSame} onChange={(e) => setShowSame(e.target.checked)} className="accent-slate-900" /> Ver también lo que no cambia</label>
          <button disabled={locked || sending || !pending} onClick={() => onSend(relink)}
            className="flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-[#F1F1EF] px-3 text-[12.5px] font-medium text-slate-900 hover:bg-[#E9E9E6] disabled:opacity-40">
            <Send size={13} /> {sending ? "Enviando…" : "Enviar al presupuesto"}
          </button>
        </div>
        {locked && <p className="mb-2 text-[12px] text-slate-500">Escenario aprobado y bloqueado: no se envía. Duplícalo para seguir trabajando.</p>}
        <div className="overflow-x-auto border border-slate-300 bg-white">
          <table className="w-full min-w-[760px] table-fixed border-collapse text-[12px]">
            <thead>
              <tr>
                <th className={`${TH} w-[100px]`}>Código</th>
                <th className={TH}>Línea</th>
                <th className={`${TH} w-[130px]`}>Cambio</th>
                <th className={`${TH} w-[110px] text-right`}>Ahora</th>
                <th className={`${TH} w-[110px] text-right`}>Después</th>
                <th className={`${TH} w-[100px] text-right`}>Diferencia</th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-[12px] text-slate-500">Nada que enviar todavía.</td></tr>}
              {visible.map((d) => (
                <tr key={d.key}>
                  <td className={`${TD} px-2 font-mono text-[11.5px] text-slate-700`}>{d.code}{d.createSub && <span className="ml-1 font-sans text-[10px] text-slate-400">nueva</span>}</td>
                  <td className={`${TD} truncate px-2 text-slate-800`} title={d.description}>
                    {d.description}
                    {d.planned && d.planned.unit !== "Fijo" && <span className="ml-1.5 text-[11px] text-slate-400">{d.planned.units.toLocaleString("es-ES")} {d.planned.unit.toLowerCase()}</span>}
                    {d.planned?.fringePct != null && <span className="ml-1.5 text-[11px] text-slate-500">· SS {d.planned.fringePct.toLocaleString("es-ES")} %</span>}
                  </td>
                  <td className={`${TD} px-2 text-[11.5px] font-medium ${STATUS_TONE[d.status]}`}>
                    {d.status === "detached" ? (
                      <label className="flex items-center gap-1.5" title="Alguien ha cambiado el importe en el presupuesto. No se toca salvo que la vuelvas a vincular.">
                        <input type="checkbox" disabled={locked} checked={relink.has(d.key)} onChange={(e) => { const n = new Set(relink); if (e.target.checked) n.add(d.key); else n.delete(d.key); setRelink(n); }} className="accent-slate-900" />
                        {relink.has(d.key) ? "Volver a vincular" : DIFF_LABEL[d.status]}
                      </label>
                    ) : DIFF_LABEL[d.status]}
                  </td>
                  <td className={`${TD} px-2 text-right tabular-nums text-slate-500`}>{money(d.before)}</td>
                  <td className={`${TD} px-2 text-right tabular-nums text-slate-900`}>{d.status === "remove" ? "" : money(d.after)}</td>
                  <td className={`${TD} px-2 text-right tabular-nums text-slate-700`}>{Math.abs(d.after - d.before) >= 0.5 && d.status !== "detached" ? signed0(d.after - d.before) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
