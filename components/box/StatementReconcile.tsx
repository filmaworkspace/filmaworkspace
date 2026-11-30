"use client";

// ─── Conciliar un extracto de tarjeta con el sobre ───────────────────────────
// Se sube el extracto (CSV o Excel, de Pleo o de cualquier banco), se eligen
// las columnas (la app las adivina y recuerda el formato en la tarjeta) y se
// empareja cada cargo con su ticket. Tres listas: cargos sin ticket, tickets sin
// cargo y diferencias de importe.

import { useMemo, useRef, useState } from "react";
import { collection, doc, getDoc, runTransaction, Timestamp, updateDoc } from "firebase/firestore";
import { AlertTriangle, Upload } from "lucide-react";
import { db } from "@/lib/firebase";
import { Button, Field, Modal, Select } from "@/components/ds";
import { fileRows, guessMapping, parseCharges, reconcile, type Charge, type StatementMapping, type TicketRef } from "@/lib/box/statement";

const money = (n: number) => `${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(n || 0)} €`;
const shortDate = (iso: string) => { if (!iso) return ""; const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("es-ES", { day: "2-digit", month: "short" }).replace(".", ""); };
/** Huella del formato (cabecera), apta como nombre de campo de Firestore. */
const signature = (head: string[]) => `f_${head.map((h) => h.trim().toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "_")).join("__")}`.slice(0, 300);

export interface ReconcileExpense { id: string; displayNumber: string; supplier: string; date: string; totalAmount: number; pleoAmount?: number; conflictType?: string | null }

