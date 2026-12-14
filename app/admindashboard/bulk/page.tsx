"use client";

// ─── Admin · Acciones masivas ────────────────────────────────────────────────
// Elegir proyectos o usuarios con filtros, elegir una acción, simularla y
// aplicarla de una vez. Solo Superadmin aplica; todo se deshace desde Cambios.

import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Badge, Button, Checkbox, Field, Input, Page, PageHeader, Select } from "@/components/ds";
import { BlockTitle, PHASES, Pills, adminFetch } from "@/components/admin/ui";
import { useAdminData } from "@/components/admin/AdminData";
import { ChangeReview, type Simulation } from "@/components/admin/ops/ChangeReview";
import { usePathLabel } from "@/components/admin/ops/labels";
import { useAdminLevel } from "@/components/admin/ops/useAdminLevel";
import { BULK_ACTIONS, BULK_LABEL, MAX_BULK_TARGETS, type BulkAction, type BulkTarget } from "@/lib/admin/bulk";
import { DEFAULT_DEPARTMENTS, PROJECT_ROLES, TEMPLATE_PARTS, type TemplatePart } from "@/lib/admin/templates";
import { toast } from "@/lib/toast";

export default function AdminBulk() {
  const { projects, users, producers } = useAdminData();
  const { can } = useAdminLevel();
  const label = usePathLabel();
  const [target, setTarget] = useState<BulkTarget>("projects");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [phaseF, setPhaseF] = useState("");
  const [producerF, setProducerF] = useState("");
  const [stateF, setStateF] = useState<"live" | "frozen" | "all">("live");
  const [action, setAction] = useState("module");
  const [p, setP] = useState({ module: "accounting", on: true, phase: "Rodaje", department: "", templateId: "", parts: [] as TemplatePart[], uid: "", role: "", companyId: "", projectId: "", config: false, accounting: true, team: false });
  const [templates, setTemplates] = useState<{ id: string; name: string; parts: TemplatePart[] }[]>([]);
  const [review, setReview] = useState(false);

  useEffect(() => { getDocs(query(collection(db, "adminTemplates"), orderBy("name"))).then((s) => setTemplates(s.docs.map((d) => ({ id: d.id, name: d.data().name, parts: d.data().parts || [] })))).catch(() => {}); }, []);
  useEffect(() => { setSelected(new Set()); setAction(BULK_ACTIONS[target][0]); }, [target]);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (target === "projects") {
      return projects.filter((x) => (stateF === "all" || (stateF === "frozen" ? x.frozen : !x.frozen && !x.trashedAt)) && (!phaseF || x.phase === phaseF) && (!producerF || x.producers.includes(producerF)) && (!s || `${x.name} ${x.id}`.toLowerCase().includes(s)))
        .sort((a, b) => a.name.localeCompare(b.name)).map((x) => ({ id: x.id, title: x.name, sub: `${x.phase}${x.frozen ? " · congelado" : ""} · ${x.members.length} personas` }));
    }
    return users.filter((u) => (!producerF || u.companyId === producerF) && (!s || `${u.name} ${u.email}`.toLowerCase().includes(s)))
      .sort((a, b) => (a.name || "").localeCompare(b.name || "")).map((u) => ({ id: u.id, title: u.name || u.email, sub: `${u.email}${u.budgetingAccess ? " · Slate" : ""}${u.companyId ? ` · ${producers.find((x) => x.id === u.companyId)?.name || ""}` : ""}` }));
  }, [target, projects, users, producers, q, phaseF, producerF, stateF]);

  const payload = (): BulkAction => {
    const perms = { config: p.config, accounting: p.accounting, team: p.team };
    switch (action) {
      case "module": return { target: "projects", action: "module", module: p.module as "accounting", on: p.on };
      case "phase": return { target: "projects", action: "phase", phase: p.phase };
      case "freeze": return { target: "projects", action: "freeze", on: p.on };
      case "addDepartment": return { target: "projects", action: "addDepartment", department: p.department };
      case "removeDepartment": return { target: "projects", action: "removeDepartment", department: p.department };
      case "template": return { target: "projects", action: "template", templateId: p.templateId, parts: p.parts };
      case "addMember": return { target: "projects", action: "addMember", uid: p.uid, role: p.role || null, department: p.department || null, permissions: perms };
      case "slate": return { target: "users", action: "slate", on: p.on };
      case "company": return { target: "users", action: "company", companyId: p.companyId || null };
      default: return { target: "users", action: "addToProject", projectId: p.projectId, role: p.role || null, department: p.department || null, permissions: perms };
    }
  };
  const ready = selected.size > 0 && selected.size <= MAX_BULK_TARGETS && (
    (action !== "addDepartment" && action !== "removeDepartment") || !!p.department.trim()) && (action !== "template" || (!!p.templateId && p.parts.length > 0)) && (action !== "addMember" || !!p.uid) && (action !== "addToProject" || !!p.projectId);
  const tpl = templates.find((t) => t.id === p.templateId);
  // Funciones de render (no componentes) para no perder el foco al escribir.
  const onOff = (yes: string, no: string) => <Select value={p.on ? "1" : "0"} onChange={(e) => setP({ ...p, on: e.target.value === "1" })}><option value="1">{yes}</option><option value="0">{no}</option></Select>;
  const roleDept = () => (
    <>
      <Field label="Rol"><Select value={p.role} onChange={(e) => setP({ ...p, role: e.target.value })}><option value="">Sin rol</option>{PROJECT_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}</Select></Field>
      <Field label="Departamento"><Input value={p.department} onChange={(e) => setP({ ...p, department: e.target.value })} list="bulk-depts" /></Field>
      <datalist id="bulk-depts">{DEFAULT_DEPARTMENTS.map((d) => <option key={d} value={d} />)}</datalist>
      <div className="flex gap-4 pt-6"><Checkbox checked={p.config} onChange={(v) => setP({ ...p, config: v })} label="Config." /><Checkbox checked={p.accounting} onChange={(v) => setP({ ...p, accounting: v })} label="Contab." /><Checkbox checked={p.team} onChange={(v) => setP({ ...p, team: v })} label="Equipo" /></div>
    </>
  );

  return (
    <Page>
      <PageHeader title="Acciones masivas" actions={<Pills value={target} onChange={setTarget} label="Sobre" options={[{ value: "projects", label: "Proyectos" }, { value: "users", label: "Usuarios" }]} />} />
      {!can("bulk") && <p className="mt-4 rounded-md border border-amber-200 bg-[#FFFBEB] px-3 py-2 text-xs text-amber-900">Puedes preparar y simular; aplicar es solo para Superadmin.</p>}

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input className="w-56" placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
            {target === "projects" && <div className="w-40"><Select value={phaseF} onChange={(e) => setPhaseF(e.target.value)}><option value="">Todas las fases</option>{PHASES.map((x) => <option key={x} value={x}>{x}</option>)}</Select></div>}
            <div className="w-48"><Select value={producerF} onChange={(e) => setProducerF(e.target.value)}><option value="">Todas las cuentas</option>{producers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></div>
            {target === "projects" && <Pills value={stateF} onChange={setStateF} label="Estado" options={[{ value: "live", label: "En curso" }, { value: "frozen", label: "Congelados" }, { value: "all", label: "Todos" }]} />}
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set(rows.slice(0, MAX_BULK_TARGETS).map((r) => r.id)))}>Seleccionar los {Math.min(rows.length, MAX_BULK_TARGETS)}</Button>
            {selected.size > 0 && <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Ninguno</Button>}
          </div>
          <div className="max-h-[560px] overflow-y-auto rounded-lg border border-slate-200">
            {rows.map((r) => (
              <label key={r.id} className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-3 py-2 last:border-0 hover:bg-[#FAFAFA]">
                <input type="checkbox" checked={selected.has(r.id)} onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; })} />
                <span className="min-w-0"><span className="block truncate text-[13px] text-slate-900">{r.title}</span><span className="block truncate text-xs text-slate-500">{r.sub}</span></span>
              </label>
            ))}
            {rows.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-slate-400">Nada con estos filtros</p>}
          </div>
        </div>

        <aside>
          <BlockTitle>Acción <Badge tone={selected.size ? "info" : "neutral"}>{selected.size} seleccionados</Badge></BlockTitle>
          <div className="flex flex-col gap-3 rounded-lg border border-slate-200 p-4">
            <Select value={action} onChange={(e) => setAction(e.target.value)}>{BULK_ACTIONS[target].map((a) => <option key={a} value={a}>{BULK_LABEL[a]}</option>)}</Select>
            {action === "module" && <>
              <Field label="Módulo"><Select value={p.module} onChange={(e) => setP({ ...p, module: e.target.value })}><option value="accounting">Contabilidad</option><option value="team">Equipo</option><option value="sign">Filma Sign</option></Select></Field>
              {onOff("Activar", "Desactivar")}
            </>}
            {action === "phase" && <Select value={p.phase} onChange={(e) => setP({ ...p, phase: e.target.value })}>{PHASES.map((x) => <option key={x} value={x}>{x}</option>)}</Select>}
            {action === "freeze" && onOff("Congelar (solo lectura)", "Descongelar")}
            {(action === "addDepartment" || action === "removeDepartment") && <Field label="Departamento"><Input value={p.department} onChange={(e) => setP({ ...p, department: e.target.value })} /></Field>}
            {action === "template" && <>
              <Select value={p.templateId} onChange={(e) => setP({ ...p, templateId: e.target.value, parts: templates.find((t) => t.id === e.target.value)?.parts || [] })}><option value="" disabled>Plantilla…</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
              {tpl && TEMPLATE_PARTS.filter((x) => tpl.parts.includes(x.id)).map((x) => <Checkbox key={x.id} checked={p.parts.includes(x.id)} onChange={(v) => setP({ ...p, parts: v ? [...p.parts, x.id] : p.parts.filter((y) => y !== x.id) })} label={x.label} />)}
            </>}
            {action === "addMember" && <>
              <Field label="Persona"><Select value={p.uid} onChange={(e) => setP({ ...p, uid: e.target.value })}><option value="" disabled>Elige…</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.email}</option>)}</Select></Field>
              {roleDept()}
            </>}
            {action === "slate" && onOff("Dar plan de Slate", "Quitar plan de Slate")}
            {action === "company" && <Select value={p.companyId} onChange={(e) => setP({ ...p, companyId: e.target.value })}><option value="">Sin cuenta</option>{producers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}
            {action === "addToProject" && <>
              <Field label="Proyecto"><Select value={p.projectId} onChange={(e) => setP({ ...p, projectId: e.target.value })}><option value="" disabled>Elige…</option>{projects.filter((x) => !x.trashedAt).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
              {roleDept()}
            </>}
            <Button variant="primary" disabled={!ready} onClick={() => setReview(true)}>Simular {can("bulk") ? "y aplicar" : ""}</Button>
            {selected.size > MAX_BULK_TARGETS && <p className="text-xs text-red-700">Máximo {MAX_BULK_TARGETS} a la vez.</p>}
          </div>
        </aside>
      </div>

      <ChangeReview open={review} onClose={() => setReview(false)} title={BULK_LABEL[action]} confirmLabel="Aplicar a todos" labelFor={label}
        simulate={async () => adminFetch<Simulation>("/api/admin/bulk", { action: payload(), ids: [...selected], dryRun: true })}
        apply={({ reason, confirmPhrase }) => adminFetch("/api/admin/bulk", { action: payload(), ids: [...selected], dryRun: false, reason, confirmPhrase })}
        onDone={() => { toast.success("Acción aplicada"); setSelected(new Set()); }} />
    </Page>
  );
}
