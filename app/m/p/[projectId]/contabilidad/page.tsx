"use client";

// Contabilidad de un proyecto en el móvil: lo que te espera aquí, la caja (si
// la llevas), el presupuesto (si puedes verlo), tus documentos y las POs y
// facturas que te corresponden, con buscador. Crear y editar, en el ordenador.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { collection, getDocs, type DocumentData } from "firebase/firestore";
import { ChevronRight, Search, Wallet } from "lucide-react";
import { db } from "@/lib/firebase";
import { useUser } from "@/contexts/UserContext";
import { getScopedDocs, scopeFromMember } from "@/lib/accountingScope";
import { loadLedger } from "@/lib/ledgerClient";
import { docNumber, type PendingKind } from "@/lib/myPending";
import { isCashierIn, loadCashierProject, type CashierData } from "@/lib/box/cashier";
import { useMobileData } from "@/components/mobile/MobileData";
import { PullToRefresh } from "@/components/mobile/gestures";
import { ApprovalRow, Card, DocRow, Empty, SectionTitle, ago, money } from "@/components/mobile/ui";
import { ENV_COLOR, MobileHeader, NoProjectAccess, ProjectSkeleton, useMobileProject } from "@/components/mobile/project";

interface Budget { budgeted: number; committed: number; actual: number; available: number; tight: { code: string; used: number; budgeted: number }[] }
interface RecentDoc { kind: "po" | "invoice"; id: string; number: string; supplier: string; base: number; currency: string; status: string; tone: string; at: Date | null; text: string }

const toDate = (v: any): Date | null => (v?.toDate ? v.toDate() : null);
const PO_STATUS: Record<string, [string, string]> = {
  draft: ["Borrador", "text-slate-500"], pending: ["Pendiente", "text-amber-700"], approved: ["Aprobada", "text-slate-700"],
  rejected: ["Rechazada", "text-red-600"], closed: ["Cerrada", "text-slate-500"], cancelled: ["Anulada", "text-slate-400"],
};
function invoiceStatus(d: DocumentData): [string, string] {
  if (d.status === "cancelled" || d.status === "void") return ["Anulada", "text-slate-400"];
  if (d.status === "rejected" || d.approvalStatus === "rejected") return ["Rechazada", "text-red-600"];
  if (d.status === "paid") return ["Pagada", "text-slate-700"];
  if (!d.approvedAt && (d.approvalStatus === "pending" || d.status === "pending_approval")) return ["Pendiente", "text-amber-700"];
  if (d.status === "draft") return ["Borrador", "text-slate-500"];
  return ["Aprobada", "text-slate-700"];
}

