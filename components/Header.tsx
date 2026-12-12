"use client";

// ─── Framework ────────────────────────────────────────────────────────────────
import { useState, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { inter } from "@/lib/fonts";

// ─── Firebase ────────────────────────────────────────────────────────────────
import { auth, db } from "@/lib/firebase";
import { signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";

// ─── Icons ───────────────────────────────────────────────────────────────────
import { FileSignature,
  Check,
  Grip,
  Banknote,
  Briefcase,
  Building2,
  Calendar,
  Clock,
  FileSpreadsheet,
  Folder,
  Info,
  LayoutDashboard,
  LogOut,
  Package,
  Receipt,
  Settings,
  Shield,
  User,
  UserCog,
  Users,
  Wallet,
} from "lucide-react";

// ─── Internal ────────────────────────────────────────────────────────────────
import { useUser } from "@/contexts/UserContext";

// ─── Constants ───────────────────────────────────────────────────────────────

const ACCOUNTS_NAV = [
  { id: "accounts",        label: "Cuentas",        path: ""                  },
  { id: "journal",         label: "Libro Diario",   path: "journal"            },
  { id: "ledger",          label: "Libro Mayor",    path: "ledger"             },
  { id: "trial-balance",   label: "Sumas y Saldos", path: "trial-balance"     },
  { id: "chart",           label: "Plan Cuentas",   path: "chart-of-accounts" },
];

// ─────────────────────────────────────────────────────────────────────────────

export default function Header() {
  const [profileOpen, setProfileOpen] = useState(false);
  const [envSwitcherOpen, setEnvSwitcherOpen] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState<string>("");
  // Módulos del plan de la cuenta (false = no incluido; lo fija el admin)
  const [projectModules, setProjectModules] = useState<{ accounting?: boolean; team?: boolean; sign?: boolean }>({});
  const [permissions, setPermissions] = useState({
    config: false,
    accounting: false,
    team: false,
  });
  const [accountingAccess, setAccountingAccess] = useState({
    panel: false,
    suppliers: false,
    budget: false,
    users: false,
    reports: false,
    box: false,
  });
  const router   = useRouter();
  const pathname = usePathname();

  // Cerrar los menús al hacer clic en cualquier parte fuera de ellos (o con
  // Escape). No se usa una capa "fixed inset-0": dentro del header, el
  // backdrop-blur la limitaría al propio header.
  const profileRef = useRef<HTMLDivElement>(null);
  const envRef     = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!profileOpen && !envSwitcherOpen) return;
    const onPointer = (e: MouseEvent) => {
      const target = e.target as Node;
      if (profileOpen && !profileRef.current?.contains(target)) setProfileOpen(false);
      if (envSwitcherOpen && !envRef.current?.contains(target)) setEnvSwitcherOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setProfileOpen(false); setEnvSwitcherOpen(false); }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [profileOpen, envSwitcherOpen]);

  // Sombra suave solo cuando el contenido pasa por debajo
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Al cambiar de página, menús cerrados
  useEffect(() => { setProfileOpen(false); setEnvSwitcherOpen(false); }, [pathname]);

  const { user, isLoading } = useUser();
  const userName    = user?.name || "Usuario";
  const userInitial = userName.charAt(0).toUpperCase();
  const isAdmin     = user?.role === "admin";

  const openBudgeting = () => router.push("/slate");

  // ── Detect accounts section ──────────────────────────────────────────────
  const accountsMatch = pathname.match(
    /^\/companydashboard\/([^/]+)\/accounts\/([^/]+)(\/.*)?$/
  );
  const isAccountsSection  = !!accountsMatch;
  const accountsProducerId = accountsMatch?.[1] ?? null;
  const accountsProjectId  = accountsMatch?.[2] ?? null;
  const accountsSubPath    = accountsMatch?.[3] ?? "";

  const activeAccountsTab = (() => {
    if (!isAccountsSection) return null;
    const sub = accountsSubPath.replace(/^\//, "").split("/")[0];
    if (sub === "journal")           return "journal";
    if (sub === "ledger")            return "ledger";
    if (sub === "trial-balance")     return "trial-balance";
    if (sub === "chart-of-accounts") return "chart";
    return "accounts";
  })();

  // ── Path detection ────────────────────────────────────────────────────────
  useEffect(() => {
    const pathParts    = pathname.split("/");
    const projectIndex = pathParts.indexOf("project");
    if (projectIndex !== -1 && pathParts[projectIndex + 1]) {
      setProjectId(pathParts[projectIndex + 1]);
    } else {
      setProjectId(null);
      setProjectName("");
    }
  }, [pathname]);

  useEffect(() => {
    const loadProjectName = async () => {
      if (!projectId) { setProjectName(""); return; }
      try {
        const projectDoc = await getDoc(doc(db, "projects", projectId));
        if (projectDoc.exists()) {
          setProjectName(projectDoc.data().name || "Proyecto");
          setProjectModules(projectDoc.data().modules || {});
        }
      } catch (error) {
        console.error("Error cargando nombre del proyecto:", error);
      }
    };
    loadProjectName();
  }, [projectId]);

  const [accountsProjectName, setAccountsProjectName] = useState<string>("");
  useEffect(() => {
    const load = async () => {
      if (!accountsProjectId) { setAccountsProjectName(""); return; }
      try {
        const d = await getDoc(doc(db, "projects", accountsProjectId));
        if (d.exists()) setAccountsProjectName(d.data().name || "Proyecto");
      } catch { /* silent */ }
    };
    load();
  }, [accountsProjectId]);

  useEffect(() => {
    const loadPermissions = async () => {
      if (!user?.uid || !projectId) {
        setPermissions({ config: false, accounting: false, team: false });
        setAccountingAccess({ panel: false, suppliers: false, budget: false, users: false, reports: false, box: false });
        return;
      }
      try {
        const userProjectRef  = doc(db, `userProjects/${user.uid}/projects`, projectId);
        const userProjectSnap = await getDoc(userProjectRef);
        if (userProjectSnap.exists()) {
          const d = userProjectSnap.data();
          setPermissions({
            config:     d.permissions?.config     || false,
            accounting: d.permissions?.accounting || false,
            team:       d.permissions?.team       || false,
          });
        }

        const memberRef  = doc(db, `projects/${projectId}/members`, user.uid);
        const memberSnap = await getDoc(memberRef);
        if (memberSnap.exists()) {
          const memberData              = memberSnap.data();
          const hasAccountingPermission = memberData.permissions?.accounting || false;
          if (!hasAccountingPermission) {
            setAccountingAccess({ panel: false, suppliers: false, budget: false, users: false, reports: false, box: false });
            return;
          }
          const accessLevel  = memberData.accountingAccessLevel || "user";
          const boxAccess    = memberData.boxAccess || false;
          const accessLevels = {
            visitor:             { panel: true,  suppliers: false, budget: false, users: false, reports: false },
            user:                { panel: true,  suppliers: true,  budget: false, users: false, reports: false },
            accounting:          { panel: true,  suppliers: true,  budget: false, users: false, reports: true  },
            accounting_extended: { panel: true,  suppliers: true,  budget: true,  users: true,  reports: true  },
          };
          const levelAccess = accessLevels[accessLevel as keyof typeof accessLevels] || accessLevels.user;
          setAccountingAccess({ ...levelAccess, box: boxAccess });
        } else {
          setAccountingAccess({ panel: false, suppliers: false, budget: false, users: false, reports: false, box: false });
        }
      } catch (error) {
        console.error("Error cargando permisos:", error);
        setPermissions({ config: false, accounting: false, team: false });
        setAccountingAccess({ panel: false, suppliers: false, budget: false, users: false, reports: false, box: false });
      }
    };
    loadPermissions();
  }, [user?.uid, projectId]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      router.push("/");
    } catch (error) {
      console.error("Error al cerrar sesión:", error);
    }
  };

  const isAdminSection      = pathname.includes("/admin");
  const isAccountingSection = pathname.includes("/accounting");
  const isTeamSection       = pathname.includes("/team");
  const isConfigSection     = pathname.includes("/config") && !pathname.includes("/accounting/config") && !pathname.includes("/team/");
  // Filma Sign: servicio aparte dentro de Equipo, con su botón (no en el menú central).
  const isSignSection       = /^\/project\/[^/]+\/team\/sign/.test(pathname);
  const isInProjectSection  = isAccountingSection || isTeamSection || isConfigSection;

  const currentSection = isAdminSection ? "admin"
    : isAccountingSection ? "accounting"
    : isTeamSection ? "team"
    : isConfigSection ? "config"
    : null;

  const accountingPage = isAccountingSection
    ? pathname.includes("/suppliers")  ? "suppliers"
    : pathname.includes("/budget")     ? "budget"
    : pathname.includes("/users") && !pathname.includes("/config/users") ? "users"
    : pathname.includes("/reports")    ? "reports"
    : pathname.includes("/accounting/config") ? "config"
    : "panel"
    : null;

  // ── Team page detection ───────────────────────────────────────────────────
  const teamPage = isTeamSection
    ? pathname.includes("/crew")      ? "crew"
    : pathname.includes("/calendar")  ? "calendar"
    : pathname.includes("/approvals") ? "approvals"
    : pathname.includes("/payroll")   ? "payroll"
    : pathname.includes("/timesheet") ? "timesheet"
    : isSignSection ? "sign"
    : pathname.includes("/team/document-center") ? "docs"
    : pathname.includes("/config")    ? "config"
    : "panel"
    : null;

  const configTab = isConfigSection
    ? pathname.includes("/users")       ? "users"
    : pathname.includes("/departments") ? "departments"
    : "general"
    : null;

  // ── Piezas de UI ──────────────────────────────────────────────────────────
  const NavLink = ({ href, isActive, children }: { href: string; isActive: boolean; children: React.ReactNode }) => (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      className={`flex h-8 items-center whitespace-nowrap rounded-full px-3.5 text-[12.5px] transition-colors ${
        isActive ? "bg-slate-900 font-medium text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      }`}
    >
      {children}
    </Link>
  );

  // Color propio de cada módulo (punto junto al nombre de la sección)
  const SECTIONS: Record<string, { label: string; color: string; gradient: string }> = {
    accounting: { label: "Contabilidad",  color: "#2F52E0", gradient: "linear-gradient(135deg, #4C6EF5, #1E2A78)" },
    team:       { label: "Equipo",        color: "#6BA319", gradient: "linear-gradient(135deg, #86C232, #3D6B10)" },
    config:     { label: "Configuración", color: "#64748B", gradient: "linear-gradient(135deg, #94A3B8, #334155)" },
  };

  const Separator = () => <span className="select-none text-slate-300">/</span>;

  const Divider = () => <span aria-hidden="true" className="h-[18px] w-px bg-slate-200" />;

  // Módulos del proyecto a los que tiene acceso (para cambiar desde el nombre del módulo)
  const envs = projectId ? ([
    permissions.accounting && projectModules.accounting !== false && { key: "accounting", icon: Receipt,  href: `/project/${projectId}/accounting` },
    permissions.team && projectModules.team !== false && { key: "team", icon: Users, href: `/project/${projectId}/team` },
    permissions.config && { key: "config", icon: Settings, href: `/project/${projectId}/config` },
  ].filter(Boolean) as { key: string; icon: typeof Receipt; href: string }[]) : [];

  const ProjectContext = () => {
    if (isAccountsSection && accountsProjectName) {
      return (
        <div className="flex min-w-0 items-center gap-3 text-[13px]">
          <Divider />
          <span className="truncate font-semibold text-slate-900">{accountsProjectName}</span>
          <span className="flex items-center gap-1.5 text-slate-500"><span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: SECTIONS.accounting.color }} />Contabilidad</span>
        </div>
      );
    }
    if (!isInProjectSection || !projectId || !projectName) return null;
    const section = currentSection ? SECTIONS[currentSection] : null;
    const canSwitch = envs.some((e) => e.key !== currentSection);
    return (
      <div className="flex min-w-0 items-center gap-3 text-[13px]">
        <Divider />
        <Link href={`/project/${projectId}`} className="max-w-[220px] truncate font-semibold text-slate-900 hover:opacity-75">{projectName}</Link>
        {section && (
          <div className="relative" ref={envRef}>
            <button
              onClick={() => canSwitch && setEnvSwitcherOpen(!envSwitcherOpen)}
              className={`flex h-8 items-center gap-2 rounded-full border px-3 text-[12.5px] transition-colors ${
                envSwitcherOpen ? "border-slate-300 bg-white text-slate-900" : "border-slate-200 bg-white text-slate-700"
              } ${canSwitch ? "hover:border-slate-300 hover:text-slate-900" : "cursor-default"}`}
              aria-haspopup={canSwitch ? "menu" : undefined}
              aria-expanded={canSwitch ? envSwitcherOpen : undefined}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: section.color }} />
              {section.label}
              {canSwitch && <Grip size={12} className="text-slate-400" />}
            </button>
            {envSwitcherOpen && (
              <div role="menu" className="animate-fadeIn absolute left-0 top-full z-50 mt-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-[0_18px_40px_-12px_rgba(15,23,42,0.25)]">
                <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${envs.length}, 104px)` }}>
                  {envs.map((env) => {
                    const Icon = env.icon;
                    const sec = SECTIONS[env.key];
                    const active = env.key === currentSection;
                    return (
                      <Link key={env.key} href={env.href} role="menuitem" aria-current={active ? "page" : undefined}
                        onClick={() => setEnvSwitcherOpen(false)}
                        className="relative flex h-[84px] flex-col justify-between rounded-xl p-2.5 text-white transition-[transform,filter] hover:-translate-y-px hover:brightness-110"
                        style={{ background: sec.gradient, boxShadow: active ? `0 0 0 2px #fff, 0 0 0 3.5px ${sec.color}` : undefined }}>
                        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/15"><Icon size={15} /></span>
                        {active && (
                          <span className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-white" style={{ color: sec.color }}>
                            <Check size={10} strokeWidth={3.5} />
                          </span>
                        )}
                        <span className="text-[12.5px] font-semibold">{sec.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const iconButton = "flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-[#F1F1F3] hover:text-slate-900";
  const menuItem = "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-slate-600 transition-colors hover:bg-[#F7F7F8] hover:text-slate-900";

  return (
    <header className={`fixed left-0 top-0 z-50 w-full bg-white/90 backdrop-blur-md transition-shadow print:hidden ${scrolled ? "shadow-[0_1px_0_rgba(15,23,42,0.06),0_6px_20px_-12px_rgba(15,23,42,0.18)]" : ""} ${inter.className}`}>
      <div className="relative flex h-[60px] items-center justify-between px-6">

        {/* Izquierda: logo + ruta */}
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/dashboard" className="flex-shrink-0 select-none">
            <Image src="/logodark.svg" alt="Filma Workspace" width={92} height={22} priority className="h-auto w-[86px]" />
          </Link>
          <ProjectContext />
        </div>

        {/* Centro: navegación de la sección, en una isla flotante */}
        <nav className="absolute left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-slate-200 bg-white p-1 shadow-[0_4px_16px_-6px_rgba(15,23,42,0.15)]">
          {isAccountsSection && accountsProjectId && ACCOUNTS_NAV.map((n) => {
            const href = `/companydashboard/${accountsProducerId}/accounts/${accountsProjectId}${n.path ? `/${n.path}` : ""}`;
            return <NavLink key={n.id} href={href} isActive={activeAccountsTab === n.id}>{n.label}</NavLink>;
          })}

          {!isAccountsSection && !isAdminSection && !isInProjectSection && (
            <>
              <NavLink href="/dashboard" isActive={pathname === "/dashboard"}>
                Proyectos
              </NavLink>
              {isAdmin && (
                <NavLink href="/admindashboard" isActive={false}>
                  Admin
                </NavLink>
              )}
            </>
          )}


          {isConfigSection && projectId && (
            <>
              <NavLink href={`/project/${projectId}/config`} isActive={configTab === "general"}>General</NavLink>
              <NavLink href={`/project/${projectId}/config/users`} isActive={configTab === "users"}>Usuarios</NavLink>
              <NavLink href={`/project/${projectId}/config/departments`} isActive={configTab === "departments"}>Departamentos</NavLink>
            </>
          )}

          {isAccountingSection && projectId && (
            <>
              {accountingAccess.panel     && <NavLink href={`/project/${projectId}/accounting`} isActive={accountingPage === "panel"}>Panel</NavLink>}
              {accountingAccess.suppliers && <NavLink href={`/project/${projectId}/accounting/suppliers`} isActive={accountingPage === "suppliers"}>Proveedores</NavLink>}
              {accountingAccess.budget    && <NavLink href={`/project/${projectId}/accounting/budget`} isActive={accountingPage === "budget"}>Presupuesto</NavLink>}
              {accountingAccess.users     && <NavLink href={`/project/${projectId}/accounting/users`} isActive={accountingPage === "users"}>Usuarios</NavLink>}
              {accountingAccess.reports   && <NavLink href={`/project/${projectId}/accounting/reports`} isActive={accountingPage === "reports"}>Informes</NavLink>}
            </>
          )}

          {isTeamSection && projectId && (
            <>
              <NavLink href={`/project/${projectId}/team`} isActive={teamPage === "panel"}>Panel</NavLink>
              <NavLink href={`/project/${projectId}/team/crew`} isActive={teamPage === "crew"}>Crew</NavLink>
              <NavLink href={`/project/${projectId}/team/calendar`} isActive={teamPage === "calendar"}>Calendario</NavLink>
              <NavLink href={`/project/${projectId}/team/payroll`} isActive={teamPage === "payroll"}>Nóminas</NavLink>
              <NavLink href={`/project/${projectId}/team/timesheet`} isActive={teamPage === "timesheet"}>Control horario</NavLink>
            </>
          )}
        </nav>

        {/* Derecha */}
        <div className="relative flex items-center gap-1.5">
          {/* Filma Sign: servicio aparte, con su propio botón */}
          {isTeamSection && projectId && projectModules.sign && permissions.team && (
            <Link href={`/project/${projectId}/team/sign`} title="Filma Sign"
              className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium transition-colors ${isSignSection ? "border-[#24406E] bg-[#24406E] text-white" : "border-slate-200 text-slate-700 hover:border-slate-300 hover:text-slate-900"}`}>
              <FileSignature size={14} /> Sign
            </Link>
          )}
          {/* Cajas (BOX) */}
          {isAccountingSection && projectId && accountingAccess.box && (
            <Link href={`/project/${projectId}/accounting/box`} className={iconButton} title="Cajas">
              <Package size={16} />
            </Link>
          )}

          {/* Slate (solo en el panel de proyectos) */}
          {user?.budgetingAccess && pathname === "/dashboard" && (
            <button
              onClick={openBudgeting}
              className="flex h-8 items-center justify-center rounded-lg px-2.5 transition-opacity hover:opacity-90"
              style={{ background: "linear-gradient(135deg, #EE9A5E, #E2762D)" }}
              title="Slate"
            >
              <Image src="/logo-slate-white.svg" alt="Slate" width={30} height={10} className="h-3 w-auto" unoptimized />
            </button>
          )}

          {/* Perfil */}
          <div className="relative" ref={profileRef}>
            <button
              onClick={() => setProfileOpen(!profileOpen)}
              className="ml-1 flex h-8 w-8 items-center justify-center rounded-full border border-[#E4E4E7] bg-[#F1F1F3] text-xs font-semibold text-slate-700 transition-colors hover:bg-[#E8E8EB]"
              aria-label="Menú de usuario"
            >
              {userInitial}
            </button>
            {profileOpen && (
              <div className="animate-fadeIn absolute right-0 top-full z-50 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                <div className="px-2.5 pb-2 pt-1.5">
                  <p className="truncate text-[13px] font-medium text-slate-900">{userName}</p>
                  {user?.email && <p className="truncate text-xs text-slate-500">{user.email}</p>}
                </div>
                <div className="my-1 border-t border-slate-100" />
                {isAdmin && (
                  <Link href="/admindashboard" className={menuItem} onClick={() => setProfileOpen(false)}>
                    <Shield size={15} /> Administración
                  </Link>
                )}
                <Link href="/profile" className={menuItem} onClick={() => setProfileOpen(false)}>
                  <User size={15} /> Mi cuenta
                </Link>
                <div className="my-1 border-t border-slate-100" />
                <button onClick={handleLogout} className={`${menuItem} hover:!bg-red-50 hover:!text-red-600`}>
                  <LogOut size={15} /> Cerrar sesión
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <style jsx>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(-4px); }
          to   { opacity: 1; transform: translateY(0);    }
        }
        :global(.animate-fadeIn) { animation: fadeIn 0.12s ease-out; }
      `}</style>
    </header>
  );
}
