"use client";
import { confirmDialog } from "@/lib/toast";
import { toast as appToast } from "@/lib/toast";

// ─── Framework ────────────────────────────────────────────────────────────────
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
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
  Clock,
  Filter,
  LayoutGrid,
  Receipt,
  List,
  Search,
  Settings,
  Users,
  X as XIcon,
} from "lucide-react";

// ─── Internal ────────────────────────────────────────────────────────────────
import { useUser } from "@/contexts/UserContext";
import ProjectCover from "@/components/ProjectCover";
import { loadMyPending } from "@/lib/myPending";
import { coverGradient } from "@/lib/projectCover";

// ─── Constants ───────────────────────────────────────────────────────────────

const phaseColors: Record<string, { bg: string; border: string; text: string; dot: string }> = {
  Desarrollo: { bg: "bg-sky-50", border: "border-sky-200", text: "text-sky-700", dot: "bg-sky-500" },
  Preproducción: { bg: "bg-amber-50", border: "border-amber-200", text: "text-amber-700", dot: "bg-amber-500" },
  Rodaje: { bg: "bg-indigo-50", border: "border-indigo-200", text: "text-indigo-700", dot: "bg-indigo-500" },
  Postproducción: { bg: "bg-purple-50", border: "border-purple-200", text: "text-purple-700", dot: "bg-purple-500" },
  Finalizado: { bg: "bg-emerald-50", border: "border-emerald-200", text: "text-emerald-700", dot: "bg-emerald-500" },
};

