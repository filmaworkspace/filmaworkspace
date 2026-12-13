"use client";

// Propuestas desde el plan: cifras (Globales) y líneas (reparto, equipo,
// localizaciones, necesidades) que salen del plan de rodaje. Todo opcional:
// se marca lo que entra, se edita antes y luego son líneas normales.

import { useEffect, useMemo, useState } from "react";
import { addDoc, collection, doc, getDocs, serverTimestamp, Timestamp, updateDoc } from "firebase/firestore";
import { Check, Sparkles } from "lucide-react";
import { db } from "@/lib/firebase";
import { Modal, Select } from "@/components/ds";
import {
  computeLineTotal, evaluateFieldExpr, fmtCurrency, isPlainNumber, newBudgetingId, orderAfter, resolveGlobals, sortByOrder,
  type BudgetingAccount, type BudgetingDetailLine, type BudgetingDraft, type BudgetingGlobal, type BudgetingSubchapter,
} from "@/lib/budgeting";
import { useSlateItems } from "@/lib/slate/production";
import { globalProposals, lineGroups, planSummary, type LineProposal } from "@/lib/slate/planProposals";
import { recomputeFormulaLines } from "@/lib/slate/currency";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
type Edit = Pick<LineProposal, "code" | "description" | "units" | "unit" | "rate">;

