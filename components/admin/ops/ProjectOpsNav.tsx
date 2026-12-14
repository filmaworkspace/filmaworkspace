"use client";

// Cabecera común de las pantallas de un proyecto en el admin: nombre y
// pestañas Ficha · Configuración · Presupuesto · Datos · Cambios.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ds";
import { useAdminData } from "@/components/admin/AdminData";

export function ProjectOpsNav({ projectId, actions }: { projectId: string; actions?: React.ReactNode }) {
  const pathname = usePathname();
  const { projects } = useAdminData();
  const p = projects.find((x) => x.id === projectId);
  const base = `/admindashboard/project/${projectId}`;
  const tabs = [
    { href: base, label: "Ficha" },
    { href: `${base}/config`, label: "Configuración" },
    { href: `${base}/budget`, label: "Presupuesto" },
    { href: `${base}/data`, label: "Datos" },
    { href: `/admindashboard/changes?q=${encodeURIComponent(projectId)}`, label: "Cambios" },
  ];
  return (
    <div>
      <Link href="/admindashboard/projects" className="mb-2 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"><ArrowLeft size={12} /> Proyectos</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-[22px] font-semibold tracking-tight text-slate-900">
          {p?.name || projectId}
          {p?.frozen && <Badge tone="info">Congelado</Badge>}
          {p?.trashedAt && <Badge tone="danger">Papelera</Badge>}
        </h1>
        <div className="flex items-center gap-2">{actions}</div>
      </div>
      <nav className="mt-4 flex gap-1 border-b border-slate-200">
        {tabs.map((t) => {
          const active = t.href === base ? pathname === base : pathname.startsWith(t.href.split("?")[0]);
          return (
            <Link key={t.href} href={t.href} className={`-mb-px border-b-2 px-3 pb-2 text-[13px] ${active ? "border-slate-900 font-medium text-slate-900" : "border-transparent text-slate-500 hover:text-slate-900"}`}>{t.label}</Link>
          );
        })}
      </nav>
    </div>
  );
}
