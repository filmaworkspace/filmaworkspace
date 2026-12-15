"use client";

// ─── Raíl de Slate ───────────────────────────────────────────────────────────
// Slate no usa la cabecera de Filma: todo el marco es un raíl oscuro a la
// izquierda (logo, proyecto, secciones, vuelta al dashboard) y el contenido
// queda limpio en blanco. Dentro de un proyecto las secciones se agrupan como
// en una producción: guion y desglose, elementos y producción.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  UserPlus,
  Boxes,
  ArrowLeft, Calculator, CalendarDays, ChevronsLeft, ChevronsRight, Clapperboard, FileDown, FileText,
  LayoutDashboard, LayoutGrid, LibraryBig, ListOrdered, MapPin, UsersRound, type LucideIcon,
} from "lucide-react";
import type { BudgetingDraft } from "@/lib/budgeting";
import { Avatar } from "@/components/slate/PeopleModal";
import type { Presence } from "@/lib/slate/presence";
import SlateLogo from "@/components/slate/SlateLogo";
import { FORMAT_LABEL, SLATE_ACCENT, STAGE_LABEL, slateArt, slateInfoOf } from "@/lib/slate";

export type SlateSection = "ficha" | "guion" | "desglose" | "personajes" | "localizaciones" | "necesidades" | "equipo" | "plan" | "disponibilidad" | "orden" | "presupuesto";

interface Item { id: SlateSection; label: string; icon: LucideIcon; soon?: boolean }
const GROUPS: { label: string | null; items: Item[] }[] = [
  { label: null, items: [{ id: "ficha", label: "Resumen", icon: LayoutDashboard }] },
  { label: "Guion", items: [
    { id: "guion", label: "Guion", icon: FileText },
    { id: "desglose", label: "Desglose", icon: ListOrdered },
  ] },
  { label: "Elementos", items: [
    { id: "personajes", label: "Personajes", icon: Clapperboard },
    { id: "localizaciones", label: "Localizaciones", icon: MapPin },
    { id: "necesidades", label: "Necesidades", icon: Boxes },
  ] },
  { label: "Producción", items: [
    { id: "equipo", label: "Equipo", icon: UsersRound },
    { id: "plan", label: "Plan de rodaje", icon: CalendarDays },
    { id: "presupuesto", label: "Presupuesto", icon: Calculator },
  ] },
];

// Disponibilidad y órdenes de rodaje viven dentro del plan (botones en su
// cabecera), así que en el raíl se ilumina «Plan de rodaje».
const IN_PLAN: SlateSection[] = ["plan", "disponibilidad", "orden"];
const railOn = (id: SlateSection, active: SlateSection | "board") => id === active || (id === "plan" && IN_PLAN.includes(active as SlateSection));

export const sectionHref = (draftId: string, id: SlateSection) => (id === "presupuesto" ? `/slate/${draftId}` : `/slate/${draftId}/${id}`);

const ITEM = "group relative mb-px flex h-[30px] w-full items-center gap-2 rounded-md text-[12.5px] transition-colors";
const IDLE = "text-white/55 hover:bg-white/[0.05] hover:text-white/90";
const ON = "bg-white/[0.08] font-medium text-white";