export function StatementReconcile({ open, onClose, projectId, cardId, envelopeId, expenses, userId, userName, onDone }: {
  open: boolean; onClose: () => void; projectId: string; cardId: string; envelopeId: string;
  expenses: ReconcileExpense[]; userId: string | null; userName: string; onDone: (msg: string) => void;
}) {
  const [rows, setRows] = useState<string[][] | null>(null);
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<StatementMapping | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const reset = () => { setRows(null); setMapping(null); setError(""); setFileName(""); };
  const close = () => { reset(); onClose(); };

  const load = async (f: File) => {
    setError("");
    try {
      const r = await fileRows(f);
      if (r.length < 2) throw new Error("El archivo no tiene filas");
      setRows(r); setFileName(f.name);
      const card = await getDoc(doc(db, `projects/${projectId}/cards`, cardId)).catch(() => null);
      const saved = card?.data()?.statementFormats?.[signature(r[0])] as StatementMapping | undefined;
      setMapping(saved || guessMapping(r));
    } catch (e: any) { setError(e?.message || "No se ha podido leer el archivo"); }
  };

  const charges = useMemo(() => (rows && mapping ? parseCharges(rows, mapping) : []), [rows, mapping]);
  const tickets: TicketRef[] = useMemo(() => expenses.map((e) => ({ id: e.id, date: e.date, total: e.totalAmount, supplier: e.supplier, label: e.displayNumber })), [expenses]);
  const result = useMemo(() => (charges.length ? reconcile(charges, tickets) : null), [charges, tickets]);
  const diffs = result?.matched.filter((m) => Math.abs(m.diff) >= 0.01) || [];

  const cols = rows ? Math.max(...rows.slice(0, 20).map((r) => r.length)) : 0;
  const colLabel = (i: number) => (mapping?.header && rows ? rows[0][i] || `Columna ${i + 1}` : `Columna ${i + 1}${rows?.[0]?.[i] ? ` (${rows[0][i].slice(0, 20)})` : ""}`);

  const apply = async () => {
    if (!result || !rows || !mapping) return;
    setBusy(true);
    try {
      // Recuerda el formato para esta tarjeta.
      await updateDoc(doc(db, `projects/${projectId}/cards`, cardId), { [`statementFormats.${signature(rows[0])}`]: mapping }).catch(() => {});
      // Diferencias: se guarda el importe del cargo y se marca el conflicto.
      for (const m of diffs) {
        await updateDoc(doc(db, `projects/${projectId}/cardExpenses`, m.ticket.id), {
          pleoAmount: m.charge.amount, conflictType: "amount_diff", conflictNote: `El extracto dice ${money(m.charge.amount)} (detectado al conciliar)`,
        });
      }
      // Cargos sin ticket: se crean como gasto pendiente de documento.
      if (result.chargesWithoutTicket.length) await createCharges(result.chargesWithoutTicket);
      onDone(`Extracto conciliado: ${result.matched.length} emparejados${result.chargesWithoutTicket.length ? `, ${result.chargesWithoutTicket.length} cargos añadidos sin ticket` : ""}${diffs.length ? `, ${diffs.length} con diferencia` : ""}`);
      close();
    } catch (e: any) { setError(e?.message || "No se ha podido aplicar"); } finally { setBusy(false); }
  };

  const createCharges = async (list: Charge[]) => {
    const envRef = doc(db, `projects/${projectId}/cardEnvelopes`, envelopeId);
    await runTransaction(db, async (tx) => {
      const env = (await tx.get(envRef)).data();
      if (!env || env.status !== "open") throw new Error("El sobre ya no está abierto");
      let n = env.nextTicketNumber || 1;
      let total = env.totalAmount || 0, base = env.totalBase || 0;
      for (const c of list) {
        const ref = doc(collection(db, `projects/${projectId}/cardExpenses`));
        tx.set(ref, {
          envelopeId, boxId: env.boxId, boxCode: env.boxCode, number: n, displayNumber: `${env.displayNumber}-T${String(n).padStart(3, "0")}`,
          type: "ticket", pleoReceiptId: "", pleoUrl: "", documentUrl: "", supplier: c.merchant, supplierTaxId: "", supplierNumber: "",
          subAccountCode: "", subAccountDescription: "", description: "Cargo del extracto sin ticket", date: Timestamp.fromDate(new Date(`${c.date}T12:00:00`)),
          items: [{ baseAmount: c.amount, vatRate: 0, vatAmount: 0 }], baseAmount: c.amount, vatAmount: 0, irpfRate: 0, irpfAmount: 0, totalAmount: c.amount, pleoAmount: c.amount,
          conflictType: "missing_document", conflictNote: "Cargo del extracto sin ticket (detectado al conciliar)", linkedCharges: [], status: "pending",
          createdAt: Timestamp.now(), createdBy: userId || "", createdByName: userName,
        });
        n++; total += c.amount; base += c.amount;
      }
      tx.update(envRef, { nextTicketNumber: n, totalAmount: Math.round(total * 100) / 100, totalBase: Math.round(base * 100) / 100, expenseCount: (env.expenseCount || 0) + list.length });
    });
  };

  return (
    <Modal open={open} onClose={close} title="Conciliar extracto" width="max-w-3xl"
      footer={<>
        <Button onClick={close}>Cancelar</Button>
        {result && <Button variant="primary" loading={busy} onClick={apply}>Aplicar</Button>}
      </>}>
      <input ref={input} type="file" accept=".csv,.txt,.xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ""; }} />
      {!rows ? (
        <button type="button" onClick={() => input.current?.click()} className="flex w-full flex-col items-center gap-2 rounded-lg border border-dashed border-slate-300 px-6 py-12 text-[13px] text-slate-600 hover:border-slate-400">
          <Upload size={18} className="text-slate-400" />
          Elegir extracto (CSV o Excel)
        </button>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between text-[13px]">
            <span className="truncate text-slate-600">{fileName} · {rows.length - (mapping?.header ? 1 : 0)} filas</span>
            <button type="button" onClick={reset} className="text-slate-500 hover:text-slate-900">Cambiar archivo</button>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {(["date", "amount", "merchant"] as const).map((k) => (
              <Field key={k} label={k === "date" ? "Fecha" : k === "amount" ? "Importe" : "Comercio"}>
                <Select value={String(mapping?.[k] ?? -1)} onChange={(e) => setMapping((m) => ({ ...(m || { date: 0, amount: 1, merchant: -1, header: true }), [k]: Number(e.target.value) }))}>
                  {k === "merchant" && <option value="-1">Ninguna</option>}
                  {k !== "merchant" && mapping?.[k] === undefined && <option value="-1" disabled>Elegir</option>}
                  {Array.from({ length: cols }, (_, i) => <option key={i} value={String(i)}>{colLabel(i)}</option>)}
                </Select>
              </Field>
            ))}
          </div>
          {error && <p className="text-[13px] text-red-700">{error}</p>}
          {!result ? <p className="text-[13px] text-slate-500">No se reconoce ningún cargo con estas columnas.</p> : (
            <div className="space-y-5">
              <p className="text-[13px] text-slate-700">
                <span className="tabular-nums font-medium">{result.matched.length}</span> de <span className="tabular-nums">{charges.length}</span> cargos emparejados con un gasto del sobre.
              </p>
              <Block title="Cargos sin ticket" hint="Se añaden al sobre como gasto pendiente de documento" rows={result.chargesWithoutTicket.map((c) => ({ key: `c${c.row}`, left: c.merchant || "Sin comercio", date: c.date, amount: c.amount }))} />
              <Block title="Tickets sin cargo" hint="Gastos del sobre que no aparecen en el extracto" rows={result.ticketsWithoutCharge.map((t) => ({ key: t.id, left: `${t.label} · ${t.supplier}`, date: t.date, amount: t.total }))} />
              <Block title="Diferencias de importe" hint="Se marcan con conflicto de importe para revisarlas" rows={diffs.map((m) => ({ key: m.ticket.id, left: `${m.ticket.label} · ${m.ticket.supplier}`, date: m.charge.date, amount: m.charge.amount, extra: `ticket ${money(m.ticket.total)}` }))} warn />
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function Block({ title, hint, rows, warn }: { title: string; hint: string; rows: { key: string; left: string; date: string; amount: number; extra?: string }[]; warn?: boolean }) {
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-600">
        {warn && rows.length > 0 && <AlertTriangle size={12} className="text-amber-600" />}{title} <span className="tabular-nums text-slate-400">{rows.length}</span>
      </p>
      {rows.length === 0 ? <p className="text-[13px] text-slate-400">Ninguno</p> : (
        <div className="overflow-hidden rounded-lg border border-slate-200">
          {rows.slice(0, 50).map((r) => (
            <div key={r.key} className="flex items-center gap-3 border-b border-slate-100 px-3 py-1.5 text-[13px] last:border-0">
              <span className="w-14 flex-shrink-0 text-xs text-slate-500">{shortDate(r.date)}</span>
              <span className="min-w-0 flex-1 truncate">{r.left}</span>
              {r.extra && <span className="text-xs text-slate-500">{r.extra}</span>}
              <span className="tabular-nums">{money(r.amount)}</span>
            </div>
          ))}
        </div>
      )}
      <p className="mt-1 text-[11px] text-slate-400">{hint}</p>
    </div>
  );
}
