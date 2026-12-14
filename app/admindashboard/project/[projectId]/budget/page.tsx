"use client";

// ─── Admin · Proyecto · Presupuesto ──────────────────────────────────────────
// El presupuesto vivo del proyecto, sus versiones (importaciones y fotos
// automáticas antes de cada cambio), comparar dos versiones línea a línea,
// volver a una anterior e importar un Excel nuevo.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { collection, getDocs, orderBy, query, type Timestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Badge, Button, Checkbox, Page, PageLoading, Select } from "@/components/ds";
import { BlockTitle, MiniEmpty, adminFetch, fmtDate } from "@/components/admin/ui";
import { ProjectOpsNav } from "@/components/admin/ops/ProjectOpsNav";
import { BudgetImporter } from "@/components/admin/ops/BudgetImporter";
import { ChangeReview, type PreviewItem, type Simulation } from "@/components/admin/ops/ChangeReview";
import { usePathLabel } from "@/components/admin/ops/labels";
import { useAdminLevel } from "@/components/admin/ops/useAdminLevel";
import { compareBudgets, flatten, type FlatLine } from "@/lib/admin/budgetImport";
import { toast } from "@/lib/toast";

interface Version { id: string; name: string; source: "import" | "snapshot"; fileName?: string; mode?: string; lines: FlatLine[]; total: number; count: number; current: boolean; createdAt: Timestamp | null; createdByName?: string }