export default function BudgetPlanProposalsModal({ draftId, draft, chapters, subchaptersByChapter, open, onClose }: {
  draftId: string; draft: BudgetingDraft; chapters: BudgetingAccount[]; subchaptersByChapter: Record<string, BudgetingSubchapter[]>; open: boolean; onClose: () => void;
}) {
  const { items: days } = useSlateItems(open ? draftId : undefined, "day");
  const { items: scenes } = useSlateItems(open ? draftId : undefined, "scene");
  const { items: characters } = useSlateItems(open ? draftId : undefined, "character");
  const { items: locations } = useSlateItems(open ? draftId : undefined, "location");
  const { items: crew } = useSlateItems(open ? draftId : undefined, "crew");
  const plan = { days, scenes, characters, locations, crew };

  const globals = draft.globals || [];
  const gv = useMemo(() => resolveGlobals(globals).values, [globals]);
  const hasWeeks = globals.some((g) => g.code === "SEMANAS_RODAJE");
  const summary = planSummary(plan);
  const gProps = globalProposals(plan);
  const groups = lineGroups(plan, hasWeeks ? "SEMANAS_RODAJE" : String(Math.ceil(days.length / 5) || 1));

  // ── Cifras ──
  const [gPick, setGPick] = useState<Record<string, boolean>>({});
  const [gVal, setGVal] = useState<Record<string, string>>({});
  const [gMsg, setGMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = (code: string) => globals.find((g) => g.code === code);
  const gState = (code: string, value: number) => {
    const g = current(code);
    if (!g) return "new";
    return gv[code] === value ? "same" : "diff";
  };

  useEffect(() => {
    if (!open) return;
    setGPick(Object.fromEntries(gProps.map((g) => [g.code, gState(g.code, g.value) !== "same" && !current(g.code)?.value.match(/[A-Z_]/)])));
    setGVal(Object.fromEntries(gProps.map((g) => [g.code, String(g.value).replace(".", ",")])));
    setGMsg(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, JSON.stringify(gProps)]);

  const applyGlobals = async () => {
    const chosen = gProps.filter((g) => gPick[g.code]);
    if (!chosen.length) return;
    setBusy(true);
    try {
      let next: BudgetingGlobal[] = [...globals];
      chosen.forEach((p) => {
        const value = (gVal[p.code] || "").replace(",", ".").trim() || String(p.value);
        const g = next.find((x) => x.code === p.code);
        next = g ? next.map((x) => (x.code === p.code ? { ...x, value } : x)) : [...next, { id: newBudgetingId(), code: p.code, label: p.label, value, folderId: null }];
      });
      await updateDoc(doc(db, "budgetingDrafts", draftId), { globals: next, updatedAt: serverTimestamp() });
      const changed = await recomputeFormulaLines(draftId, next);
      setGMsg(`${chosen.length} ${chosen.length === 1 ? "cifra aplicada" : "cifras aplicadas"}${changed ? ` · ${changed} ${changed === 1 ? "línea recalculada" : "líneas recalculadas"}` : ""}`);
      setGPick({});
    } finally { setBusy(false); }
  };

  // ── Líneas ──
  const [groupId, setGroupId] = useState("");
  const group = groups.find((g) => g.id === groupId) || groups[0];
  const targets = useMemo(() => sortByOrder(chapters.filter((c) => !c.isTextLine && !c.isSubtotal)).flatMap((c) =>
    sortByOrder(subchaptersByChapter[c.id] || []).filter((s) => !s.isTextLine && !s.isSubtotal).map((s) => ({ key: `${c.id}/${s.id}`, label: `${s.code} ${s.description}`, hay: norm(`${c.description} ${s.description}`) }))),
  [chapters, subchaptersByChapter]);
  const [target, setTarget] = useState<Record<string, string>>({});
  const targetKey = group ? (target[group.id] ?? targets.find((t) => group.keywords.some((k) => t.hay.includes(norm(k))))?.key ?? "") : "";
  const [targetLines, setTargetLines] = useState<BudgetingDetailLine[]>([]);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!open || !targetKey) { setTargetLines([]); return; }
    const [c, s] = targetKey.split("/");
    getDocs(collection(db, `budgetingDrafts/${draftId}/accounts/${c}/subchapters/${s}/detailLines`))
      .then((snap) => setTargetLines(snap.docs.map((d) => ({ id: d.id, ...d.data() } as BudgetingDetailLine)))).catch(() => setTargetLines([]));
  }, [open, draftId, targetKey, reload]);

  const exists = (p: LineProposal) => targetLines.some((l) => norm(l.description || "").startsWith(norm(p.match)));
  const [edits, setEdits] = useState<Record<string, Partial<Edit>>>({});
  const [pick, setPick] = useState<Record<string, boolean>>({});
  const [lMsg, setLMsg] = useState<string | null>(null);
  const val = (p: LineProposal): Edit => ({ code: p.code, description: p.description, units: p.units, unit: p.unit, rate: p.rate, ...edits[p.key] });
  const picked = (p: LineProposal) => pick[p.key] ?? !exists(p);
  const setField = (p: LineProposal, f: keyof Edit, v: string) => setEdits((e) => ({ ...e, [p.key]: { ...e[p.key], [f]: v } }));
  const num = (s: string) => evaluateFieldExpr(s.replace(",", ".") || "0", gv).value;
  const fmt = (x: number) => fmtCurrency(x, draft.currency || "EUR");
  const chosen = group ? group.lines.filter(picked) : [];

  const addLines = async () => {
    if (!group || !targetKey || !chosen.length) return;
    setBusy(true);
    try {
      const [c, s] = targetKey.split("/");
      const ref = collection(db, `budgetingDrafts/${draftId}/accounts/${c}/subchapters/${s}/detailLines`);
      let after = sortByOrder(targetLines);
      for (const p of chosen) {
        const v = val(p);
        const u = v.units.replace(",", ".").trim() || "0", r = v.rate.replace(",", ".").trim() || "0";
        const units = num(u), rate = num(r);
        const order = orderAfter(after, after.length ? after[after.length - 1].id : null);
        const line = {
          code: v.code.trim(), description: v.description.trim(), units, unitsExpr: isPlainNumber(u) ? null : u, unit: v.unit.trim(),
          multiplier: 1, multiplierExpr: null, rate, rateExpr: isPlainNumber(r) ? null : r, total: computeLineTotal(units, 1, rate),
          notes: "", tags: ["plan"], fringeIds: [], routedTo: null, order, createdAt: Timestamp.now(),
        };
        const d = await addDoc(ref, line);
        after = [...after, { id: d.id, ...line } as unknown as BudgetingDetailLine];
      }
      await updateDoc(doc(db, "budgetingDrafts", draftId), { updatedAt: serverTimestamp() });
      setLMsg(`${chosen.length} ${chosen.length === 1 ? "línea añadida" : "líneas añadidas"} a ${targets.find((t) => t.key === targetKey)?.label}`);
      setPick({}); setReload((x) => x + 1);
    } finally { setBusy(false); }
  };

  const inputCls = "w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[12.5px] text-slate-800 hover:border-slate-200 focus:border-slate-400 focus:bg-white focus:outline-none";

  return (
    <Modal open={open} onClose={onClose} title="Propuestas desde el plan" width="max-w-5xl">
      {summary.days + summary.scenes + characters.length + crew.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">El plan todavía está vacío. Cuando tengas desglose, personajes, equipo o días de rodaje, aquí aparecerán propuestas para el presupuesto.</p>
      ) : (
        <div className="space-y-8">
          <p className="text-[13px] leading-relaxed text-slate-500">
            Ideas sacadas del plan: {summary.days} días de rodaje, {summary.scenes} secuencias, {characters.length} personajes, {crew.length} personas de equipo. Marca lo que quieras, edítalo y añádelo; nada entra solo y después se edita como cualquier línea.
          </p>

          {gProps.length > 0 && (
            <section>
              <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Cifras del plan</h4>
              <div className="overflow-hidden rounded-lg border border-slate-200">
                {gProps.map((g) => {
                  const st = gState(g.code, g.value); const cur = current(g.code);
                  return (
                    <label key={g.code} className="flex cursor-pointer items-center gap-3 border-t border-slate-100 px-3 py-2 first:border-0 hover:bg-slate-50/60">
                      <input type="checkbox" checked={!!gPick[g.code]} onChange={(e) => setGPick((x) => ({ ...x, [g.code]: e.target.checked }))} className="accent-[#E2762D]" />
                      <span className="w-36 font-mono text-[11px] text-slate-500">{g.code}</span>
                      <span className="flex-1 text-[13px] text-slate-800">{g.label} <span className="text-xs text-slate-400">· {g.hint}</span></span>
                      <input value={gVal[g.code] ?? ""} onChange={(e) => setGVal((x) => ({ ...x, [g.code]: e.target.value }))} onClick={(e) => e.preventDefault()}
                        className="w-20 rounded-md border border-slate-200 px-2 py-1 text-right text-[13px] tabular-nums focus:border-slate-400 focus:outline-none" />
                      <span className="w-44 text-right text-xs">
                        {st === "new" && <span className="text-slate-400">No existe, se crea</span>}
                        {st === "same" && <span className="inline-flex items-center gap-1 text-slate-400"><Check size={12} />Igual</span>}
                        {st === "diff" && <span className="text-[#E2762D]">Ahora {cur?.value}</span>}
                      </span>
                    </label>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center gap-3">
                <button onClick={applyGlobals} disabled={busy || !gProps.some((g) => gPick[g.code])}
                  className="rounded-lg bg-slate-100 px-3 py-1.5 text-[13px] font-medium text-slate-900 hover:bg-slate-200 disabled:opacity-40">
                  Aplicar {gProps.filter((g) => gPick[g.code]).length || ""} cifras
                </button>
                <span className="text-xs text-slate-500">{gMsg || "Las líneas que usan estas cifras en sus fórmulas se recalculan solas."}</span>
              </div>
            </section>
          )}

          {group && (
            <section>
              <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Líneas propuestas</h4>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {groups.map((g) => (
                  <button key={g.id} onClick={() => { setGroupId(g.id); setLMsg(null); }}
                    className={`rounded-full px-3 py-1 text-xs font-medium ${g.id === group.id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                    {g.label} <span className="opacity-60">{g.lines.length}</span>
                  </button>
                ))}
              </div>
              <div className="mb-2 flex items-center gap-2 text-[13px] text-slate-600">
                <span>Añadir en</span>
                <div className="w-80">
                  <Select value={targetKey} onChange={(e) => { setTarget((t) => ({ ...t, [group.id]: e.target.value })); setPick({}); }}>
                    <option value="" disabled>Elige una partida</option>
                    {targets.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                  </Select>
                </div>
                {group.id === "crew" && !hasWeeks && <span className="text-xs text-slate-400">Aplica SEMANAS_RODAJE arriba para que el equipo quede enlazado al plan.</span>}
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[760px] table-fixed text-[12.5px]">
                  <thead className="bg-slate-50/70 text-[10.5px] uppercase tracking-wide text-slate-400">
                    <tr>
                      <th className="w-10 py-2 pl-3 text-left">
                        <input type="checkbox" aria-label="Todas" checked={chosen.length === group.lines.length} onChange={(e) => setPick(Object.fromEntries(group.lines.map((l) => [l.key, e.target.checked])))} className="accent-[#E2762D]" />
                      </th>
                      <th className="w-20 text-left font-medium">Código</th><th className="text-left font-medium">Descripción</th>
                      <th className="w-24 text-right font-medium">Cant.</th><th className="w-28 pl-1.5 text-left font-medium">Unidad</th>
                      <th className="w-28 text-right font-medium">Tarifa</th><th className="w-32 pr-3 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.lines.map((p) => {
                      const v = val(p); const there = exists(p);
                      return (
                        <tr key={p.key} className={`border-t border-slate-100 ${picked(p) ? "" : "opacity-55"}`}>
                          <td className="py-1 pl-3"><input type="checkbox" checked={picked(p)} onChange={(e) => setPick((x) => ({ ...x, [p.key]: e.target.checked }))} className="accent-[#E2762D]" /></td>
                          <td><input value={v.code} onChange={(e) => setField(p, "code", e.target.value)} className={`${inputCls} font-mono text-[11.5px]`} /></td>
                          <td>
                            <input value={v.description} onChange={(e) => setField(p, "description", e.target.value)} className={inputCls} />
                            <div className="px-1.5 pb-1 text-[11px] text-slate-400">{p.hint}{there && <span className="ml-1 text-[#E2762D]">· ya está en la partida</span>}</div>
                          </td>
                          <td><input value={v.units} onChange={(e) => setField(p, "units", e.target.value)} className={`${inputCls} text-right tabular-nums`} /></td>
                          <td><input value={v.unit} onChange={(e) => setField(p, "unit", e.target.value)} className={inputCls} /></td>
                          <td><input value={v.rate} placeholder="0" onChange={(e) => setField(p, "rate", e.target.value)} className={`${inputCls} text-right tabular-nums`} /></td>
                          <td className="pr-3 text-right tabular-nums text-slate-700">{fmt(computeLineTotal(num(v.units), 1, num(v.rate)))}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <button onClick={addLines} disabled={busy || !targetKey || !chosen.length}
                  className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-[13px] font-medium text-slate-900 hover:bg-slate-200 disabled:opacity-40">
                  <Sparkles size={13} /> {targetKey ? `Añadir ${chosen.length} ${chosen.length === 1 ? "línea" : "líneas"}` : "Elige dónde añadirlas"}
                </button>
                {lMsg && <span className="text-xs text-slate-500">{lMsg}</span>}
              </div>
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}
