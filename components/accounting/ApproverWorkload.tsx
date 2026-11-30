"use client";

// Pendiente por aprobador (contabilidad ampliada): cuántas POs y facturas
// espera cada aprobador en su paso actual, con importes y antigüedad. Un
// documento con varios aprobadores en el paso (basta uno / todos) cuenta para
// cada uno de los que aún no han aprobado.

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Button, Modal } from "@/components/ds";
import { pendingSummary } from "@/lib/approvalFlow";
import { isAwaitingApproval } from "@/lib/approvalActions";

interface Item { kind: "po" | "invoice"; id: string; number: string; supplier: string; base: number; since: Date | null; rule: string; level: string }
interface Row { uid: string; name: string; role: string; items: Item[] }

const eur = (n: number) => `${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(n || 0)} €`;
const toDate = (v: any): Date | null => (v?.toDate ? v.toDate() : v instanceof Date ? v : null);
const daysSince = (d: Date | null) => (d ? Math.max(0, Math.floor((Date.now() - d.getTime()) / 86_400_000)) : null);

export function ApproverWorkload({ open, onClose, projectId }: { open: boolean; onClose: () => void; projectId: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [blocked, setBlocked] = useState<Item[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setRows(null); setExpanded(null);
    (async () => {
      const [poSnap, invSnap, memSnap] = await Promise.all([
        getDocs(query(collection(db, `projects/${projectId}/pos`), where("status", "==", "pending"))),
        getDocs(collection(db, `projects/${projectId}/invoices`)),
        getDocs(collection(db, `projects/${projectId}/members`)),
      ]);
      const members = new Map(memSnap.docs.map((d) => [d.id, d.data()]));
      const by = new Map<string, Row>();
      const stuck: Item[] = [];
      const take = (kind: "po" | "invoice", id: string, d: any) => {
        // Mismo criterio que «Pendiente de ti»: sin aprobar, vivo y con un paso pendiente.
        if (kind === "po" ? !isAwaitingApproval("po", d) : (d.approvedAt || ["rejected", "cancelled", "draft"].includes(d.status) || d.approvalStatus === "rejected" || !(d.approvalSteps || []).length)) return;
        const s = pendingSummary(d);
        const item: Item = {
          kind, id,
          number: kind === "po" ? `PO-${String(d.number || "").padStart(4, "0")}` : d.displayNumber || `FRA-${d.number || ""}`,
          supplier: d.supplier || "—", base: Number(d.baseAmount) || 0,
          // Desde que llegó al paso actual (o desde que se creó)
          since: toDate(s.current?.approvedAt) || toDate(d.submittedAt) || toDate(d.createdAt),
          rule: s.rule, level: s.currentIndex >= 0 ? `Nivel ${s.currentIndex + 1}` : "",
        };
        if (s.state !== "pending" || !s.waitingFor.length) { stuck.push(item); return; }
        for (const w of s.waitingFor) {
          const m = members.get(w.uid);
          const r: Row = by.get(w.uid) || { uid: w.uid, name: m?.name || w.name || "Sin nombre", role: [m?.role, m?.department, m?.position].filter(Boolean).join(" · "), items: [] };
          r.items.push(item);
          by.set(w.uid, r);
        }
      };
      poSnap.docs.forEach((d) => take("po", d.id, d.data()));
      invSnap.docs.forEach((d) => take("invoice", d.id, d.data()));
      setRows([...by.values()].sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name, "es")));
      setBlocked(stuck);
    })().catch(() => setRows([]));
  }, [open, projectId]);

  const totals = useMemo(() => {
    const docs = new Map<string, Item>();
    for (const r of rows || []) for (const i of r.items) docs.set(`${i.kind}:${i.id}`, i);
    const all = [...docs.values()];
    return { po: all.filter((i) => i.kind === "po").length, inv: all.filter((i) => i.kind === "invoice").length };
  }, [rows]);

  const stat = (items: Item[], kind: "po" | "invoice") => {
    const list = items.filter((i) => i.kind === kind);
    return { n: list.length, base: list.reduce((a, i) => a + i.base, 0) };
  };

  return (
    <Modal open={open} onClose={onClose} title="Pendiente por aprobador" width="max-w-4xl" footer={<Button onClick={onClose}>Cerrar</Button>}>
      {!rows ? <p className="py-10 text-center text-[13px] text-slate-500">Cargando…</p> : rows.length === 0 && blocked.length === 0 ? (
        <p className="py-10 text-center text-[13px] text-slate-500">No hay POs ni facturas pendientes de aprobar</p>
      ) : (
        <div className="space-y-4">
          <p className="text-[13px] text-slate-600">
            <span className="tabular-nums text-slate-900">{totals.po}</span> {totals.po === 1 ? "PO" : "POs"} y <span className="tabular-nums text-slate-900">{totals.inv}</span> {totals.inv === 1 ? "factura" : "facturas"} esperando aprobación. Un documento con varios aprobadores en su paso cuenta para cada uno que aún no ha aprobado.
          </p>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-slate-200 bg-[#FAFAFA] text-xs text-slate-500">
                  <th className="px-3 py-2 text-left font-medium">Aprobador</th>
                  <th className="px-3 py-2 text-right font-medium">POs</th>
                  <th className="px-3 py-2 text-right font-medium">Base POs</th>
                  <th className="px-3 py-2 text-right font-medium">Facturas</th>
                  <th className="px-3 py-2 text-right font-medium">Base facturas</th>
                  <th className="px-3 py-2 text-right font-medium">Más antiguo</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const po = stat(r.items, "po"), inv = stat(r.items, "invoice");
                  const oldest = Math.max(...r.items.map((i) => daysSince(i.since) ?? 0));
                  const open = expanded === r.uid;
                  return (
                    <Fragment key={r.uid}>
                      <tr className="cursor-pointer border-b border-slate-100 hover:bg-[#FAFAFA]" onClick={() => setExpanded(open ? null : r.uid)} aria-expanded={open}>
                        <td className="px-3 py-2">
                          <span className="flex items-center gap-2">
                            <ChevronRight size={13} className={`flex-shrink-0 text-slate-400 transition-transform ${open ? "rotate-90" : ""}`} />
                            <span className="min-w-0"><span className="block text-slate-900">{r.name}</span>{r.role && <span className="block text-xs text-slate-500">{r.role}</span>}</span>
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium">{po.n || <span className="text-slate-300">0</span>}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-600">{po.n ? eur(po.base) : ""}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium">{inv.n || <span className="text-slate-300">0</span>}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-600">{inv.n ? eur(inv.base) : ""}</td>
                        <td className={`px-3 py-2 text-right tabular-nums ${oldest > 3 ? "font-medium text-red-700" : "text-slate-600"}`}>{oldest === 0 ? "hoy" : `${oldest} d`}</td>
                      </tr>
                      {open && r.items.sort((a, b) => (a.since?.getTime() || 0) - (b.since?.getTime() || 0)).map((i) => (
                        <tr key={`${i.kind}:${i.id}`} className="border-b border-slate-100 bg-[#FCFCFD] text-xs">
                          <td className="py-1.5 pl-10 pr-3" colSpan={2}>
                            <Link href={`/project/${projectId}/accounting/${i.kind === "po" ? "pos" : "invoices"}/${i.id}`} className="font-mono text-slate-700 hover:underline">{i.number}</Link>
                            <span className="ml-2 text-slate-600">{i.supplier}</span>
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums text-slate-600">{eur(i.base)}</td>
                          <td className="px-3 py-1.5 text-slate-500" colSpan={2}>{[i.level, i.rule].filter(Boolean).join(" · ")}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums text-slate-500">{(daysSince(i.since) ?? 0) === 0 ? "hoy" : `${daysSince(i.since)} d`}</td>
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          {blocked.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
              <p className="font-medium">{blocked.length} {blocked.length === 1 ? "documento sin aprobador en su paso" : "documentos sin aprobador en su paso"}</p>
              <p className="mt-1 text-xs">{blocked.map((b) => b.number).join(", ")}. Se pueden reparar desde la ficha de cada documento.</p>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
