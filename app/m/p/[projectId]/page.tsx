"use client";

// Proyecto en el móvil: su cabecera y sus entornos. Cada entorno tiene sus
// propias pantallas (como en la web): /contabilidad y /equipo.

import { useMemo } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronRight, QrCode, Receipt, Users } from "lucide-react";
import { canScanAccreditations } from "@/components/mobile/roles";
import { useMobileData } from "@/components/mobile/MobileData";
import { coverGradient } from "@/lib/projectCover";
import { Empty } from "@/components/mobile/ui";
import { NoProjectAccess, ProjectSkeleton, ROLE_LABEL, useMobileProject } from "@/components/mobile/project";

export default function MobileProject() {
  const { projectId } = useParams() as { projectId: string };
  const mp = useMobileProject(projectId);
  const { data } = useMobileData();
  const approvals = useMemo(() => (data?.approvals || []).filter((a) => a.projectId === projectId), [data, projectId]);
  const myDocs = useMemo(() => (data?.myDocs || []).filter((d) => d.projectId === projectId), [data, projectId]);

  if (mp === undefined) return <ProjectSkeleton />;
  if (mp === null) return <NoProjectAccess />;
  const { project, member } = mp;
  const roleLine = [ROLE_LABEL[member.role] || member.role || member.position, member.department].filter(Boolean).join(" · ");
  const rejected = myDocs.filter((d) => d.state === "rejected").length;

  const envs = [
    mp.accounting && {
      href: `/m/p/${projectId}/contabilidad`, label: "Contabilidad", icon: Receipt, color: "#2F52E0",
      detail: [approvals.length ? `${approvals.length} por aprobar` : "", rejected ? `${rejected} ${rejected === 1 ? "rechazado" : "rechazados"}` : "", myDocs.length && !rejected ? `${myDocs.length} ${myDocs.length === 1 ? "documento tuyo" : "documentos tuyos"} en curso` : ""].filter(Boolean).join(" · ") || "Presupuesto, POs, facturas y caja",
      alert: approvals.length + rejected,
    },
    mp.team && { href: `/m/p/${projectId}/equipo`, label: "Equipo", icon: Users, color: "#6BA319", detail: "Crew y calendario", alert: 0 },
  ].filter(Boolean) as { href: string; label: string; icon: React.ElementType; color: string; detail: string; alert: number }[];

  return (
    <div className="space-y-6">
      <div className="-mx-4 -mt-4">
        <div className="relative h-28 px-4 pb-3 pt-3" style={project.coverUrl ? { backgroundImage: `url(${project.coverUrl})`, backgroundSize: "cover", backgroundPosition: "center" } : { background: coverGradient(projectId) }}>
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-black/5" />
          <Link href="/m" className="relative inline-flex h-8 items-center rounded-full bg-black/25 px-3 text-[12px] text-white backdrop-blur">‹ Proyectos</Link>
          <div className="absolute inset-x-4 bottom-3">
            <h1 className="truncate text-[22px] font-semibold leading-tight tracking-tight text-white">{project.name}</h1>
            <p className="truncate text-[12px] text-white/80">{[roleLine, project.phase].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
      </div>

      {canScanAccreditations(member) && (
        <Link href={`/m/p/${projectId}/acreditaciones`} className="flex items-center gap-3 rounded-2xl bg-slate-900 px-4 py-3.5 text-white active:opacity-90">
          <QrCode size={20} />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">Escanear acreditaciones</span>
            <span className="block text-xs text-white/70">Comprueba en el set quién es y si su acreditación vale</span>
          </span>
          <ChevronRight size={18} className="text-white/50" />
        </Link>
      )}

      {envs.length === 0 ? (canScanAccreditations(member) ? null : <Empty>No tienes acceso a ningún entorno de este proyecto</Empty>) : (
        <div className="space-y-3">
          {envs.map((e) => (
            <Link key={e.href} href={e.href} className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-4 active:bg-slate-50">
              <span className="relative flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl text-white" style={{ background: e.color }}>
                <e.icon size={20} strokeWidth={1.8} />
                {e.alert > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1 text-[11px] font-semibold ring-2 ring-white">{e.alert}</span>}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold text-slate-900">{e.label}</span>
                <span className="block truncate text-xs text-slate-500">{e.detail}</span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-slate-300" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