export default function MobileAccounting() {
  const { projectId } = useParams() as { projectId: string };
  const { user } = useUser();
  const mp = useMobileProject(projectId);
  const { data, reload } = useMobileData();
  const [budget, setBudget] = useState<Budget | null>(null);
  const [recent, setRecent] = useState<RecentDoc[] | null>(null);
  const [cash, setCash] = useState<CashierData | null>(null);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"all" | "po" | "invoice">("all");

  const load = async () => {
    if (!user?.uid || !mp || !mp.accounting) return;
    const scope = scopeFromMember(user.uid, mp.member);
    const [pos, invs] = await Promise.all([
      getScopedDocs(collection(db, `projects/${projectId}/pos`), scope).catch(() => []),
      getScopedDocs(collection(db, `projects/${projectId}/invoices`), scope).catch(() => []),
    ]);
    setRecent([
      ...pos.map((s) => { const d = s.data(); const [status, tone] = PO_STATUS[d.status] || [d.status || "—", "text-slate-500"]; return { kind: "po" as const, id: s.id, number: docNumber("po", d), supplier: d.supplier || "—", base: d.baseAmount || 0, currency: d.currency || "EUR", status, tone, at: toDate(d.updatedAt) || toDate(d.createdAt), text: `${d.supplier || ""} ${d.description || d.generalDescription || ""}` }; }),
      ...invs.map((s) => { const d = s.data(); const [status, tone] = invoiceStatus(d); return { kind: "invoice" as const, id: s.id, number: docNumber("invoice", d), supplier: d.supplier || "—", base: d.baseAmount || 0, currency: d.currency || "EUR", status, tone, at: toDate(d.updatedAt) || toDate(d.createdAt), text: `${d.supplier || ""} ${d.description || ""} ${d.supplierNumber || ""}` }; }),
    ].sort((a, b) => (b.at?.getTime() || 0) - (a.at?.getTime() || 0)));
    // Caja: solo si la lleva
    if (await isCashierIn(user.uid, projectId)) setCash(await loadCashierProject({ id: projectId, name: mp.project.name || "" }).catch(() => null));
    // Presupuesto: solo si las reglas dejan leer las cifras
    try {
      const lines = await getDocs(collection(db, `projects/${projectId}/budgetLines`));
      if (lines.empty) return;
      const ledger = await loadLedger(projectId);
      let budgeted = 0;
      const tight: Budget["tight"] = [];
      lines.forEach((l) => {
        const d = l.data();
        const b = Number(d.budgeted) || 0;
        budgeted += b;
        const t = ledger.bySubId?.[l.id] || (d.code ? ledger.bySub[d.code] : null);
        const used = t ? t.committed + t.actual + t.box : 0;
        if (b > 0 && used > 0) tight.push({ code: d.code || ledger.bySubId?.[l.id]?.code || "—", used, budgeted: b });
      });
      const committed = ledger.totals.committed, actual = ledger.totals.actual + ledger.totals.box;
      tight.sort((a, b) => b.used / b.budgeted - a.used / a.budgeted);
      setBudget({ budgeted, committed, actual, available: budgeted - committed - actual, tight: tight.slice(0, 5) });
    } catch { /* sin acceso a las cifras */ }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [mp, user?.uid]);

  const approvals = useMemo(() => (data?.approvals || []).filter((a) => a.projectId === projectId), [data, projectId]);
  const myDocs = useMemo(() => (data?.myDocs || []).filter((d) => d.projectId === projectId), [data, projectId]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (recent || []).filter((r) => (kind === "all" || r.kind === kind) && (!t || `${r.number} ${r.text} ${r.status}`.toLowerCase().includes(t)));
  }, [recent, q, kind]);

  if (mp === undefined) return <ProjectSkeleton />;
  if (mp === null || !mp.accounting) return <NoProjectAccess />;
  const pct = (n: number) => (budget && budget.budgeted > 0 ? Math.min(100, Math.max(0, (n / budget.budgeted) * 100)) : 0);
  const back = `?back=${encodeURIComponent(`/m/p/${projectId}/contabilidad`)}`;
  const cashBalance = cash?.floats.reduce((a, f) => a + f.balance, 0) || 0;

  return (
    <PullToRefresh onRefresh={async () => { await Promise.all([reload(), load()]); }}>
    <div className="space-y-7">
      <MobileHeader back={`/m/p/${projectId}`} backLabel={mp.project.name} crumbs={[mp.project.name]} title="Contabilidad" accent={ENV_COLOR.accounting} />

      {approvals.length > 0 && (
        <section>
          <SectionTitle count={approvals.length}>Por aprobar</SectionTitle>
          <Card>{approvals.map((a) => <ApprovalRow key={`${a.kind}:${a.id}`} a={a} showProject={false} back={`/m/p/${projectId}/contabilidad`} />)}</Card>
        </section>
      )}

      {cash && (
        <section>
          <SectionTitle>Caja</SectionTitle>
          <Link href={`/m/p/${projectId}/contabilidad/caja`} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 active:bg-slate-50">
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-slate-900 text-white"><Wallet size={17} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium text-slate-900">{money(cashBalance)} en efectivo</span>
              <span className="block truncate text-xs text-slate-500">{[cash.pending.length ? `${cash.pending.length} para firmar` : "", cash.advances.length ? `${cash.advances.length} ${cash.advances.length === 1 ? "anticipo" : "anticipos"} sin justificar` : ""].filter(Boolean).join(" · ") || "Todo al día"}</span>
            </span>
            {cash.pending.length > 0 && <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-500 px-1.5 text-xs font-semibold text-white">{cash.pending.length}</span>}
            <ChevronRight size={16} className="shrink-0 text-slate-300" />
          </Link>
        </section>
      )}

      {budget && (
        <section>
          <SectionTitle>Presupuesto</SectionTitle>
          <Card>
            <div className="px-4 py-4">
              <p className="text-xs text-slate-500">Disponible</p>
              <p className={`text-[26px] font-semibold leading-tight tracking-tight tabular-nums ${budget.available < 0 ? "text-red-600" : "text-slate-900"}`}>{money(budget.available)}</p>
              <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-slate-100">
                <span className="bg-slate-900" style={{ width: `${pct(budget.actual)}%` }} />
                <span className="bg-slate-400" style={{ width: `${pct(budget.committed)}%` }} />
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
                <div><dt className="text-slate-500">Presupuesto</dt><dd className="font-medium tabular-nums">{money(budget.budgeted)}</dd></div>
                <div><dt className="flex items-center gap-1 text-slate-500"><span className="h-1.5 w-1.5 rounded-full bg-slate-400" />Comprometido</dt><dd className="font-medium tabular-nums">{money(budget.committed)}</dd></div>
                <div><dt className="flex items-center gap-1 text-slate-500"><span className="h-1.5 w-1.5 rounded-full bg-slate-900" />Realizado</dt><dd className="font-medium tabular-nums">{money(budget.actual)}</dd></div>
              </dl>
            </div>
            {budget.tight.map((t) => {
              const p = (t.used / t.budgeted) * 100;
              return (
                <div key={t.code} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="w-16 shrink-0 font-mono text-[12px] text-slate-600">{t.code}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <span className={`block h-full ${p > 100 ? "bg-red-500" : p > 85 ? "bg-amber-500" : "bg-slate-700"}`} style={{ width: `${Math.min(100, p)}%` }} />
                  </div>
                  <span className={`w-12 text-right text-[12px] tabular-nums ${p > 100 ? "font-medium text-red-600" : "text-slate-600"}`}>{Math.round(p)} %</span>
                </div>
              );
            })}
          </Card>
        </section>
      )}

      {myDocs.length > 0 && (
        <section>
          <SectionTitle count={myDocs.length}>Tus documentos</SectionTitle>
          <Card>{myDocs.map((d) => <DocRow key={`${d.kind}:${d.id}`} d={d} showProject={false} back={`/m/p/${projectId}/contabilidad`} />)}</Card>
        </section>
      )}

      {recent !== null && recent.length > 0 && (
        <section>
          <SectionTitle count={shown.length}>POs y facturas</SectionTitle>
          <div className="mb-2 flex gap-2">
            <label className="relative flex-1">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Número, proveedor o concepto" aria-label="Buscar"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-[14px] placeholder:text-slate-400" />
            </label>
          </div>
          <div className="mb-3 flex gap-1.5">
            {([["all", "Todo"], ["po", "POs"], ["invoice", "Facturas"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setKind(k)} className={`h-8 rounded-full px-3 text-[13px] ${kind === k ? "bg-slate-900 text-white" : "border border-slate-200 text-slate-600"}`}>{l}</button>
            ))}
          </div>
          {shown.length === 0 ? <Empty>Sin resultados</Empty> : (
            <Card>
              {shown.slice(0, 40).map((r) => (
                <Link key={`${r.kind}:${r.id}`} href={`/m/aprobaciones/${projectId}/${r.kind as PendingKind}/${r.id}${back}`} className="flex items-center gap-3 px-4 py-3 active:bg-slate-50">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono text-[11px] text-slate-500">{r.number}</span>
                      <span className={`text-[11px] ${r.tone}`}>{r.status}</span>
                    </div>
                    <p className="truncate text-[14px] font-medium text-slate-900">{r.supplier}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[14px] tabular-nums text-slate-900">{money(r.base, r.currency)}</p>
                    <p className="text-[11px] text-slate-400">{ago(r.at)}</p>
                  </div>
                  <ChevronRight size={16} className="shrink-0 text-slate-300" />
                </Link>
              ))}
            </Card>
          )}
        </section>
      )}

      {!approvals.length && !budget && !myDocs.length && !cash && recent !== null && !recent.length && <Empty>Nada que ver aquí desde el móvil todavía</Empty>}
    </div>
    </PullToRefresh>
  );
}
