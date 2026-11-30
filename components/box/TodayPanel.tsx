"use client";

// ─── Panel «Hoy» del cajero ──────────────────────────────────────────────────
// Lo que requiere atención en BOX: bandeja, cargos sin ticket, anticipos
// vencidos, sobres listos para cerrar o devueltos, y los avisos detectados
// (duplicados y reglas fiscales). Arriba, el efectivo de cada caja.

import { useEffect, useMemo, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { AlertTriangle, ChevronRight } from "lucide-react";
import { db } from "@/lib/firebase";
import { advanceOutstanding, balanceOf, type CashMovement } from "@/lib/cashBox";
import { checkExpense, findDuplicates, type Issue } from "@/lib/box/checks";

export type BoxTab = "bandeja" | "tarjetas" | "transfers" | "cash";
const money = (n: number) => `${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(n || 0)} €`;
const dateIso = (v: any) => (typeof v === "string" ? v : v?.toDate ? v.toDate().toISOString().slice(0, 10) : "");
const daysAgo = (iso: string) => (iso ? Math.max(0, Math.floor((Date.now() - Date.parse(`${iso}T12:00:00`)) / 86_400_000)) : 0);
export const ADVANCE_DAYS = 7;

interface Row { key: string; label: string; detail: string; amount?: number; tab: BoxTab; tone?: "warn" | "error"; target?: { kind: "card" | "transfer"; id: string; cardId?: string } }

export function TodayPanel({ projectId, onGo }: { projectId: string; onGo: (tab: BoxTab, target?: Row["target"]) => void }) {
  const [data, setData] = useState<null | {
    inbox: number; floats: { id: string; label: string; balance: number }[];
    noTicket: Row[]; overdue: Row[]; ready: Row[]; returned: Row[]; issues: Row[];
  }>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const g = (p: string) => getDocs(collection(db, `projects/${projectId}/${p}`)).catch(() => null);
      const [inbox, cards, envs, exps, trfEnvs, trfExps, floats, movs] = await Promise.all([
        g("boxInbox"), g("cards"), g("cardEnvelopes"), g("cardExpenses"), g("transferEnvelopes"), g("transferExpenses"), g("cashFloats"), g("cashMovements"),
      ]);
      const cardName = new Map((cards?.docs || []).map((d) => [d.id, d.data().name || d.data().code || "Tarjeta"]));
      const envDocs = (envs?.docs || []).map((d) => ({ id: d.id, ...d.data() } as any));
      const openEnv = new Map(envDocs.filter((e) => e.status === "open").map((e) => [e.id, e]));
      const expDocs = (exps?.docs || []).map((d) => ({ id: d.id, ...d.data() } as any));
      const trfEnvDocs = (trfEnvs?.docs || []).map((d) => ({ id: d.id, ...d.data() } as any));
      const draftTrf = new Map(trfEnvDocs.filter((e) => e.status === "draft").map((e) => [e.id, e]));
      const trfExpDocs = (trfExps?.docs || []).map((d) => ({ id: d.id, ...d.data() } as any));
      const movDocs = (movs?.docs || []).map((d) => ({ id: d.id, ...d.data() }) as CashMovement);
      const openFloats = (floats?.docs || []).filter((d) => d.data().status !== "closed");

      const envLabel = (e: any) => `${e.displayNumber || ""} · ${cardName.get(e.boxId) || ""}`;

      // Cargos de tarjeta sin documento (sobres abiertos)
      const noTicket: Row[] = expDocs.filter((x) => openEnv.has(x.envelopeId) && !x.documentUrl && !x.pleoUrl).map((x) => ({
        key: x.id, label: `${x.displayNumber} · ${x.supplier || "Sin proveedor"}`, detail: `${envLabel(openEnv.get(x.envelopeId))} · hace ${daysAgo(dateIso(x.date))} d`, amount: Number(x.pleoAmount) || Number(x.totalAmount) || 0,
        tab: "tarjetas" as const, tone: "warn" as const, target: { kind: "card" as const, id: x.envelopeId, cardId: x.boxId },
      }));

      // Anticipos vencidos: efectivo y sobres de transferencia
      const overdue: Row[] = [];
      for (const m of movDocs.filter((m) => m.type === "advance" && openFloats.some((f) => f.id === m.floatId))) {
        const out = advanceOutstanding(m, movDocs.filter((x) => x.floatId === m.floatId));
        const d = daysAgo(m.date);
        if (out > 0.004 && d > ADVANCE_DAYS) overdue.push({ key: m.id, label: `${m.number} · ${m.personName || "—"}`, detail: `Efectivo · hace ${d} días sin justificar`, amount: out, tab: "cash", tone: d > ADVANCE_DAYS * 2 ? "error" : "warn" });
      }
      for (const e of draftTrf.values()) {
        const adv = (e.advances || []) as { amount: number; date: string }[];
        if (!adv.length) continue;
        const first = adv.map((a) => a.date).sort()[0];
        const advanced = adv.reduce((s, a) => s + (a.amount || 0), 0);
        const d = daysAgo(first);
        if (advanced - (e.totalAmount || 0) > 0.004 && d > ADVANCE_DAYS) overdue.push({ key: e.id, label: `${e.displayNumber} · ${e.personName}`, detail: `Transferencia · hace ${d} días`, amount: advanced - (e.totalAmount || 0), tab: "transfers", tone: d > ADVANCE_DAYS * 2 ? "error" : "warn", target: { kind: "transfer", id: e.id } });
      }

      // Sobres listos para cerrar y devueltos
      const ready: Row[] = [];
      const returned: Row[] = [];
      for (const e of openEnv.values()) {
        const own = expDocs.filter((x) => x.envelopeId === e.id);
        if (own.length && own.every((x) => x.status !== "pending") && !own.some((x) => x.conflictType)) ready.push({ key: e.id, label: envLabel(e), detail: `${own.length} gastos revisados`, amount: e.totalAmount, tab: "tarjetas", target: { kind: "card", id: e.id, cardId: e.boxId } });
        if (e.rejectionReason) returned.push({ key: e.id, label: envLabel(e), detail: `Devuelto${e.rejectedByName ? ` por ${e.rejectedByName}` : ""}: ${e.rejectionReason}`, tab: "tarjetas", tone: "error", target: { kind: "card", id: e.id, cardId: e.boxId } });
      }
      for (const e of draftTrf.values()) if (e.rejectionReason) returned.push({ key: e.id, label: `${e.displayNumber} · ${e.personName}`, detail: `Devuelto${e.rejectedByName ? ` por ${e.rejectedByName}` : ""}: ${e.rejectionReason}`, tab: "transfers", tone: "error", target: { kind: "transfer", id: e.id } });

      // Avisos: reglas fiscales y duplicados sobre lo vivo
      const issueRows: Row[] = [];
      const forDup: { id: string; supplierTaxId?: string; number?: string; total?: number }[] = [];
      const add = (key: string, label: string, where: string, issues: Issue[], tab: BoxTab, target?: Row["target"]) => {
        for (const i of issues) issueRows.push({ key: `${key}:${i.code}`, label, detail: `${where} · ${i.text}`, tab, tone: i.level === "error" ? "error" : "warn", target });
      };
      for (const x of expDocs.filter((x) => openEnv.has(x.envelopeId))) {
        const lines = (x.items || []).map((l: any) => ({ baseAmount: l.baseAmount || 0, vatRate: l.vatRate || 0, vatAmount: l.vatAmount || 0 }));
        add(x.id, `${x.displayNumber} · ${x.supplier || "—"}`, "Tarjeta", checkExpense({ documentType: x.type, supplierTaxId: x.supplierTaxId, lines, irpfAmount: x.irpfAmount, date: dateIso(x.date) }), "tarjetas", { kind: "card", id: x.envelopeId, cardId: x.boxId });
        forDup.push({ id: `c:${x.id}`, supplierTaxId: x.supplierTaxId, number: x.supplierNumber, total: x.totalAmount });
      }
      for (const x of trfExpDocs.filter((x) => draftTrf.has(x.envelopeId))) {
        add(x.id, `${draftTrf.get(x.envelopeId)?.displayNumber || ""} · ${x.supplier || "—"}`, "Transferencia", checkExpense({ documentType: x.type, supplierTaxId: x.supplierTaxId, lines: x.items || [], irpfAmount: x.irpfAmount, date: x.date }), "transfers", { kind: "transfer", id: x.envelopeId });
        forDup.push({ id: `t:${x.id}`, supplierTaxId: x.supplierTaxId, number: x.supplierNumber, total: x.totalAmount });
      }
      for (const m of movDocs.filter((m) => (m.type === "expense" || m.type === "settlement") && m.status !== "accounted")) {
        add(m.id, `${m.number} · ${m.supplier || "—"}`, "Efectivo", checkExpense({ documentType: m.documentType, supplierTaxId: m.supplierTaxId, lines: m.lines || [], date: m.date, paidInCash: m.type === "expense", total: m.amount }), "cash");
        forDup.push({ id: `m:${m.id}`, supplierTaxId: m.supplierTaxId, number: (m as any).supplierNumber, total: m.amount });
      }
      const dups = findDuplicates(forDup);
      for (const [id, issues] of dups) {
        const [kind, rid] = [id.slice(0, 1), id.slice(2)];
        const src = kind === "c" ? expDocs.find((x) => x.id === rid) : kind === "t" ? trfExpDocs.find((x) => x.id === rid) : movDocs.find((x) => x.id === rid);
        if (!src) continue;
        const label = kind === "m" ? `${(src as any).number} · ${(src as any).supplier || "—"}` : `${(src as any).displayNumber || ""} · ${(src as any).supplier || "—"}`.replace(/^ · /, "");
        add(id, label, kind === "c" ? "Tarjeta" : kind === "t" ? "Transferencia" : "Efectivo", issues, kind === "c" ? "tarjetas" : kind === "t" ? "transfers" : "cash");
      }
      issueRows.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === "error" ? -1 : 1));

      if (!alive) return;
      setData({
        inbox: (inbox?.docs || []).filter((d) => d.data().status === "new").length,
        floats: openFloats.map((f) => ({ id: f.id, label: f.data().name || f.data().code || "Caja", balance: balanceOf(movDocs.filter((m) => m.floatId === f.id)) })),
        noTicket, overdue: overdue.sort((a, b) => (b.amount || 0) - (a.amount || 0)), ready, returned, issues: issueRows,
      });
    })();
    return () => { alive = false; };
  }, [projectId]);

  const tiles = useMemo(() => data ? [
    { label: "En la bandeja", n: data.inbox, tab: "bandeja" as const },
    { label: "Cargos sin ticket", n: data.noTicket.length, tab: "tarjetas" as const },
    { label: "Anticipos vencidos", n: data.overdue.length, tab: "cash" as const },
    { label: "Avisos", n: data.issues.length, tab: null },
  ] : [], [data]);

  if (!data) return <div className="px-6 pt-6 sm:px-10"><div className="h-24 animate-pulse rounded-lg bg-slate-100" /></div>;

  return (
    <div className="space-y-8 px-6 pb-10 pt-6 sm:px-10">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <button key={t.label} type="button" onClick={() => (t.tab ? onGo(t.tab) : document.getElementById("box-avisos")?.scrollIntoView({ behavior: "smooth" }))}
            className="rounded-lg border border-slate-200 px-4 py-3 text-left hover:border-slate-300">
            <span className="block text-xs text-slate-500">{t.label}</span>
            <span className={`mt-1 block text-2xl font-semibold tabular-nums ${t.n ? "text-slate-900" : "text-slate-300"}`}>{t.n}</span>
          </button>
        ))}
      </div>

      {data.floats.length > 0 && (
        <section>
          <h2 className="mb-2 text-[13px] font-semibold text-slate-900">Efectivo</h2>
          <div className="flex flex-wrap gap-3">
            {data.floats.map((f) => (
              <button key={f.id} type="button" onClick={() => onGo("cash")} className="rounded-lg border border-slate-200 px-4 py-2.5 text-left hover:border-slate-300">
                <span className="block text-xs text-slate-500">{f.label}</span>
                <span className="block text-[15px] font-semibold tabular-nums text-slate-900">{money(f.balance)}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <List title="Sobres devueltos" rows={data.returned} onGo={onGo} />
      <List title="Anticipos vencidos" rows={data.overdue} onGo={onGo} />
      <List title="Cargos sin ticket" rows={data.noTicket} onGo={onGo} />
      <List title="Listos para cerrar" rows={data.ready} onGo={onGo} />
      <div id="box-avisos"><List title="Avisos" rows={data.issues} onGo={onGo} empty="Sin duplicados ni problemas fiscales" /></div>
    </div>
  );
}

function List({ title, rows, onGo, empty }: { title: string; rows: Row[]; onGo: (tab: BoxTab, target?: Row["target"]) => void; empty?: string }) {
  const [all, setAll] = useState(false);
  if (!rows.length && !empty) return null;
  const shown = all ? rows : rows.slice(0, 6);
  return (
    <section>
      <h2 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-slate-900">{title} <span className="font-normal tabular-nums text-slate-400">{rows.length}</span></h2>
      {rows.length === 0 ? <p className="text-[13px] text-slate-400">{empty}</p> : (
        <div className="overflow-hidden rounded-lg border border-slate-200">
          {shown.map((r) => (
            <button key={r.key} type="button" onClick={() => onGo(r.tab, r.target)} className="flex w-full items-center gap-3 border-b border-slate-100 px-4 py-2.5 text-left last:border-0 hover:bg-[#FAFAFA]">
              {r.tone && <AlertTriangle size={14} className={`flex-shrink-0 ${r.tone === "error" ? "text-red-600" : "text-amber-600"}`} />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] text-slate-900">{r.label}</span>
                <span className="block truncate text-xs text-slate-500">{r.detail}</span>
              </span>
              {r.amount !== undefined && <span className="text-[13px] tabular-nums text-slate-700">{money(r.amount)}</span>}
              <ChevronRight size={14} className="flex-shrink-0 text-slate-300" />
            </button>
          ))}
          {rows.length > 6 && <button type="button" onClick={() => setAll(!all)} className="w-full px-4 py-2 text-left text-xs text-slate-500 hover:text-slate-900">{all ? "Ver menos" : `Ver los ${rows.length}`}</button>}
        </div>
      )}
    </section>
  );
}