const PHASE_OPTIONS = [
  { value: "all", label: "Todas las fases" },
  { value: "Desarrollo", label: "Desarrollo" },
  { value: "Preproducción", label: "Preproducción" },
  { value: "Rodaje", label: "Rodaje" },
  { value: "Postproducción", label: "Postproducción" },
  { value: "Finalizado", label: "Finalizado" },
];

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
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [showPhaseDropdown, setShowPhaseDropdown] = useState(false);
  const [reloadTrigger, setReloadTrigger] = useState(0);
  const phaseDropdownRef = useRef<HTMLDivElement>(null);

  // Tarjetas o listado: se recuerda en este navegador.
  useEffect(() => { if (localStorage.getItem("fw:dashboard:layout") === "list") setLayout("list"); }, []);
  const toggleLayout = () => setLayout((l) => { const next = l === "grid" ? "list" : "grid"; localStorage.setItem("fw:dashboard:layout", next); return next; });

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
        setFilteredProjects(projectsData.filter((p) => !p.archived));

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
    let filtered = [...projects].filter((p) => (view === "archived" ? p.archived : !p.archived));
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

  const updateProjectCover = (projectId: string, cover: { url: string | null; path: string | null }) => {
    setProjects((prev) => prev.map((p) => (p.id === projectId ? { ...p, coverUrl: cover.url, coverPath: cover.path } : p)));
  };

  // ── Estilos comunes (mismos que las pantallas de acceso) ──────────────────
  const toolButton = (on: boolean) =>
    `relative flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${on ? "text-slate-900" : "text-slate-400 hover:text-slate-900"}`;
  const softButton = "flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-[#F1F1F3] px-3 text-[13px] font-medium text-slate-900 transition-colors hover:bg-[#E8E8EB] disabled:opacity-60";
  const glassPill = "inline-flex h-6 items-center gap-1 rounded-md border border-white/25 bg-black/25 px-2 text-[11px] font-medium text-white backdrop-blur-md";

  // Cosas pendientes de ti por proyecto (aprobaciones y documentos tuyos rechazados)
  const [pendingBy, setPendingBy] = useState<Record<string, number>>({});
  const activeKey = projects.filter((p) => !p.archived).map((p) => p.id).join(",");
  useEffect(() => {
    if (!userId || !activeKey) return;
    let alive = true;
    loadMyPending(userId, projects.filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.name })))
      .then((d) => {
        if (!alive) return;
        const m: Record<string, number> = {};
        for (const a of d.approvals) m[a.projectId] = (m[a.projectId] || 0) + 1;
        for (const x of d.myDocs) if (x.state === "rejected") m[x.projectId] = (m[x.projectId] || 0) + 1;
        setPendingBy(m);
      })
      .catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, activeKey]);

  const renderProjectCard = (project: Project, archived = false) => {
    const hasConfig = project.permissions.config;
    const hasAccounting = project.permissions.accounting && project.modules?.accounting !== false;
    const hasTeam = project.permissions.team && project.modules?.team !== false;
    const daysUntilClose = archived ? null : getDaysUntilClose(project.closingAt);

    return (
      <div
        key={project.id}
        className={`group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-all hover:border-slate-300 hover:shadow-[0_12px_32px_-16px_rgba(15,23,42,0.25)] ${archived ? "opacity-75 hover:opacity-100" : ""}`}
      >
        {/* Portada */}
        <ProjectCover
          projectId={project.id}
          href={`/project/${project.id}`}
          compact
          coverUrl={project.coverUrl}
          coverPath={project.coverPath}
          editable={hasConfig}
          onChange={(cover) => updateProjectCover(project.id, cover)}
          onError={(msg) => appToast.error(msg)}
          className={`aspect-[16/7] ${archived ? "grayscale" : ""}`}
        >
          <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
          <div className="absolute left-3 top-3 flex gap-1.5">
            <span className={glassPill}>{archived ? "Archivado" : project.phase}</span>
            {daysUntilClose !== null && (
              <span className={`${glassPill} !border-red-300/40 !bg-red-500/80`}>
                <Clock size={11} /> Cierra en {daysUntilClose} d
              </span>
            )}
          </div>
          {!archived && (pendingBy[project.id] || 0) > 0 && (
            <Link href={`/project/${project.id}/accounting/approvals`} title={`${pendingBy[project.id]} ${pendingBy[project.id] === 1 ? "cosa pendiente" : "cosas pendientes"} de ti`}
              aria-label={`${pendingBy[project.id]} pendientes de ti`}
              className="absolute right-3 top-3 flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-500 px-1.5 text-xs font-semibold tabular-nums text-white shadow-sm ring-2 ring-white/70 transition-transform hover:scale-105">
              {pendingBy[project.id]}
            </Link>
          )}
        </ProjectCover>

        {/* Datos */}
        <div className="flex flex-1 flex-col p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Link href={`/project/${project.id}`} className="block truncate text-[15px] font-semibold text-slate-900 hover:underline">
                {project.name}
              </Link>
              {project.producerNames && project.producerNames.length > 0 && (
                <p className="mt-0.5 truncate text-xs text-slate-500">{project.producerNames.join(", ")}</p>
              )}
            </div>
            {hasConfig && (
              <Link href={`/project/${project.id}/config`} className="-mr-1.5 -mt-1 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:text-slate-900" title="Configuración">
                <Settings size={15} />
              </Link>
            )}
          </div>

          {(project.role || project.position) && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {[project.role, project.position].filter(Boolean).map((label) => (
                <span key={label} className="rounded-md bg-[#F4F4F5] px-2 py-0.5 text-[11px] text-slate-600">{label}</span>
              ))}
            </div>
          )}

          {(hasAccounting || hasTeam) && (
            <div className="mt-auto flex gap-2 pt-4">
              {hasAccounting && (
                <Link href={`/project/${project.id}/accounting`} className={`${softButton} flex-1`}>
                  <Receipt size={14} style={{ color: "#2F52E0" }} /> Contabilidad
                </Link>
              )}
              {hasTeam && (
                <Link href={`/project/${project.id}/team`} className={`${softButton} flex-1`}>
                  <Users size={14} style={{ color: "#6BA319" }} /> Equipo
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  // Listado: la misma información que la tarjeta, en una fila.
  const renderProjectRow = (project: Project, archived = false) => {
    const hasConfig = project.permissions.config;
    const hasAccounting = project.permissions.accounting && project.modules?.accounting !== false;
    const hasTeam = project.permissions.team && project.modules?.team !== false;
    const daysUntilClose = archived ? null : getDaysUntilClose(project.closingAt);
    const pending = archived ? 0 : pendingBy[project.id] || 0;

    return (
      <div key={project.id} className={`group flex flex-wrap items-center gap-4 px-4 py-3 transition-colors hover:bg-[#FAFAFB] sm:flex-nowrap ${archived ? "opacity-75 hover:opacity-100" : ""}`}>
        <Link href={`/project/${project.id}`} aria-hidden tabIndex={-1}
          className={`relative h-12 w-[84px] flex-shrink-0 overflow-hidden rounded-lg bg-cover bg-center ${archived ? "grayscale" : ""}`}
          style={{ backgroundImage: project.coverUrl ? `url(${JSON.stringify(project.coverUrl)})` : coverGradient(project.id) }}>
          {pending > 0 && (
            <span className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold tabular-nums text-white ring-2 ring-white/70">{pending}</span>
          )}
        </Link>
        <div className="min-w-0 flex-1">
          <Link href={`/project/${project.id}`} className="block truncate text-[15px] font-semibold text-slate-900 hover:underline">{project.name}</Link>
          {project.producerNames && project.producerNames.length > 0 && (
            <p className="truncate text-xs text-slate-500">{project.producerNames.join(", ")}</p>
          )}
        </div>
        <div className="hidden w-[150px] flex-shrink-0 items-center justify-end gap-1.5 overflow-hidden md:flex">
          {[project.role, project.position].filter(Boolean).map((label) => (
            <span key={label} className="rounded-md bg-[#F4F4F5] px-2 py-0.5 text-[11px] text-slate-600">{label}</span>
          ))}
        </div>
        <div className="flex w-[250px] flex-shrink-0 items-center gap-1.5 whitespace-nowrap">
          <span className="rounded-md bg-[#F4F4F5] px-2 py-0.5 text-[11px] font-medium text-slate-700">{archived ? "Archivado" : project.phase}</span>
          {daysUntilClose !== null && (
            <span className="inline-flex items-center gap-1 rounded-md bg-red-500/90 px-2 py-0.5 text-[11px] font-medium text-white"><Clock size={11} /> Cierra en {daysUntilClose} d</span>
          )}
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          {/* Huecos fijos para que los botones queden en columna entre filas */}
          <span className="w-[136px]">
            {hasAccounting && (
              <Link href={`/project/${project.id}/accounting`} className={softButton}><Receipt size={14} style={{ color: "#2F52E0" }} /> Contabilidad</Link>
            )}
          </span>
          <span className="w-[100px]">
            {hasTeam && (
              <Link href={`/project/${project.id}/team`} className={softButton}><Users size={14} style={{ color: "#6BA319" }} /> Equipo</Link>
            )}
          </span>
          <span className="flex h-8 w-8 items-center justify-center">
            {hasConfig && (
              <Link href={`/project/${project.id}/config`} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:text-slate-900" title="Configuración">
                <Settings size={15} />
              </Link>
            )}
          </span>
        </div>
      </div>
    );
  };

  if (loading || userLoading) {
    // Mientras llegan los datos: la misma página con tarjetas en gris claro.
    return (
      <div className={`min-h-screen bg-white ${inter.className}`} aria-busy="true" aria-label="Cargando proyectos">
        <main className="px-6 pb-20 pt-[85px] sm:px-10">
          <div className="mb-7 flex items-center gap-1.5">
            <h1 className="text-[17px] font-medium tracking-[-0.01em] text-slate-900">Proyectos</h1>
            <span className="mx-3 h-5 w-px bg-[#E3E6EA]" aria-hidden />
            <span className="mx-3 h-4 w-[150px] animate-pulse rounded bg-[#F3F4F6]" />
            <span className="ml-2 hidden h-9 w-[260px] animate-pulse rounded-[9px] bg-[#F6F7F8] sm:block" />
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 min-[1280px]:grid-cols-4 min-[1680px]:grid-cols-5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="overflow-hidden rounded-2xl border border-slate-200">
                <div className="aspect-[16/7] animate-pulse bg-[#F1F2F4]" style={{ animationDelay: `${i * 120}ms` }} />
                <div className="space-y-2 p-4">
                  <div className="h-4 w-2/3 animate-pulse rounded bg-[#F1F2F4]" />
                  <div className="h-3 w-1/3 animate-pulse rounded bg-[#F5F6F7]" />
                  <div className="flex gap-2 pt-3"><div className="h-9 flex-1 animate-pulse rounded-lg bg-[#F5F6F7]" /><div className="h-9 flex-1 animate-pulse rounded-lg bg-[#F5F6F7]" /></div>
                </div>
              </div>
            ))}
          </div>
        </main>
      </div>
    );
  }

  const hasFilters = !!searchTerm || selectedPhase !== "all";
  const listCount = view === "archived" ? archivedProjects.length : activeProjectsCount;

  return (
    <div className={`min-h-screen bg-white ${inter.className}`}>
      <main className="px-6 pb-20 pt-[85px] sm:px-10">

        {/* Título y menú en la misma línea */}
        {projects.length > 0 && (
          <div className="relative z-30 mb-7 flex flex-wrap items-center gap-1.5">
            <h1 className="text-[17px] font-medium tracking-[-0.01em] text-slate-900">Proyectos</h1>
            <span className="mx-3 h-5 w-px bg-[#E3E6EA]" aria-hidden />
            <button onClick={() => setView("active")}
              className={`flex h-9 items-center gap-2 rounded-lg px-3 text-[14px] font-medium transition-colors ${view === "active" ? "text-slate-900" : "text-slate-400 hover:text-slate-900"}`}>
              <LayoutGrid size={16} strokeWidth={1.8} /> Todos los proyectos
            </button>
            <button onClick={toggleLayout} className={toolButton(false)} title={layout === "grid" ? "Ver como listado" : "Ver como tarjetas"} aria-label={layout === "grid" ? "Ver como listado" : "Ver como tarjetas"}>
              {layout === "grid" ? <List size={17} strokeWidth={1.8} /> : <LayoutGrid size={16} strokeWidth={1.8} />}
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

        {/* Invitaciones */}
        {invitations.length > 0 && (
          <section className="mb-10">
            {projects.length === 0 && <h1 className="mb-7 text-[17px] font-medium tracking-[-0.01em] text-slate-900">Proyectos</h1>}
            <h2 className="mb-3 text-[13px] font-medium text-slate-500">
              {invitations.length === 1 ? "Invitación pendiente" : `${invitations.length} invitaciones pendientes`}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {invitations.map((invitation) => (
                <div key={invitation.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
                  <span className="h-12 w-12 flex-shrink-0 rounded-lg" style={{ background: coverGradient(invitation.projectId) }} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{invitation.projectName}</p>
                    <p className="truncate text-xs text-slate-500">
                      {invitation.roleType === "project" ? invitation.role : invitation.position}
                      {invitation.invitedByName ? ` · ${invitation.invitedByName}` : ""}
                    </p>
                  </div>
                  <button
                    onClick={() => handleAcceptInvitation(invitation)}
                    disabled={processingInvite === invitation.id}
                    className={softButton}
                  >
                    <Check size={14} /> {processingInvite === invitation.id ? "…" : "Aceptar"}
                  </button>
                  <button
                    onClick={() => handleRejectInvitation(invitation.id)}
                    disabled={processingInvite === invitation.id}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:text-slate-900 disabled:opacity-60"
                    aria-label="Rechazar invitación"
                  >
                    <XIcon size={15} />
                  </button>
                </div>
              ))}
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
              {layout === "list" ? (
                <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  {filteredProjects.map((project) => renderProjectRow(project, view === "archived"))}
                </div>
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 min-[1280px]:grid-cols-4 min-[1680px]:grid-cols-5">
                  {filteredProjects.map((project) => renderProjectCard(project, view === "archived"))}
                </div>
              )}
            </>
          )
        )}
      </main>
    </div>
  );
}
