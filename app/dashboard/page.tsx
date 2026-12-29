"use client";
import { confirmDialog } from "@/lib/toast";
import { toast as appToast } from "@/lib/toast";

// ─── Framework ────────────────────────────────────────────────────────────────
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { inter } from "@/lib/fonts";
import WelcomeScreen from "@/components/dashboard/WelcomeScreen";

// ─── Firebase ────────────────────────────────────────────────────────────────
import { db, auth } from "@/lib/firebase";
import {
  collection,
  doc,
  DocumentData,
  getDocs,
  getDoc,
  query,
  QueryDocumentSnapshot,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";

// ─── Icons ───────────────────────────────────────────────────────────────────
import {
  Archive,
  Check,
  Filter,
  LayoutGrid,
  MoreHorizontal,
  Rows2,
  Search,
  X as XIcon,
} from "lucide-react";

// ─── Internal ────────────────────────────────────────────────────────────────
import { useUser } from "@/contexts/UserContext";
import { Menu, MenuItem } from "@/components/ds";

// ─── Constants ───────────────────────────────────────────────────────────────

const PHASE_OPTIONS = [
  { value: "all", label: "Todas las fases" },
  { value: "Desarrollo", label: "Desarrollo" },
  { value: "Preproducción", label: "Preproducción" },
  { value: "Rodaje", label: "Rodaje" },
  { value: "Postproducción", label: "Postproducción" },
  { value: "Finalizado", label: "Finalizado" },
];

// Degradado propio de cada entorno, al pasar el ratón por su acceso.
const MODULE_HOVER = {
  accounting: "hover:text-white hover:bg-[linear-gradient(110deg,#2F52E0_0%,#5A55F0_55%,#7B61FF_100%)] hover:shadow-[0_6px_16px_-8px_rgba(76,80,240,.7)] focus-visible:text-white focus-visible:bg-[linear-gradient(110deg,#2F52E0_0%,#5A55F0_55%,#7B61FF_100%)]",
  team: "hover:text-white hover:bg-[linear-gradient(110deg,#4E7E0F_0%,#6BA319_60%,#86B83A_100%)] hover:shadow-[0_6px_16px_-8px_rgba(90,140,25,.7)] focus-visible:text-white focus-visible:bg-[linear-gradient(110deg,#4E7E0F_0%,#6BA319_60%,#86B83A_100%)]",
} as const;

const SORT_OPTIONS = [
  { value: "recent", label: "Recientes" },
  { value: "name", label: "Nombre" },
  { value: "phase", label: "Fase" },
];

// ─── Types ───────────────────────────────────────────────────────────────────

interface Project {
  id: string;
  name: string;
  phase: string;
  description?: string;
  producers?: string[];
  producerNames?: string[];
  role: string;
  department?: string;
  position?: string;
  permissions: { config: boolean; accounting: boolean; team: boolean };
  createdAt: Timestamp | null;
  addedAt: Timestamp | null;
  memberCount?: number;
  archived?: boolean;
  closingAt?: Timestamp | null;
  coverUrl?: string | null;
  coverPath?: string | null;
  modules?: { accounting?: boolean; team?: boolean };
}

interface Invitation {
  id: string;
  projectId: string;
  projectName: string;
  invitedBy: string;
  invitedByName: string;
  roleType: "project" | "department";
  role?: string;
  department?: string;
  position?: string;
  permissions: { config?: boolean; accounting: boolean; team: boolean };
  status: string;
  createdAt: Date | Timestamp;
  expiresAt: Date | Timestamp;
}

// ─────────────────────────────────────────────────────────────────────────────

export default function Dashboard() {
  const { user, isLoading: userLoading } = useUser();
  const [projects, setProjects] = useState<Project[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [filteredProjects, setFilteredProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingInvite, setProcessingInvite] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedPhase, setSelectedPhase] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"recent" | "name" | "phase">("recent");
  const [view, setView] = useState<"active" | "archived">("active");
  const [compact, setCompact] = useState(false);
  const [showPhaseDropdown, setShowPhaseDropdown] = useState(false);
  const [reloadTrigger, setReloadTrigger] = useState(0);
  const phaseDropdownRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  // La vista compacta se recuerda en este navegador.
  useEffect(() => { setCompact(localStorage.getItem("fw:dashboard:compact") === "1"); }, []);
  const toggleCompact = () => setCompact((c) => { localStorage.setItem("fw:dashboard:compact", c ? "0" : "1"); return !c; });

  const userId = user?.uid || null;
  const userEmail = user?.email || "";

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (phaseDropdownRef.current && !phaseDropdownRef.current.contains(event.target as Node)) {
        setShowPhaseDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Las redirecciones por rol y autenticación las gestiona UserContext.

  useEffect(() => {
    if (!userId) return;
    const loadData = async () => {
      try {
        const userProjectsRef = collection(db, `userProjects/${userId}/projects`);
        const userProjectsSnapshot = await getDocs(userProjectsRef);

        // Fetch all project docs in parallel instead of sequentially
        const projectSnapshots = await Promise.all(
          userProjectsSnapshot.docs.map((d) => getDoc(doc(db, "projects", d.id)))
        );

        const projectsData: Project[] = (
          await Promise.all(
            userProjectsSnapshot.docs.map(async (userProjectDoc, i) => {
              const projectSnapshot = projectSnapshots[i];
              if (!projectSnapshot.exists()) return null;

              const userProjectData = userProjectDoc.data();
              const projectId = userProjectDoc.id;
              const projectData = projectSnapshot.data();

              // Fetch producers and members in parallel
              const [producerDocs, membersSnapshot] = await Promise.all([
                Promise.all(
                  (projectData.producers || []).map((pid: string) =>
                    getDoc(doc(db, "producers", pid))
                  )
                ),
                getDocs(collection(db, `projects/${projectId}/members`)),
              ]);

              const producerNames = producerDocs
                .filter((d) => d.exists())
                .map((d) => d.data().name as string);

              return {
                id: projectSnapshot.id,
                name: projectData.name,
                phase: projectData.phase,
                description: projectData.description || "",
                producers: projectData.producers || [],
                producerNames: producerNames.length > 0 ? producerNames : undefined,
                role: userProjectData.role,
                department: userProjectData.department,
                position: userProjectData.position,
                permissions: userProjectData.permissions || { config: false, accounting: false, team: false },
                createdAt: projectData.createdAt || null,
                addedAt: userProjectData.addedAt || null,
                memberCount: membersSnapshot.size,
                archived: projectData.archived || userProjectData.archived || false,
                closingAt: projectData.closingAt || null,
                coverUrl: projectData.coverUrl || null,
                coverPath: projectData.coverPath || null,
                modules: projectData.modules || undefined,
              } as Project;
            })
          )
        ).filter((p): p is Project => p !== null);

        projectsData.sort((a, b) => (b.addedAt?.toMillis() || 0) - (a.addedAt?.toMillis() || 0));
        setProjects(projectsData);

        const invitationsRef = collection(db, "invitations");
        const q = query(invitationsRef, where("invitedEmail", "==", userEmail), where("status", "==", "pending"));
        const invitationsSnapshot = await getDocs(q);
        const invitationsData: Invitation[] = invitationsSnapshot.docs.map((invDoc: QueryDocumentSnapshot<DocumentData>) => {
          const data = invDoc.data();
          return {
            id: invDoc.id,
            projectId: data.projectId,
            projectName: data.projectName,
            invitedBy: data.invitedBy,
            invitedByName: data.invitedByName,
            roleType: data.roleType,
            role: data.role,
            department: data.department,
            position: data.position,
            permissions: data.permissions,
            status: data.status,
            createdAt: data.createdAt,
            expiresAt: data.expiresAt,
          };
        });
        setInvitations(invitationsData);

      } catch (error) {
        console.error("Error al cargar datos:", error);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [userId, userEmail, reloadTrigger]);

  useEffect(() => {
    let filtered = projects.filter((p) => (view === "archived" ? !!p.archived : !p.archived));
    if (searchTerm) {
      filtered = filtered.filter(
        (p) =>
          p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          p.producerNames?.some((name) => name.toLowerCase().includes(searchTerm.toLowerCase()))
      );
    }
    if (selectedPhase !== "all") {
      filtered = filtered.filter((p) => p.phase === selectedPhase);
    }
    switch (sortBy) {
      case "name":
        filtered.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "phase":
        filtered.sort((a, b) => a.phase.localeCompare(b.phase));
        break;
      default:
        filtered.sort((a, b) => (b.addedAt?.toMillis() || 0) - (a.addedAt?.toMillis() || 0));
    }
    setFilteredProjects(filtered);
  }, [searchTerm, selectedPhase, sortBy, projects, view]);

  const archivedProjects = projects.filter((p) => p.archived);
  const activeProjectsCount = projects.filter((p) => !p.archived).length;

  const handleAcceptInvitation = async (invitation: Invitation) => {
    if (!userId) return;
    setProcessingInvite(invitation.id);
    try {
      // La aceptación la hace el servidor: copia los permisos de la invitación
      // al proyecto. Las reglas de Firestore no dejan que un usuario se añada
      // a sí mismo a un proyecto.
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/accept-invitation", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ invitationId: invitation.id }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setReloadTrigger((t) => t + 1);
    } catch (error) {
      console.error("Error aceptando invitación:", error);
      appToast.error(error, { fallback: "No se ha podido aceptar la invitación" });
      setProcessingInvite(null);
    }
  };

  const handleRejectInvitation = async (invitationId: string) => {
    if (!(await confirmDialog({ title: "¿Rechazar la invitación?", confirmLabel: "Rechazar", danger: true }))) return;
    setProcessingInvite(invitationId);
    try {
      await updateDoc(doc(db, "invitations", invitationId), { status: "rejected", respondedAt: new Date() });
      setInvitations(invitations.filter((i) => i.id !== invitationId));
      setProcessingInvite(null);
    } catch (error) {
      console.error("Error rechazando invitación:", error);
      appToast.error("No se ha podido rechazar la invitación");
      setProcessingInvite(null);
    }
  };

  // Helper para calcular días hasta el cierre
  const getDaysUntilClose = (closingAt: Timestamp | null | undefined) => {
    if (!closingAt) return null;
    const now = new Date();
    const closeDate = closingAt.toDate();
    const diffTime = closeDate.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays > 0 ? diffDays : 0;
  };


  const toolButton = (on: boolean) =>
    `relative flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${on ? "bg-[#F1F2F4] text-slate-900" : "text-slate-500 hover:bg-[#F4F5F7] hover:text-slate-900"}`;

  const renderRow = (project: Project) => {
    const archived = !!project.archived;
    const hasConfig = project.permissions.config;
    const accountingInPlan = project.modules?.accounting !== false;
    const teamInPlan = project.modules?.team !== false;
    const hasAccounting = project.permissions.accounting && accountingInPlan;
    const hasTeam = project.permissions.team && teamInPlan;
    const daysUntilClose = archived ? null : getDaysUntilClose(project.closingAt);
    const producers = project.producerNames?.join(" · ");

    const access = (kind: "accounting" | "team", label: string, allowed: boolean, inPlan: boolean) => {
      if (!inPlan) return null;
      const base = compact ? "h-8 px-3 text-[13.5px]" : "h-[38px] px-4 text-[14.5px]";
      return allowed ? (
        <Link href={`/project/${project.id}/${kind}`} className={`flex items-center rounded-[9px] font-medium text-slate-900 outline-none transition-[background,color,box-shadow] duration-150 ${base} ${MODULE_HOVER[kind]}`}>
          {label}
        </Link>
      ) : (
        <span className={`flex cursor-default items-center font-medium text-slate-300 ${base}`} title="No tienes acceso">{label}</span>
      );
    };

    return (
      <div key={project.id}
        className={`group flex flex-col gap-3 border-t border-[#ECEEF1] px-4 transition-colors last:border-b hover:bg-[#FAFAFB] sm:-mx-6 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6 ${compact ? "py-2.5" : "py-5"} ${archived ? "text-slate-500" : ""}`}>
        <Link href={`/project/${project.id}`} className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-4">
          <span className={`truncate font-semibold tracking-[-0.03em] ${archived ? "text-slate-500" : "text-slate-900"} ${compact ? "text-[18px]" : "text-[26px] sm:text-[32px]"}`}>{project.name}</span>
          {producers && <span className={`truncate text-slate-400 ${compact ? "text-[13px]" : "text-[14px]"}`}>{producers}</span>}
        </Link>
        <div className="flex flex-shrink-0 items-center gap-1.5">
          <span className={`mr-auto text-[12.5px] sm:mr-0 sm:w-[130px] ${daysUntilClose !== null ? "font-medium text-[#C2611F]" : "text-slate-400"}`}>
            {archived ? "Archivado" : daysUntilClose !== null ? (daysUntilClose === 0 ? "Cierra hoy" : `Cierra en ${daysUntilClose} ${daysUntilClose === 1 ? "día" : "días"}`) : project.phase}
          </span>
          {access("accounting", "Contabilidad", hasAccounting, accountingInPlan)}
          {access("team", "Equipo", hasTeam, teamInPlan)}
          <Menu trigger={(toggle) => (
            <button onClick={toggle} aria-label={`Más opciones de ${project.name}`} className="ml-1 flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-[#F1F2F4] hover:text-slate-900">
              <MoreHorizontal size={16} />
            </button>
          )}>
            {(close) => (
              <>
                <MenuItem onClick={() => { close(); router.push(`/project/${project.id}`); }}>Abrir proyecto</MenuItem>
                {hasConfig && <MenuItem onClick={() => { close(); router.push(`/project/${project.id}/config`); }}>Configuración</MenuItem>}
              </>
            )}
          </Menu>
        </div>
      </div>
    );
  };

  if (loading || userLoading) {
    // Mientras llegan los datos: la misma página con filas en gris claro.
    return (
      <div className={`min-h-screen bg-white ${inter.className}`} aria-busy="true" aria-label="Cargando proyectos">
        <main className="px-6 pb-20 pt-[85px] sm:px-10 lg:px-20">
          <div className="mb-7 flex items-center gap-1.5">
            <h1 className="text-[17px] font-medium tracking-[-0.01em] text-slate-900">Proyectos</h1>
            <span className="mx-3 h-5 w-px bg-[#E3E6EA]" aria-hidden />
            <span className="h-9 w-[178px] animate-pulse rounded-lg bg-[#F3F4F6]" />
            <span className="ml-2 hidden h-9 w-[260px] animate-pulse rounded-[9px] bg-[#F6F7F8] sm:block" />
          </div>
          {[62, 38, 54, 46].map((w, i) => (
            <div key={i} className="flex items-center justify-between gap-6 border-t border-[#ECEEF1] py-6 last:border-b sm:-mx-6 sm:px-6">
              <div className="flex items-baseline gap-4" style={{ width: `${w}%` }}>
                <span className="h-7 flex-1 animate-pulse rounded-md bg-[#F1F2F4] sm:h-8" style={{ animationDelay: `${i * 120}ms` }} />
                <span className="hidden h-3.5 w-28 animate-pulse rounded bg-[#F5F6F7] sm:block" style={{ animationDelay: `${i * 120}ms` }} />
              </div>
              <div className="hidden items-center gap-5 sm:flex">
                <span className="h-3 w-20 animate-pulse rounded bg-[#F5F6F7]" />
                <span className="h-4 w-24 animate-pulse rounded bg-[#F1F2F4]" />
                <span className="h-4 w-14 animate-pulse rounded bg-[#F1F2F4]" />
              </div>
            </div>
          ))}
        </main>
      </div>
    );
  }

  const hasFilters = !!searchTerm || selectedPhase !== "all";
  const listCount = view === "archived" ? archivedProjects.length : activeProjectsCount;

  return (
    <div className={`min-h-screen bg-white ${inter.className}`}>
      <main className="px-6 pb-20 pt-[85px] sm:px-10 lg:px-20">

        {/* Título y menú en la misma línea */}
        {(projects.length > 0) && (
          <div className="relative z-30 mb-7 flex flex-wrap items-center gap-1.5">
            <h1 className="text-[17px] font-medium tracking-[-0.01em] text-slate-900">Proyectos</h1>
            <span className="mx-3 h-5 w-px bg-[#E3E6EA]" aria-hidden />
            <button onClick={() => setView("active")}
              className={`flex h-9 items-center gap-2 rounded-lg px-3 text-[14px] font-medium transition-colors ${view === "active" ? "bg-[#F1F2F4] text-slate-900" : "text-slate-500 hover:bg-[#F4F5F7] hover:text-slate-900"}`}>
              <LayoutGrid size={16} strokeWidth={1.8} /> Todos los proyectos
            </button>
            <button onClick={toggleCompact} className={toolButton(compact)} title={compact ? "Vista normal" : "Vista compacta"} aria-pressed={compact} aria-label="Vista compacta">
              <Rows2 size={17} strokeWidth={1.8} />
            </button>
            {archivedProjects.length > 0 && (
              <button onClick={() => setView(view === "archived" ? "active" : "archived")} className={toolButton(view === "archived")}
                title={`Archivados (${archivedProjects.length})`} aria-pressed={view === "archived"} aria-label="Archivados">
                <Archive size={17} strokeWidth={1.8} />
              </button>
            )}
            <div className="relative" ref={phaseDropdownRef}>
              <button onClick={() => setShowPhaseDropdown(!showPhaseDropdown)} className={toolButton(showPhaseDropdown || selectedPhase !== "all" || sortBy !== "recent")} title="Filtrar y ordenar" aria-label="Filtrar y ordenar">
                <Filter size={16} strokeWidth={1.8} />
                {(selectedPhase !== "all" || sortBy !== "recent") && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-slate-900" />}
              </button>
              {showPhaseDropdown && (
                <div className="absolute left-0 top-full z-40 mt-1.5 w-[200px] rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                  <p className="px-2.5 pb-1 pt-1.5 text-[11.5px] font-medium text-slate-400">Fase</p>
                  {PHASE_OPTIONS.map((option) => (
                    <button key={option.value} onClick={() => { setSelectedPhase(option.value); setShowPhaseDropdown(false); }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-[#F7F7F8] ${selectedPhase === option.value ? "font-medium text-slate-900" : "text-slate-600"}`}>
                      {option.label}
                      {selectedPhase === option.value && <Check size={14} />}
                    </button>
                  ))}
                  <div className="my-1 h-px bg-slate-100" />
                  <p className="px-2.5 pb-1 pt-1 text-[11.5px] font-medium text-slate-400">Ordenar</p>
                  {SORT_OPTIONS.map((option) => (
                    <button key={option.value} onClick={() => { setSortBy(option.value as "recent" | "name" | "phase"); setShowPhaseDropdown(false); }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-[#F7F7F8] ${sortBy === option.value ? "font-medium text-slate-900" : "text-slate-600"}`}>
                      {option.label}
                      {sortBy === option.value && <Check size={14} />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="relative ml-2 w-full sm:w-[260px]">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input type="text" placeholder="Buscar" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} aria-label="Buscar proyectos"
                className="h-9 w-full rounded-[9px] border border-[#DFE2E7] bg-white pl-9 pr-8 text-[14px] text-slate-900 placeholder:text-slate-400 transition focus:border-slate-900 focus:outline-none focus:ring-4 focus:ring-slate-900/10" />
              {searchTerm && (
                <button onClick={() => setSearchTerm("")} aria-label="Borrar búsqueda" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"><XIcon size={13} /></button>
              )}
            </div>
          </div>
        )}

        {/* Invitaciones: filas del mismo índice */}
        {invitations.length > 0 && (
          <section className="mb-10">
            {projects.length === 0 && <h1 className="mb-7 text-[17px] font-medium tracking-[-0.01em] text-slate-900">Proyectos</h1>}
            <p className="mb-3 text-[13px] text-slate-500">
              {invitations.length === 1 ? "Te han invitado a un proyecto" : `Te han invitado a ${invitations.length} proyectos`}
            </p>
            <div>
              {invitations.map((invitation) => {
                const busy = processingInvite === invitation.id;
                const as = invitation.roleType === "project" ? invitation.role : [invitation.position, invitation.department].filter(Boolean).join(" · ");
                return (
                  <div key={invitation.id} className="flex flex-col gap-3 border-t border-[#ECEEF1] bg-[#FCFCFD] px-4 py-5 last:border-b sm:-mx-6 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6">
                    <div className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-4">
                      <span className="truncate text-[26px] font-semibold tracking-[-0.03em] text-slate-900 sm:text-[32px]">{invitation.projectName}</span>
                      <span className="truncate text-[14px] text-slate-400">
                        {invitation.invitedByName ? `${invitation.invitedByName} te invita` : "Invitación"}{as ? ` como ${as}` : ""}
                      </span>
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-1.5">
                      <button onClick={() => handleAcceptInvitation(invitation)} disabled={busy}
                        className="flex h-[38px] items-center rounded-[9px] bg-slate-900 px-4 text-[14.5px] font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50">
                        {busy ? "Aceptando…" : "Aceptar"}
                      </button>
                      <button onClick={() => handleRejectInvitation(invitation.id)} disabled={busy}
                        className="flex h-[38px] items-center rounded-[9px] px-4 text-[14.5px] font-medium text-slate-500 transition-colors hover:bg-[#F1F2F4] hover:text-slate-900 disabled:opacity-50">
                        Rechazar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {projects.length === 0 && invitations.length === 0 ? (
          <WelcomeScreen />
        ) : projects.length > 0 && (
          listCount === 0 ? (
            <p className="py-20 text-center text-sm text-slate-500">
              {view === "archived" ? "No hay proyectos archivados." : "No tienes proyectos en curso."}
              {view === "active" && archivedProjects.length > 0 && (
                <button onClick={() => setView("archived")} className="ml-1.5 font-medium text-slate-900 underline-offset-2 hover:underline">Ver archivados</button>
              )}
            </p>
          ) : filteredProjects.length === 0 ? (
            <div className="py-20 text-center">
              <p className="text-sm text-slate-500">Ningún proyecto coincide con la búsqueda.</p>
              {hasFilters && (
                <button onClick={() => { setSearchTerm(""); setSelectedPhase("all"); }} className="mt-2 text-sm font-medium text-slate-900 underline-offset-2 hover:underline">Limpiar filtros</button>
              )}
            </div>
          ) : (
            <>
              {view === "archived" && <p className="mb-3 text-[13px] text-slate-500">Archivados</p>}
              <div>{filteredProjects.map(renderRow)}</div>
            </>
          )
        )}
      </main>
    </div>
  );
}