export default function SlateRail({ draftId, draft, active, collapsed, onToggle, onRename, onLibrary, online = [], meUid = "", onPeople }: {
  draftId: string | null; draft: BudgetingDraft | null; active: SlateSection | "board";
  collapsed: boolean; onToggle: () => void; onRename: (name: string) => void; onLibrary: () => void;
  online?: Presence[]; meUid?: string; onPeople?: () => void;
}) {
  const info = slateInfoOf(draft?.slate);
  const stage = draft?.sentToProjectId ? "greenlight" : info.stage;

  return (
    <aside className={`sticky top-0 flex h-screen flex-shrink-0 flex-col bg-[#121212] text-white transition-[width] duration-200 ${collapsed ? "w-14" : "w-[216px]"}`}>
      <div className={`flex h-12 flex-shrink-0 items-center ${collapsed ? "justify-center" : "px-4"}`}>
        <Link href="/slate" title="Tablero de proyectos" className="group/logo flex items-center">
          {collapsed
            ? <SlateLogo variant="mark" color="#FFFFFF" className="h-4 w-auto transition-[fill] group-hover/logo:[&_g]:fill-[#E2762D]" />
            : <SlateLogo variant="full" color="#FFFFFF" tagColor="rgba(255,255,255,0.7)" className="h-[21px] w-auto group-hover/logo:[&>g>g:last-child]:fill-[#E2762D]" />}
        </Link>
      </div>

      {draftId ? (
        <>
          <ProjectBlock draftId={draftId} draft={draft} collapsed={collapsed} onRename={onRename}
            meta={<>{FORMAT_LABEL[info.format]} · <span style={{ color: stage === "greenlight" ? SLATE_ACCENT : undefined }}>{STAGE_LABEL[stage]}</span></>}
            posterUrl={info.posterUrl} />
          {draft && onPeople && <PeopleRow draft={draft} online={online} meUid={meUid} collapsed={collapsed} onClick={onPeople} />}

          <nav className="flex-1 overflow-y-auto px-2 pb-3">
            {GROUPS.map((g, gi) => (
              <div key={gi} className={gi ? "mt-3.5" : "mt-1"}>
                {g.label && !collapsed && <p className="mb-0.5 px-2 font-mono text-[9.5px] uppercase tracking-[0.16em] text-white/30">{g.label}</p>}
                {g.label && collapsed && <div className="mx-3 mb-2 border-t border-white/10" />}
                {g.items.map((it) => (
                  <div key={it.id}>
                    <RailLink href={sectionHref(draftId, it.id)} icon={it.icon} label={it.label} on={railOn(it.id, active)} collapsed={collapsed} soon={it.soon}
                      here={online.filter((o) => (it.id === "plan" ? IN_PLAN.includes(o.section as SlateSection) : o.section === it.id))} />
                    {it.id === "presupuesto" && active === "presupuesto" && !collapsed && (
                      <div className="mb-1 ml-[15px] border-l border-white/10 pl-1.5">
                        <Link href={`/slate/${draftId}/personal`} className={`${ITEM} h-7 px-2 ${IDLE}`}><UsersRound size={13} className="text-white/35" /> Mesa de personal</Link>
                        <button onClick={onLibrary} className={`${ITEM} h-7 px-2 ${IDLE}`}><LibraryBig size={13} className="text-white/35" /> Librería</button>
                        <Link href={`/slate/${draftId}?reports=1`} className={`${ITEM} h-7 px-2 ${IDLE}`}><FileDown size={13} className="text-white/35" /> Reportes</Link>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </nav>
        </>
      ) : (
        <nav className="flex-1 px-2 pt-1">
          <RailLink href="/slate" icon={LayoutGrid} label="Tablero de proyectos" on={active === "board"} collapsed={collapsed} />
        </nav>
      )}

      <div className="flex-shrink-0 border-t border-white/[0.07] p-2">
        {draftId && <RailLink href="/slate" icon={LayoutGrid} label="Tablero de proyectos" on={false} collapsed={collapsed} />}
        <RailLink href="/dashboard" icon={ArrowLeft} label="Filma Workspace" on={false} collapsed={collapsed} />
        <button onClick={onToggle} aria-label={collapsed ? "Expandir menú" : "Contraer menú"} title={collapsed ? "Expandir menú" : "Contraer menú"}
          className={`${ITEM} ${collapsed ? "justify-center" : "px-2"} ${IDLE}`}>
          {collapsed ? <ChevronsRight size={14} /> : <><ChevronsLeft size={14} /> Contraer</>}
        </button>
      </div>
    </aside>
  );
}

/** Personas del proyecto bajo el nombre: avatares (punto naranja si están dentro) y botón para invitar. */
function PeopleRow({ draft, online, meUid, collapsed, onClick }: { draft: BudgetingDraft; online: Presence[]; meUid: string; collapsed: boolean; onClick: () => void }) {
  const info = draft.memberInfo || {};
  const uids = [draft.ownerUid, ...(draft.members || []).filter((u) => u !== draft.ownerUid)].filter((u) => u !== meUid);
  const isLive = (u: string) => online.some((o) => o.uid === u);
  const sorted = [...uids].sort((a, b) => Number(isLive(b)) - Number(isLive(a)));
  if (collapsed) {
    return (
      <button onClick={onClick} title="Personas en el proyecto" aria-label="Personas en el proyecto" className="mx-auto mb-2 flex h-8 w-8 items-center justify-center rounded-md text-white/50 hover:bg-white/[0.06] hover:text-white">
        {online.length ? <span className="text-[11px] font-semibold text-[#EE9A5E]">{online.length + 1}</span> : <UserPlus size={14} />}
      </button>
    );
  }
  return (
    <button onClick={onClick} className="group/people mx-2 mb-2 flex items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/[0.06]">
      {sorted.length > 0 ? (
        <span className="flex -space-x-1.5">
          {sorted.slice(0, 4).map((u) => (
            <span key={u} className={isLive(u) ? "" : "opacity-45"}>
              <Avatar uid={u} name={info[u]?.name || (u === draft.ownerUid ? draft.ownerName : "") || "?"} size={20} online={isLive(u)} />
            </span>
          ))}
          {sorted.length > 4 && <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/15 text-[9px] font-semibold text-white ring-2 ring-[#121212]">+{sorted.length - 4}</span>}
        </span>
      ) : <UserPlus size={13} className="text-white/45" />}
      <span className="min-w-0 flex-1 truncate text-[11.5px] text-white/55 group-hover/people:text-white/80">
        {online.length ? `${online.length} ${online.length === 1 ? "persona" : "personas"} ahora` : sorted.length ? "Equipo del proyecto" : "Invitar a alguien"}
      </span>
    </button>
  );
}

function RailLink({ href, icon: Icon, label, on, collapsed, soon, here = [] }: { href: string; icon: LucideIcon; label: string; on: boolean; collapsed: boolean; soon?: boolean; here?: Presence[] }) {
  return (
    <Link href={href} title={collapsed ? label : undefined} aria-current={on ? "page" : undefined}
      className={`${ITEM} ${collapsed ? "justify-center" : "px-2"} ${on ? ON : IDLE}`}>
      {on && <span className="absolute -left-2 top-[7px] h-4 w-[3px] rounded-r-full" style={{ background: SLATE_ACCENT }} />}
      <Icon size={14} strokeWidth={on ? 2.1 : 1.8} style={{ color: on ? SLATE_ACCENT : undefined }} />
      {!collapsed && <span className="flex-1 truncate text-left">{label}</span>}
      {!collapsed && soon && <span className="rounded border border-white/15 px-1.5 py-px font-mono text-[9px] uppercase tracking-wider text-white/40">Pronto</span>}
      {!collapsed && here.length > 0 && (
        <span className="flex -space-x-1" title={here.map((h) => h.name).join(", ")}>
          {here.slice(0, 3).map((h) => <Avatar key={h.uid} uid={h.uid} name={h.name} size={16} />)}
        </span>
      )}
      {collapsed && here.length > 0 && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#EE9A5E]" />}
    </Link>
  );
}

function ProjectBlock({ draftId, draft, collapsed, onRename, meta, posterUrl }: {
  draftId: string; draft: BudgetingDraft | null; collapsed: boolean; onRename: (n: string) => void; meta: React.ReactNode; posterUrl: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(draft?.name || "");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!editing) setName(draft?.name || ""); }, [draft?.name, editing]);
  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);
  const done = () => { setEditing(false); if (name.trim() && name.trim() !== draft?.name) onRename(name.trim()); };

  const thumb = (
    <Link href={sectionHref(draftId, "ficha")} title={draft?.name} className="relative block h-[45px] w-[30px] flex-shrink-0 overflow-hidden rounded-md ring-1 ring-white/10" style={{ background: slateArt(draftId) }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {posterUrl && <img src={posterUrl} alt="" className="h-full w-full object-cover" />}
    </Link>
  );
  if (collapsed) return <div className="mx-auto mb-2">{thumb}</div>;
  return (
    <div className="mx-2 mb-2 flex items-center gap-2.5 rounded-lg bg-white/[0.04] p-2 ring-1 ring-white/[0.06]">
      {thumb}
      <div className="min-w-0 flex-1">
        {editing ? (
          <input ref={inputRef} value={name} onChange={(e) => setName(e.target.value)} onBlur={done} aria-label="Nombre del proyecto"
            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setName(draft?.name || ""); setEditing(false); } }}
            className="w-full rounded bg-white/10 px-1.5 py-0.5 text-[13px] font-semibold text-white focus:outline-none focus:ring-1 focus:ring-[#E2762D]" />
        ) : (
          <button onClick={() => setEditing(true)} title="Renombrar" className="line-clamp-2 text-left text-[12.5px] font-semibold leading-tight text-white hover:text-[#EE9A5E]">
            {draft?.name || ""}
          </button>
        )}
        <p className="mt-0.5 truncate text-[10.5px] text-white/45">{meta}</p>
      </div>
    </div>
  );
}
