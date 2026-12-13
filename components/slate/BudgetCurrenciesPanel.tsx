"use client";

// Librería > Monedas: otras monedas que se usan en el presupuesto y su cambio
// a la moneda del presupuesto. Cada línea elige su moneda (en su panel de
// ajustes o en bloque); el total de la línea se convierte solo.

import { useEffect, useState } from "react";
import { doc, onSnapshot, serverTimestamp, updateDoc } from "firebase/firestore";
import { Plus, Trash2 } from "lucide-react";
import { db } from "@/lib/firebase";
import { COMMON_CURRENCIES, type BudgetingCurrency, type BudgetingDraft } from "@/lib/budgeting";
import { recomputeCurrencyLines } from "@/lib/slate/currency";

export default function BudgetCurrenciesPanel({ draftId }: { draftId: string }) {
  const [draft, setDraft] = useState<BudgetingDraft | null>(null);
  const [rates, setRates] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState("");
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => onSnapshot(doc(db, "budgetingDrafts", draftId), (s) => {
    if (!s.exists()) return;
    const d = { id: s.id, ...s.data() } as BudgetingDraft;
    setDraft(d);
    setRates((prev) => {
      const next: Record<string, string> = {};
      (d.currencies || []).forEach((c) => { next[c.code] = prev[c.code] ?? String(c.rate).replace(".", ","); });
      return next;
    });
  }), [draftId]);

  if (!draft) return null;
  const base = draft.currency || "EUR";
  const list = draft.currencies || [];
  const available = COMMON_CURRENCIES.filter((c) => c !== base && !list.some((x) => x.code === c));

  const save = async (next: BudgetingCurrency[]) => {
    await updateDoc(doc(db, "budgetingDrafts", draftId), { currencies: next, updatedAt: serverTimestamp() });
  };
  const add = async (code: string) => {
    const c = code.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(c) || c === base || list.some((x) => x.code === c)) return;
    setAdding("");
    await save([...list, { code: c, rate: 1 }]);
  };
  const commitRate = async (code: string) => {
    const n = Number((rates[code] || "").replace(",", "."));
    const cur = list.find((x) => x.code === code);
    if (!cur || !Number.isFinite(n) || n <= 0) { setRates((r) => ({ ...r, [code]: String(cur?.rate ?? 1).replace(".", ",") })); return; }
    if (n === cur.rate) return;
    const next = list.map((x) => (x.code === code ? { ...x, rate: n } : x));
    await save(next);
    setStatus(`Recalculando líneas en ${code}…`);
    const count = await recomputeCurrencyLines(draftId, { ...draft, currencies: next }, code, n);
    setStatus(count ? `${count} ${count === 1 ? "línea actualizada" : "líneas actualizadas"} con el nuevo cambio de ${code}` : null);
  };
  const remove = async (code: string) => {
    const next = list.filter((x) => x.code !== code);
    await save(next);
    setStatus(`Pasando las líneas en ${code} a ${base}…`);
    const count = await recomputeCurrencyLines(draftId, { ...draft, currencies: next }, code, null);
    setStatus(count ? `${count} ${count === 1 ? "línea pasa" : "líneas pasan"} a ${base} con la misma tarifa` : null);
  };

  return (
    <div className="max-w-xl space-y-6">
      <p className="text-[13px] leading-relaxed text-slate-500">
        Usa otra moneda en las líneas que se pagan fuera (una coproducción, un equipo extranjero). La tarifa se escribe en su moneda y el total se convierte a <b className="font-semibold text-slate-700">{base}</b>, la moneda del presupuesto.
      </p>

      <div className="overflow-hidden rounded-xl border border-slate-200">
        <div className="flex items-center justify-between bg-slate-50/70 px-4 py-3">
          <span className="text-sm font-semibold text-slate-900">{base}</span>
          <span className="text-xs text-slate-400">Moneda del presupuesto</span>
        </div>
        {list.map((c) => (
          <div key={c.code} className="flex items-center gap-3 border-t border-slate-100 px-4 py-2.5">
            <span className="w-12 text-sm font-semibold text-slate-900">{c.code}</span>
            <span className="text-xs text-slate-500">1 {c.code} =</span>
            <input
              value={rates[c.code] ?? ""}
              onChange={(e) => setRates((r) => ({ ...r, [c.code]: e.target.value }))}
              onBlur={() => commitRate(c.code)}
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
              inputMode="decimal"
              className="w-28 rounded-lg border border-slate-200 px-2.5 py-1.5 text-right text-sm tabular-nums focus:border-slate-400 focus:outline-none"
            />
            <span className="text-xs text-slate-500">{base}</span>
            <button onClick={() => remove(c.code)} className="ml-auto rounded-lg p-1.5 text-slate-300 hover:bg-red-50 hover:text-red-500" title={`Quitar ${c.code}`}>
              <Trash2 size={13} />
            </button>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate-500">Añadir</span>
        {available.slice(0, 8).map((c) => (
          <button key={c} onClick={() => add(c)} className="flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Plus size={11} className="text-slate-400" />{c}
          </button>
        ))}
        <form onSubmit={(e) => { e.preventDefault(); add(adding); }} className="flex items-center gap-1">
          <input value={adding} onChange={(e) => setAdding(e.target.value.toUpperCase().slice(0, 3))} placeholder="Otra"
            className="w-16 rounded-full border border-slate-200 px-2.5 py-1 text-xs uppercase focus:border-slate-400 focus:outline-none" />
        </form>
      </div>

      {status && <p className="text-xs text-slate-500">{status}</p>}
    </div>
  );
}
