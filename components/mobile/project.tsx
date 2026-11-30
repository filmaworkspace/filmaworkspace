"use client";

// Piezas comunes de las pantallas de proyecto en el móvil:
// proyecto > entorno (Contabilidad, Equipo) > sección.

import { useEffect, useState } from "react";
import Link from "next/link";
import { doc, getDoc, type DocumentData } from "firebase/firestore";
import { ArrowLeft } from "lucide-react";
import { db } from "@/lib/firebase";
import { useUser } from "@/contexts/UserContext";

export interface MobileProject {
  project: DocumentData;
  member: DocumentData;
  /** Entornos a los que tiene acceso (y que el proyecto tiene activos). */
  accounting: boolean;
  team: boolean;
}

export const ROLE_LABEL: Record<string, string> = { EP: "Productor ejecutivo", PM: "Jefe de producción", Controller: "Controller", PC: "Coordinador de producción" };

/** undefined = cargando · null = sin acceso */
export function useMobileProject(projectId: string): MobileProject | null | undefined {
  const { user } = useUser();
  const [state, setState] = useState<MobileProject | null | undefined>(undefined);
  useEffect(() => {
    if (!user?.uid) return;
    let alive = true;
    Promise.all([
      getDoc(doc(db, "projects", projectId)).catch(() => null),
      getDoc(doc(db, `projects/${projectId}/members`, user.uid)).catch(() => null),
    ]).then(([p, m]) => {
      if (!alive) return;
      if (!p?.exists() || !m?.exists()) { setState(null); return; }
      const pd = p.data(), md = m.data();
      setState({
        project: pd, member: md,
        accounting: !!md.permissions?.accounting && pd.modules?.accounting !== false,
        team: !!md.permissions?.team && pd.modules?.team !== false,
      });
    });
    return () => { alive = false; };
  }, [projectId, user?.uid]);
  return state;
}

export function ProjectSkeleton() {
  return <div className="space-y-3 pt-2">{[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100" />)}</div>;
}

export function NoProjectAccess() {
  return (
    <div className="space-y-4 pt-6 text-center">
      <p className="text-[15px]">No tienes acceso a este proyecto.</p>
      <Link href="/m" className="text-[13px] font-medium text-slate-700">Volver a proyectos</Link>
    </div>
  );
}

/** Color de cada entorno (como en la web). */
export const ENV_COLOR = { accounting: "#2F52E0", team: "#6BA319" } as const;

/** Cabecera con vuelta atrás y migas: Proyecto › Entorno. */
export function MobileHeader({ back, backLabel, title, subtitle, crumbs, accent }: { back: string; backLabel: string; title: string; subtitle?: string; crumbs?: string[]; accent?: string }) {
  return (
    <div>
      <Link href={back} className="-ml-1 inline-flex h-9 items-center gap-1 text-[13px] text-slate-500"><ArrowLeft size={16} /> {backLabel}</Link>
      {crumbs && crumbs.length > 0 && <p className="text-[12px] font-medium uppercase tracking-wide text-slate-400">{crumbs.join(" · ")}</p>}
      <h1 className="flex items-center gap-2.5 text-[22px] font-semibold leading-tight tracking-tight">
        {accent && <span aria-hidden className="h-5 w-1.5 rounded-full" style={{ background: accent }} />}
        {title}
      </h1>
      {subtitle && <p className="mt-1 text-[13px] text-slate-500">{subtitle}</p>}
    </div>
  );
}