const LIVE = "__live";
const eur = (n: number | null) => (n === null ? "—" : n.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

export default function AdminProjectBudget() {
  const { projectId } = useParams<{ projectId: string }>();
  const label = usePathLabel();
  const { can } = useAdminLevel();
  const [live, setLive] = useState<FlatLine[] | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [a, setA] = useState<string>("");
  const [b, setB] = useState<string>(LIVE);
  const [onlyChanges, setOnlyChanges] = useState(true);
  const [restore, setRestore] = useState<Version | null>(null);
  const [showImport, setShowImport] = useState(false);

  const load = useCallback(async () => {
    const base = `projects/${projectId}`;
    const [acc, lines, vs] = await Promise.all([
      getDocs(collection(db, `${base}/accounts`)),
      getDocs(collection(db, `${base}/budgetLines`)),
      getDocs(query(collection(db, `${base}/budgetVersions`), orderBy("createdAt", "desc"))).catch(() => null),
    ]);
    const fig = new Map(lines.docs.map((d) => [d.id, Number(d.data().budgeted) || 0]));
    const subs = await Promise.all(acc.docs.map((x) => getDocs(collection(db, `${base}/accounts/${x.id}/subaccounts`))));
    const flat = flatten(acc.docs.map((x, i) => ({
      code: x.data().code || "", description: x.data().description || "",
      subs: subs[i].docs.map((s) => ({ code: s.data().code || "", description: s.data().description || "", budgeted: fig.get(s.id) ?? (Number(s.data().budgeted) || 0) })),
    }))).sort((x, y) => (x.c || x.a).localeCompare(y.c || y.a, "es", { numeric: true }));
    setLive(flat);
    const vlist = (vs?.docs || []).map((d) => ({ id: d.id, ...d.data() } as Version));
    setVersions(vlist);
    setA((cur) => cur || vlist.find((v) => !v.current)?.id || vlist[0]?.id || "");
  }, [projectId]);
  useEffect(() => { load(); }, [load]);

  const linesOf = (id: string): FlatLine[] => (id === LIVE ? live || [] : versions.find((v) => v.id === id)?.lines || []);
  const cmp = useMemo(() => (a && b && live ? compareBudgets(linesOf(a), linesOf(b)) : null), [a, b, live, versions]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownRows = (cmp?.rows || []).filter((r) => !onlyChanges || r.status !== "same");
  const liveTotal = (live || []).reduce((t, l) => t + l.b, 0);
  const subCount = (live || []).filter((l) => l.c).length;

  const simulateRestore = async (): Promise<Simulation> => {
    const r = await adminFetch<{ previews: PreviewItem[]; needsDoubleConfirm: string[]; warnings: string[] }>("/api/admin/budget", { projectId, action: "restoreVersion", versionId: restore?.id, dryRun: true });
    return r;
  };

  if (!live) return <PageLoading />;
  const vName = (id: string) => (id === LIVE ? "Presupuesto actual" : versions.find((v) => v.id === id)?.name || id);

  return (
    <Page>
      <ProjectOpsNav projectId={projectId} actions={can("import") && <Button variant="primary" onClick={() => setShowImport((s) => !s)}>{showImport ? "Cerrar importación" : "Importar presupuesto"}</Button>} />

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["Total presupuestado", `${eur(liveTotal)} €`], ["Cuentas", new Set((live || []).map((l) => l.a)).size], ["Subcuentas", subCount], ["Versiones", versions.length]].map(([k, v]) => (
          <div key={String(k)} className="rounded-lg border border-slate-200 px-4 py-3"><p className="text-xs text-slate-500">{k}</p><p className="mt-0.5 text-[17px] font-semibold tabular-nums text-slate-900">{v}</p></div>
        ))}
      </div>

      {showImport && (
        <section className="mt-8">
          <BlockTitle>Importar presupuesto</BlockTitle>
          <BudgetImporter projectId={projectId} hasBudget={subCount > 0} onApplied={() => { setShowImport(false); load(); }} />
        </section>
      )}

      <section className="mt-8">
        <BlockTitle count={versions.length}>Versiones</BlockTitle>
        {versions.length === 0 ? <MiniEmpty>Aún no hay versiones. Se crean al importar y antes de cada cambio del presupuesto.</MiniEmpty> : (
          <div className="overflow-hidden rounded-lg border border-slate-200">
            {versions.map((v) => (
              <div key={v.id} className="flex items-center gap-3 border-b border-slate-100 px-4 py-2.5 text-[13px] last:border-0">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate font-medium text-slate-900">
                    {v.name}
                    {v.current && <Badge tone="success">Vigente</Badge>}
                    {v.source === "snapshot" && <Badge>Foto automática</Badge>}
                    {v.mode === "version" && <Badge tone="info">Sin aplicar</Badge>}
                  </p>
                  <p className="truncate text-xs text-slate-500">{fmtDate(v.createdAt, true)}{v.createdByName ? ` · ${v.createdByName}` : ""}{v.fileName ? ` · ${v.fileName}` : ""} · {v.count} subcuentas</p>
                </div>
                <span className="tabular-nums text-slate-700">{eur(v.total)} €</span>
                <Button size="sm" variant="ghost" onClick={() => { setA(v.id); setB(LIVE); }}>Comparar</Button>
                {can("import") && !v.current && <Button size="sm" onClick={() => setRestore(v)}>Volver a esta</Button>}
              </div>
            ))}
          </div>
        )}
      </section>

      {versions.length > 0 && (
        <section className="mt-8">
          <BlockTitle>Comparar</BlockTitle>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="w-64"><Select value={a} onChange={(e) => setA(e.target.value)}>{[LIVE, ...versions.map((v) => v.id)].map((id) => <option key={id} value={id}>{vName(id)}</option>)}</Select></div>
            <span className="text-slate-400">→</span>
            <div className="w-64"><Select value={b} onChange={(e) => setB(e.target.value)}>{[LIVE, ...versions.map((v) => v.id)].map((id) => <option key={id} value={id}>{vName(id)}</option>)}</Select></div>
            <Checkbox checked={onlyChanges} onChange={setOnlyChanges} label="Solo diferencias" />
          </div>
          {cmp && (
            <>
              <p className="mb-2 text-[13px] text-slate-600">
                Total {eur(cmp.totalA)} → {eur(cmp.totalB)} €
                <span className={`ml-2 font-medium ${cmp.totalB - cmp.totalA >= 0 ? "text-emerald-700" : "text-red-700"}`}>{cmp.totalB - cmp.totalA >= 0 ? "+" : ""}{eur(cmp.totalB - cmp.totalA)} €</span>
                <span className="ml-3 text-xs text-slate-400">{cmp.rows.filter((r) => r.status === "added").length} nuevas · {cmp.rows.filter((r) => r.status === "removed").length} quitadas · {cmp.rows.filter((r) => r.status === "changed").length} cambian</span>
              </p>
              <div className="max-h-[480px] overflow-y-auto rounded-lg border border-slate-200">
                <table className="w-full text-[12.5px]">
                  <thead className="sticky top-0 bg-[#F7F7F8] text-left text-xs text-slate-500">
                    <tr><th className="px-3 py-1.5 font-normal">Código</th><th className="px-3 py-1.5 font-normal">Descripción</th><th className="px-3 py-1.5 text-right font-normal">{vName(a).slice(0, 24)}</th><th className="px-3 py-1.5 text-right font-normal">{vName(b).slice(0, 24)}</th><th className="px-3 py-1.5 text-right font-normal">Diferencia</th></tr>
                  </thead>
                  <tbody>
                    {shownRows.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">Sin diferencias</td></tr>}
                    {shownRows.map((r) => (
                      <tr key={r.code} className="border-t border-slate-100">
                        <td className="px-3 py-1 font-mono text-[11.5px] text-slate-600">{r.code}</td>
                        <td className="max-w-[320px] truncate px-3 py-1 text-slate-800">{r.description}{r.status === "added" && <Badge tone="success">nueva</Badge>}{r.status === "removed" && <Badge tone="danger">quitada</Badge>}</td>
                        <td className="px-3 py-1 text-right tabular-nums text-slate-600">{eur(r.a)}</td>
                        <td className="px-3 py-1 text-right tabular-nums text-slate-900">{eur(r.b)}</td>
                        <td className={`px-3 py-1 text-right tabular-nums ${r.diff > 0 ? "text-emerald-700" : r.diff < 0 ? "text-red-700" : "text-slate-400"}`}>{r.diff > 0 ? "+" : ""}{eur(r.diff)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      <ChangeReview
        open={!!restore}
        onClose={() => setRestore(null)}
        title={`Volver a "${restore?.name || ""}"`}
        confirmLabel="Volver a esta versión"
        labelFor={label}
        simulate={simulateRestore}
        apply={({ reason, confirmPhrase }) => adminFetch("/api/admin/budget", { projectId, action: "restoreVersion", versionId: restore?.id, dryRun: false, reason, confirmPhrase })}
        onDone={() => { toast.success("Presupuesto restaurado"); load(); }}
      />
    </Page>
  );
}
