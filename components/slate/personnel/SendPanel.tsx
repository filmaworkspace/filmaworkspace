"use client";

// Enviar al presupuesto: reglas de destino (de arriba abajo, la primera que
// cumple se queda el importe) y la diferencia con lo que ya hay antes de
// enviar.

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, Plus, Send, Trash2 } from "lucide-react";
import { PHASES, PHASE_SHORT, type ExtraConcept, type PersonnelRow } from "@/lib/slate/personnel";
import {
  BASE_CONCEPTS, PRESET_LABEL, ROUTE_CONCEPT_LABEL, TARGET_LABEL, conceptLabel, newRule, presetRoutes,
  type RoutePreset, type RouteRule, type RouteTarget, type SendPlan,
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

function ConceptPicker({ value, concepts, disabled, onChange }: { value: string[]; concepts: ExtraConcept[]; disabled: boolean; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const options = [...BASE_CONCEPTS.map((c) => ({ id: c as string, label: ROUTE_CONCEPT_LABEL[c] })), { id: "extras", label: ROUTE_CONCEPT_LABEL.extras },
    ...concepts.map((c) => ({ id: `x:${c.id}`, label: c.label }))];
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div ref={ref} className="relative">
      <button disabled={disabled} onClick={() => setOpen((o) => !o)} className={`${IN} flex items-center gap-1 text-left`} title={value.map((v) => conceptLabel(v, concepts)).join(", ")}>
        <span className={`min-w-0 flex-1 truncate ${value.length ? "" : "text-slate-300"}`}>{value.length ? value.map((v) => conceptLabel(v, concepts)).join(", ") : "Elegir"}</span>
        <ChevronDown size={12} className="flex-shrink-0 text-slate-400" />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-px w-56 border border-slate-300 bg-white py-1 shadow-lg">
          {options.map((o, i) => (
            <label key={o.id} className={`flex cursor-pointer items-center gap-2 px-2.5 py-1 text-[12px] text-slate-700 hover:bg-slate-50 ${i === BASE_CONCEPTS.length + 1 ? "border-t border-slate-100" : ""}`}>
              <input type="checkbox" checked={value.includes(o.id)} onChange={() => toggle(o.id)} className="accent-slate-900" /> {o.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SendPanel({ rules, onRules, concepts, rows, plan, diff, locked, sending, onSend }: {
  rules: RouteRule[]; onRules: (r: RouteRule[]) => void; concepts: ExtraConcept[]; rows: PersonnelRow[];
  plan: SendPlan; diff: DiffItem[]; locked: boolean; sending: boolean; onSend: (relink: Set<string>) => void;
}) {
  const [relink, setRelink] = useState<Set<string>>(new Set());
  const [showSame, setShowSame] = useState(false);
  const pending = pendingCount(diff) + relink.size;
  const visible = diff.filter((d) => showSame || d.status !== "same");
  const sum = (f: (d: DiffItem) => number) => diff.reduce((a, d) => a + f(d), 0);
  const set = (id: string, patch: Partial<RouteRule>) => onRules(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rules.length) return;
    const next = [...rules];
    [next[i], next[j]] = [next[j], next[i]];
    onRules(next);
  };
  const rowLabel = (id: string) => { const r = rows.find((x) => x.id === id); return r ? [r.description, r.name].filter(Boolean).join(" · ") || "Sin nombre" : id; };
  const unroutedTotal = plan.unrouted.reduce((a, u) => a + u.amount, 0);

  return (
    <div className="space-y-7">
      <section>
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <p className="text-[12px] font-semibold text-slate-900">Reglas de destino</p>
          <span className="text-[11.5px] text-slate-500">De arriba abajo: cada importe va con la primera regla que cumple. Cuenta admite prefijos separados por coma y «!» para excluir.</span>
          {!locked && (
            <select value="" onChange={(e) => {
              const p = e.target.value as RoutePreset;
              if (p && window.confirm(`¿Sustituir las reglas por «${PRESET_LABEL[p]}»?`)) onRules(presetRoutes(p));
            }} className="ml-auto h-7 cursor-pointer border border-slate-300 bg-white px-2 text-[12px] text-slate-700" aria-label="Cargar plantilla de reglas">
              <option value="">Cargar plantilla…</option>
              {(Object.keys(PRESET_LABEL) as RoutePreset[]).map((p) => <option key={p} value={p}>{PRESET_LABEL[p]}</option>)}
            </select>
          )}
        </div>
        <div className="overflow-x-auto border border-slate-300 bg-white">
          <table className="w-full min-w-[1320px] table-fixed border-collapse text-[12px]">
            <thead>
              <tr>
                <th className={`${TH} w-[52px] text-center`}>#</th>
                <th className={`${TH} w-[34px] text-center`} title="Activa">On</th>
                <th className={`${TH} w-[170px]`}>Conceptos</th>
                <th className={`${TH} w-[96px]`}>Cuenta</th>
                <th className={`${TH} w-[90px]`}>Grupo</th>
                <th className={`${TH} w-[84px]`}>Régimen</th>
                <th className={`${TH} w-[72px]`}>Fase</th>
                <th className={`${TH} w-[150px]`}>Destino</th>
                <th className={`${TH} w-[88px]`}>Código</th>
                <th className={`${TH} w-[52px] text-center`} title="Una línea por fase">x Fase</th>
                <th className={`${TH} w-[58px] text-center`} title="Una línea por persona">x Pers.</th>
                <th className={`${TH} w-[108px] text-right`} title="Importe que recoge la regla">Recoge</th>
                <th className={TH}>Descripción</th>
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
                  <td className={TD}><ConceptPicker value={r.concepts} concepts={concepts} disabled={locked} onChange={(v) => set(r.id, { concepts: v })} /></td>
                  <td className={TD}><input disabled={locked} value={r.account} onChange={(e) => set(r.id, { account: e.target.value })} placeholder="Todas" className={`${IN} font-mono`} aria-label="Cuenta" /></td>
                  <td className={TD}><input disabled={locked} value={r.group} onChange={(e) => set(r.id, { group: e.target.value })} placeholder="Todos" className={IN} aria-label="Grupo" /></td>
                  <td className={TD}>
                    <select disabled={locked} value={r.regime} onChange={(e) => set(r.id, { regime: e.target.value as RouteRule["regime"] })} className={`${IN} cursor-pointer`} aria-label="Régimen">
                      <option value="">Todos</option><option value="artista">Artistas</option><option value="general">General</option>
                    </select>
                  </td>
                  <td className={TD}>
                    <select disabled={locked} value={r.phase} onChange={(e) => set(r.id, { phase: e.target.value as RouteRule["phase"] })} className={`${IN} cursor-pointer`} aria-label="Fase">
                      <option value="">Todas</option>{PHASES.map((p) => <option key={p} value={p}>{PHASE_SHORT[p]}</option>)}
                    </select>
                  </td>
                  <td className={TD}>
                    <select disabled={locked} value={r.target} onChange={(e) => set(r.id, { target: e.target.value as RouteTarget })} className={`${IN} cursor-pointer`} aria-label="Destino">
                      {(Object.keys(TARGET_LABEL) as RouteTarget[]).map((t) => <option key={t} value={t}>{TARGET_LABEL[t]}</option>)}
                    </select>
                  </td>
                  <td className={TD}>
                    {r.target === "row" || r.target === "fringe"
                      ? <span className="block px-1.5 text-[11px] text-slate-400">{r.target === "row" ? "De la fila" : "%"}</span>
                      : <input disabled={locked} value={r.code} onChange={(e) => set(r.id, { code: e.target.value })} placeholder={CODE_HINT[r.target]} className={`${IN} font-mono`} aria-label="Código" />}
                  </td>
                  <td className={`${TD} text-center`}><input type="checkbox" disabled={locked || r.target === "fringe"} checked={r.splitPhase} onChange={(e) => set(r.id, { splitPhase: e.target.checked })} className="accent-slate-900" aria-label="Una línea por fase" /></td>
                  <td className={`${TD} text-center`}><input type="checkbox" disabled={locked || r.target === "fringe"} checked={r.perRow} onChange={(e) => set(r.id, { perRow: e.target.checked })} className="accent-slate-900" aria-label="Una línea por persona" /></td>
                  <td className={`${TD} whitespace-nowrap px-2 text-right tabular-nums ${plan.byRule[r.id] ? "text-slate-900" : "text-slate-300"}`}>{plan.byRule[r.id] ? money(plan.byRule[r.id]) : "·"}</td>
                  <td className={TD}><input disabled={locked || r.target === "fringe"} value={r.description} onChange={(e) => set(r.id, { description: e.target.value })} placeholder="Automática · {concepto} {fase} {puesto} {nombre} {capitulo}" className={IN} aria-label="Descripción" /></td>
                  <td className={`${TD} text-center`}>{!locked && <button onClick={() => onRules(rules.filter((x) => x.id !== r.id))} aria-label="Quitar regla" className="text-slate-300 hover:text-red-600"><Trash2 size={13} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!locked && (
          <button onClick={() => onRules([...rules, newRule(`r_${uid()}`)])} className="mt-1.5 flex items-center gap-1 text-[12px] font-medium text-slate-600 hover:text-slate-900"><Plus size={13} /> Regla</button>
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
