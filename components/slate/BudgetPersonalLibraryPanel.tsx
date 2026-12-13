"use client";

// Librería > Mi biblioteca: globales, cargas sociales y unidades guardadas por
// el usuario (no por borrador) para reutilizarlas en cualquier presupuesto.
// Se guarda en users/{uid}/budgetLibrary/main. Desde aquí se sube lo del
// borrador a la biblioteca y se trae lo elegido de la biblioteca al borrador.

import { useEffect, useMemo, useState } from "react";
import { doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { ArrowDownToLine, ArrowUpFromLine, Check, Trash2 } from "lucide-react";
import { db } from "@/lib/firebase";
import { useUser } from "@/contexts/UserContext";
import type { BudgetingDraft, BudgetingFringe, BudgetingGlobal, BudgetingUnit } from "@/lib/budgeting";

type Kind = "globals" | "fringes" | "units";
interface Library { globals: BudgetingGlobal[]; fringes: BudgetingFringe[]; units: BudgetingUnit[] }
const EMPTY: Library = { globals: [], fringes: [], units: [] };
const KIND_LABEL: Record<Kind, string> = { globals: "Globales", fringes: "Cargas sociales", units: "Unidades" };

const keyOf = (kind: Kind, item: BudgetingGlobal | BudgetingFringe | BudgetingUnit) =>
  kind === "units" ? (item as BudgetingUnit).singular.trim().toLowerCase() : (item as BudgetingGlobal).code.trim().toUpperCase();

/** Lo que importa comparar de cada elemento (sin id ni carpeta). */
function sig(kind: Kind, item: BudgetingGlobal | BudgetingFringe | BudgetingUnit): string {
  if (kind === "globals") { const g = item as BudgetingGlobal; return JSON.stringify([g.label, g.value]); }
  if (kind === "fringes") { const f = item as BudgetingFringe; return JSON.stringify([f.label, f.type, f.percent ?? null, f.amount ?? null, f.period ?? null, f.capAmount ?? null, f.scope]); }
  const u = item as BudgetingUnit; return JSON.stringify([u.plural]);
}

function describe(kind: Kind, item: BudgetingGlobal | BudgetingFringe | BudgetingUnit): { title: string; code?: string; detail: string } {
  if (kind === "globals") { const g = item as BudgetingGlobal; return { code: g.code, title: g.label || g.code, detail: `= ${g.value}` }; }
  if (kind === "fringes") {
    const f = item as BudgetingFringe;
    return { code: f.code, title: f.label || f.code, detail: f.type === "percent" ? `${String(f.percent ?? 0).replace(".", ",")} %` : `${f.amount ?? 0} por ${f.period || "periodo"}` };
  }
  const u = item as BudgetingUnit; return { title: u.singular, detail: u.plural };
}

const clean = <T extends object>(o: T): T => JSON.parse(JSON.stringify(o));
const newId = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export default function BudgetPersonalLibraryPanel({ draftId }: { draftId: string }) {
  const { user } = useUser();
  const uid = user?.uid;
  const [draft, setDraft] = useState<BudgetingDraft | null>(null);
  const [lib, setLib] = useState<Library | null>(null);
  const [kind, setKind] = useState<Kind>("globals");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => onSnapshot(doc(db, "budgetingDrafts", draftId), (s) => s.exists() && setDraft({ id: s.id, ...s.data() } as BudgetingDraft)), [draftId]);
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(doc(db, `users/${uid}/budgetLibrary`, "main"), (s) => {
      const d = s.data() as Partial<Library> | undefined;
      setLib({ globals: d?.globals || [], fringes: d?.fringes || [], units: d?.units || [] });
    }, () => setLib(EMPTY));
  }, [uid]);
  useEffect(() => { setPicked(new Set()); setMsg(null); }, [kind]);

  const draftItems = useMemo(() => (draft ? ((draft[kind] || []) as (BudgetingGlobal | BudgetingFringe | BudgetingUnit)[]) : []), [draft, kind]);
  const libItems = useMemo(() => (lib ? (lib[kind] as (BudgetingGlobal | BudgetingFringe | BudgetingUnit)[]) : []), [lib, kind]);
  const inDraft = useMemo(() => new Map(draftItems.map((i) => [keyOf(kind, i), i])), [draftItems, kind]);
  const inLib = useMemo(() => new Map(libItems.map((i) => [keyOf(kind, i), i])), [libItems, kind]);

  if (!draft || !lib || !uid) return null;

  const pendingUpload = draftItems.filter((i) => { const l = inLib.get(keyOf(kind, i)); return !l || sig(kind, l) !== sig(kind, i); });

  const saveLib = (next: Library) => setDoc(doc(db, `users/${uid}/budgetLibrary`, "main"), { ...clean(next), updatedAt: serverTimestamp() });

  /** Guarda en la biblioteca lo del borrador: añade lo nuevo y actualiza lo que tenga el mismo código. */
  const upload = async () => {
    const merged = new Map(inLib);
    pendingUpload.forEach((i) => {
      const prev = merged.get(keyOf(kind, i));
      merged.set(keyOf(kind, i), { ...clean(i), id: prev?.id || i.id, ...(kind !== "units" ? { folderId: null } : {}) } as BudgetingGlobal);
    });
    await saveLib({ ...lib, [kind]: Array.from(merged.values()) });
    setMsg(`${pendingUpload.length} ${pendingUpload.length === 1 ? "elemento guardado" : "elementos guardados"} en tu biblioteca`);
  };

  /** Trae al borrador lo marcado: lo que no existe se añade; lo que existe con otro valor se actualiza conservando su id (las líneas siguen enlazadas). */
  const importPicked = async () => {
    const chosen = libItems.filter((i) => picked.has(keyOf(kind, i)));
    if (!chosen.length) return;
    const list = [...draftItems];
    let added = 0, updated = 0;
    chosen.forEach((i) => {
      const k = keyOf(kind, i);
      const idx = list.findIndex((d) => keyOf(kind, d) === k);
      if (idx >= 0) {
        if (sig(kind, list[idx]) === sig(kind, i)) return;
        const cur = list[idx] as BudgetingGlobal;
        list[idx] = { ...clean(i), id: cur.id, ...(kind !== "units" ? { folderId: cur.folderId ?? null } : {}), ...(kind === "globals" && cur.scenarioOverrides ? { scenarioOverrides: cur.scenarioOverrides } : {}) } as BudgetingGlobal;
        updated++;
      } else {
        list.push({ ...clean(i), id: newId(kind.slice(0, 1)), ...(kind !== "units" ? { folderId: null } : {}) } as BudgetingGlobal);
        added++;
      }
    });
    await updateDoc(doc(db, "budgetingDrafts", draftId), { [kind]: clean(list), updatedAt: serverTimestamp() });
    setPicked(new Set());
    const parts = [added && `${added} ${added === 1 ? "añadido" : "añadidos"}`, updated && `${updated} ${updated === 1 ? "actualizado" : "actualizados"}`].filter(Boolean);
    setMsg(parts.length ? `En este presupuesto: ${parts.join(", ")}` : "Ya estaba todo igual en este presupuesto");
  };

  const removeFromLib = async (k: string) => {
    await saveLib({ ...lib, [kind]: libItems.filter((i) => keyOf(kind, i) !== k) });
  };

  const toggle = (k: string) => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const allKeys = libItems.map((i) => keyOf(kind, i));

  return (
    <div className="space-y-5">
      <p className="max-w-2xl text-[13px] leading-relaxed text-slate-500">
        Tu biblioteca es tuya, no de este presupuesto: guarda aquí las globales, cargas sociales y unidades que usas siempre y tráelas a cualquier borrador. Lo que tenga el mismo código se actualiza; nada se borra del presupuesto.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
          <button key={k} onClick={() => setKind(k)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${kind === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
            {KIND_LABEL[k]} <span className="opacity-60">{lib[k].length}</span>
          </button>
        ))}
        <button onClick={upload} disabled={pendingUpload.length === 0}
          className="ml-auto flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-200 disabled:opacity-40">
          <ArrowUpFromLine size={13} />
          {pendingUpload.length ? `Guardar ${pendingUpload.length} de este presupuesto` : "Biblioteca al día con este presupuesto"}
        </button>
      </div>

      {libItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 px-6 py-10 text-center text-sm text-slate-400">
          Todavía no tienes {KIND_LABEL[kind].toLowerCase()} guardadas. Usa “Guardar” para llevarte las de este presupuesto.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <div className="flex items-center gap-3 bg-slate-50/70 px-4 py-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">
            <input type="checkbox" aria-label="Seleccionar todo" checked={picked.size > 0 && picked.size === allKeys.length}
              onChange={(e) => setPicked(e.target.checked ? new Set(allKeys) : new Set())} className="accent-[#E2762D]" />
            <span className="flex-1">En tu biblioteca</span>
            <span className="w-40 text-right">En este presupuesto</span>
            <span className="w-7" />
          </div>
          {libItems.map((i) => {
            const k = keyOf(kind, i);
            const d = describe(kind, i);
            const here = inDraft.get(k);
            const state = !here ? "new" : sig(kind, here) === sig(kind, i) ? "same" : "diff";
            return (
              <label key={k} className="flex cursor-pointer items-center gap-3 border-t border-slate-100 px-4 py-2.5 hover:bg-slate-50/60">
                <input type="checkbox" checked={picked.has(k)} onChange={() => toggle(k)} className="accent-[#E2762D]" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm text-slate-900">
                    {d.code && <span className="font-mono text-[11px] text-slate-500">{d.code}</span>}
                    <span className="truncate">{d.title}</span>
                  </div>
                  <div className="truncate text-xs text-slate-400">{d.detail}</div>
                </div>
                <span className="w-40 text-right text-xs">
                  {state === "same" && <span className="inline-flex items-center gap-1 text-slate-400"><Check size={12} />Igual</span>}
                  {state === "diff" && <span className="text-[#E2762D]">Distinto: {describe(kind, here!).detail}</span>}
                  {state === "new" && <span className="text-slate-400">No está</span>}
                </span>
                <button type="button" onClick={(e) => { e.preventDefault(); removeFromLib(k); }} title="Quitar de mi biblioteca"
                  className="w-7 rounded-lg p-1.5 text-slate-300 hover:bg-red-50 hover:text-red-500">
                  <Trash2 size={13} />
                </button>
              </label>
            );
          })}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button onClick={importPicked} disabled={picked.size === 0}
          className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3.5 py-2 text-sm font-medium text-slate-900 hover:bg-slate-200 disabled:opacity-40">
          <ArrowDownToLine size={14} />
          {picked.size ? `Traer ${picked.size} a este presupuesto` : "Marca lo que quieras traer"}
        </button>
        {msg && <span className="text-xs text-slate-500">{msg}</span>}
      </div>
    </div>
  );
}
