"use client";

// Caja de un proyecto (Contabilidad), para quien la lleva: firmas pendientes,
// efectivo de cada caja y anticipos sin justificar.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Camera, ChevronRight, Loader2, PenLine } from "lucide-react";
import { addToInbox } from "@/lib/box/inbox";
import { useUser } from "@/contexts/UserContext";
import { isCashierIn, loadCashierProject, type CashierData } from "@/lib/box/cashier";
import { ENV_COLOR, MobileHeader, NoProjectAccess, ProjectSkeleton, useMobileProject } from "@/components/mobile/project";
import { directionLabel, MOMENT_LABEL } from "@/lib/box/signatures";
import { PullToRefresh } from "@/components/mobile/gestures";
import { Card, Empty, SectionTitle, ago, money } from "@/components/mobile/ui";

export default function MobileProjectCash() {
  const { projectId } = useParams() as { projectId: string };
  const { user } = useUser();
  const mp = useMobileProject(projectId);
  const [data, setData] = useState<CashierData | null | false>(null);
  const photo = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(0);
  const sendPhotos = async (files: File[]) => {
    if (!user?.uid || !files.length) return;
    setSending(true);
    let ok = 0;
    for (const f of files) { try { await addToInbox(projectId, f, { uid: user.uid, name: user.name }, "app"); ok++; } catch { /* se informa abajo */ } }
    setSending(false);
    setSent((n) => n + ok);
    if (ok < files.length) alert(`No se ${files.length - ok === 1 ? "ha podido subir un documento" : `han podido subir ${files.length - ok} documentos`}. Inténtalo de nuevo con conexión.`);
  };
  const load = useCallback(async () => {
    if (!user?.uid || !mp) return;
    if (!(await isCashierIn(user.uid, projectId))) { setData(false); return; }
    setData(await loadCashierProject({ id: projectId, name: mp.project.name || "" }));
  }, [user?.uid, mp, projectId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const on = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [load]);

  if (mp === undefined || data === null) return <ProjectSkeleton />;
  if (mp === null) return <NoProjectAccess />;
  if (data === false) return <Empty>No llevas la caja de este proyecto</Empty>;
  const many = false;

  return (
    <PullToRefresh onRefresh={load}>
      <div className="mb-6"><MobileHeader back={`/m/p/${projectId}/contabilidad`} backLabel="Contabilidad" crumbs={[mp.project.name, "Contabilidad"]} title="Caja" accent={ENV_COLOR.accounting} /></div>

      <input ref={photo} type="file" accept="image/*,application/pdf" capture="environment" multiple className="hidden"
        onChange={(e) => { void sendPhotos([...(e.target.files || [])]); e.target.value = ""; }} />
      <button type="button" onClick={() => photo.current?.click()} disabled={sending}
        className="mb-6 flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-white active:opacity-90 disabled:opacity-70" style={{ background: ENV_COLOR.accounting }}>
        {sending ? <Loader2 size={20} className="animate-spin" /> : <Camera size={20} />}
        <span className="flex-1 text-left text-[15px] font-semibold">{sending ? "Enviando…" : "Fotografiar ticket"}</span>
        {sent > 0 && !sending && <span className="text-xs text-white/80">{sent} {sent === 1 ? "enviado" : "enviados"} a la bandeja</span>}
      </button>

      <section className="mb-6">
        <SectionTitle count={data.pending.length}>Para firmar</SectionTitle>
        {data.pending.length === 0 ? <Empty>Nada pendiente de firma</Empty> : (
          <div className="space-y-2">
            {data.pending.map((r) => (
              <Link key={`${r.projectId}:${r.id}`} href={`/m/p/${projectId}/contabilidad/caja/firma/${r.id}`}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 active:bg-slate-50">
                <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-slate-900 text-white"><PenLine size={17} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium text-slate-900">{r.personName}</span>
                  <span className="block truncate text-xs text-slate-500">{MOMENT_LABEL[r.moment]} · {r.reference}{many && r.projectName ? ` · ${r.projectName}` : ""} · {ago(r.requestedAt)}</span>
                </span>
                <span className="text-right">
                  <span className="block text-[15px] font-semibold tabular-nums">{money(r.amount)}</span>
                  <span className="block text-[11px] text-slate-500">{directionLabel(r.direction)}</span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="mb-6">
        <SectionTitle count={data.floats.length}>Efectivo en caja</SectionTitle>
        {data.floats.length === 0 ? <Empty>Sin cajas de efectivo abiertas</Empty> : (
          <Card>
            {data.floats.map((f) => (
              <div key={`${f.projectId}:${f.id}`} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium text-slate-900">{f.name}</span>
                  <span className="block truncate text-xs text-slate-500">{[f.code, many ? f.projectName : ""].filter(Boolean).join(" · ")}</span>
                </span>
                <span className={`text-[15px] font-semibold tabular-nums ${f.balance < 0 ? "text-red-700" : "text-slate-900"}`}>{money(f.balance)}</span>
              </div>
            ))}
          </Card>
        )}
      </section>

      <section>
        <SectionTitle count={data.advances.length}>Anticipos sin justificar</SectionTitle>
        {data.advances.length === 0 ? <Empty>Todo justificado</Empty> : (
          <Card>
            {data.advances.map((a) => {
              const days = Math.floor((Date.now() - new Date(`${a.date}T12:00:00`).getTime()) / 86_400_000);
              return (
                <Link key={`${a.projectId}:${a.id}`} href={`/project/${a.projectId}/accounting/box`} className="flex items-center gap-3 px-4 py-3 active:bg-slate-50">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-slate-900">{a.personName}</span>
                    <span className="block truncate text-xs text-slate-500">
                      <span className="font-mono">{a.number}</span> · {a.floatName}{many ? ` · ${a.projectName}` : ""} · <span className={days > 7 ? "text-amber-700" : ""}>{days <= 0 ? "hoy" : `hace ${days} d`}</span>
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block text-[13px] font-semibold tabular-nums">{money(a.outstanding)}</span>
                    {a.outstanding !== a.amount && <span className="block text-[11px] text-slate-500">de {money(a.amount)}</span>}
                  </span>
                  <ChevronRight size={16} className="text-slate-300" />
                </Link>
              );
            })}
          </Card>
        )}
      </section>
    </PullToRefresh>
  );
}
