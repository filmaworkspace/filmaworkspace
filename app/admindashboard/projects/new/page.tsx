"use client";

// ─── Admin · Alta de proyecto ────────────────────────────────────────────────
// Asistente en seis pasos: datos → punto de partida (en blanco, plantilla o
// copia de otro proyecto) → módulos y departamentos → presupuesto → equipo →
// revisión. Todo se crea en un solo cambio, que se puede deshacer.

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { collection, doc, getDoc, getDocs, orderBy, query } from "firebase/firestore";
import { Check, Plus, Trash2, X } from "lucide-react";
import { db } from "@/lib/firebase";
import { Badge, Button, Checkbox, Field, IconButton, Input, Page, PageHeader, Select, Textarea } from "@/components/ds";
import { BlockTitle, PHASES, adminFetch } from "@/components/admin/ui";
import { useAdminData } from "@/components/admin/AdminData";
import { BudgetImporter } from "@/components/admin/ops/BudgetImporter";
import { ChangeReview, type Simulation } from "@/components/admin/ops/ChangeReview";
import { usePathLabel } from "@/components/admin/ops/labels";
import { useAdminLevel } from "@/components/admin/ops/useAdminLevel";
import { DEFAULT_DEPARTMENTS, TEMPLATE_PARTS, type TemplatePart } from "@/lib/admin/templates";
import type { ImportAccount } from "@/lib/admin/budgetImport";
import { toast } from "@/lib/toast";

type SourceKind = "none" | "template" | "project";
interface TeamRow { uid: string; role: string; department: string; position: string; config: boolean; accounting: boolean; team: boolean }

const STEPS = ["Datos", "Punto de partida", "Módulos y departamentos", "Presupuesto", "Equipo", "Revisión"];
const ROLE_OPTIONS = ["", "EP", "PM", "Controller", "PC"];

export default function NewProjectWizard() {
  const params = useSearchParams();
  const router = useRouter();
  const label = usePathLabel();
  const { can } = useAdminLevel();
  const { projects, producers, users } = useAdminData();
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ name: "", id: "", description: "", phase: "Desarrollo", language: "es", producers: [] as string[] });
  const [source, setSource] = useState<SourceKind>(params.get("template") ? "template" : params.get("mode") === "clone" ? "project" : "none");
  const [templateId, setTemplateId] = useState(params.get("template") || "");
  const [srcProject, setSrcProject] = useState(params.get("from") || "");
  const [clone, setClone] = useState({ parts: TEMPLATE_PARTS.map((p) => p.id) as TemplatePart[], includeAmounts: false, includeSuppliers: true, includeMembers: false });
  const [templates, setTemplates] = useState<{ id: string; name: string; parts: TemplatePart[]; departments?: string[]; modules?: Record<string, boolean>; budgetCount: number }[]>([]);
  const [modules, setModules] = useState({ accounting: true, team: true, sign: false });
  const [departments, setDepartments] = useState<string[]>(DEFAULT_DEPARTMENTS);
  const [newDept, setNewDept] = useState("");
  const [budgetMode, setBudgetMode] = useState<"source" | "file" | "empty">("source");
  const [budget, setBudget] = useState<ImportAccount[] | null>(null);
  const [budgetFile, setBudgetFile] = useState("");
  const [team, setTeam] = useState<TeamRow[]>([]);
  const [addUser, setAddUser] = useState("");
  const [review, setReview] = useState(false);

  useEffect(() => {
    getDocs(query(collection(db, "adminTemplates"), orderBy("name"))).then((s) => setTemplates(s.docs.map((d) => ({
      id: d.id, name: d.data().name, parts: d.data().parts || [], departments: d.data().project?.departments, modules: d.data().project?.modules, budgetCount: (d.data().budget || []).filter((l: { c: string }) => l.c).length,
    })))).catch(() => {});
  }, []);

  // El punto de partida propone módulos y departamentos.
  useEffect(() => {
    if (source === "template") {
      const t = templates.find((x) => x.id === templateId);
      if (t?.departments?.length && t.parts.includes("departments")) setDepartments(t.departments);
      if (t?.modules && t.parts.includes("modules")) setModules({ accounting: t.modules.accounting !== false, team: t.modules.team !== false, sign: !!t.modules.sign });
    } else if (source === "project" && srcProject) {
      getDoc(doc(db, "projects", srcProject)).then((p) => {
        const d = p.data();
        if (!d) return;
        if (clone.parts.includes("departments") && d.departments?.length) setDepartments(d.departments);
        if (clone.parts.includes("modules") && d.modules) setModules({ accounting: d.modules.accounting !== false, team: d.modules.team !== false, sign: !!d.modules.sign });
      });
    }
  }, [source, templateId, srcProject, templates]); // eslint-disable-line react-hooks/exhaustive-deps

  const sourceHasBudget = source === "template" ? (templates.find((t) => t.id === templateId)?.budgetCount || 0) > 0 && templates.find((t) => t.id === templateId)?.parts.includes("budget") : source === "project" ? clone.parts.includes("budget") : false;
  useEffect(() => { if (!sourceHasBudget && budgetMode === "source") setBudgetMode("empty"); }, [sourceHasBudget, budgetMode]);

  const spec = useMemo(() => ({
    id: f.id.trim() || undefined, name: f.name, description: f.description, phase: f.phase, language: f.language, producers: f.producers,
    modules, departments,
    source: source === "template" ? { kind: "template", templateId } : source === "project" ? { kind: "project", projectId: srcProject, ...clone, parts: budgetMode === "source" ? clone.parts : clone.parts.filter((p) => p !== "budget") } : { kind: "none" },
    budget: budgetMode === "file" ? budget : null,
    budgetName: budgetFile.replace(/\.[^.]+$/, ""),
    team: team.map((t) => ({ uid: t.uid, role: t.role || null, department: t.department || null, position: t.position || null, permissions: { config: t.config, accounting: t.accounting, team: t.team } })),
  }), [f, modules, departments, source, templateId, srcProject, clone, budgetMode, budget, budgetFile, team]);

  const stepOk = [
    !!f.name.trim() && (!f.id.trim() || /^[a-zA-Z0-9_-]{3,40}$/.test(f.id.trim())),
    source === "none" || (source === "template" && !!templateId) || (source === "project" && !!srcProject),
    modules.accounting || modules.team,
    budgetMode !== "file" || !!budget?.length,
    true, true,
  ];
  const userById = (id: string) => users.find((u) => u.id === id);
  const live = projects.filter((p) => !p.trashedAt).sort((a, b) => a.name.localeCompare(b.name));

  if (!can("createProject")) return <Page><PageHeader title="Alta de proyecto" /><p className="mt-6 text-[13px] text-slate-500">Dar de alta proyectos requiere nivel Operaciones.</p></Page>;

  return (
    <Page>
      <PageHeader title={source === "project" ? "Clonar proyecto" : "Alta de proyecto"} />
      <ol className="mt-6 flex flex-wrap gap-1">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button onClick={() => i <= step || stepOk.slice(0, i).every(Boolean) ? setStep(i) : undefined}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs ${i === step ? "bg-slate-900 text-white" : i < step ? "bg-[#F1F1F3] text-slate-800" : "text-slate-400"}`}>
              {i < step ? <Check size={12} /> : <span className="tabular-nums">{i + 1}</span>} {s}
            </button>
          </li>
        ))}
      </ol>

      <div className="mt-6 max-w-4xl">
        {step === 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombre" className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus placeholder="La última luz" /></Field>
            <Field label="Descripción" className="sm:col-span-2"><Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            <Field label="Fase"><Select value={f.phase} onChange={(e) => setF({ ...f, phase: e.target.value })}>{PHASES.map((p) => <option key={p} value={p}>{p}</option>)}</Select></Field>
            <Field label="Idioma"><Select value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })}><option value="es">Español</option><option value="en">English</option></Select></Field>
            <Field label="ID del proyecto" hint="Opcional. Letras, números, - y _. Si lo dejas vacío se genera uno."><Input value={f.id} onChange={(e) => setF({ ...f, id: e.target.value })} placeholder="ULTIMALUZ" /></Field>
            <Field label="Productoras">
              <div>
                <div className="mb-1.5 flex flex-wrap gap-1">{f.producers.map((id) => <span key={id} className="inline-flex items-center gap-1 rounded border border-slate-200 bg-[#F7F7F8] px-1.5 py-0.5 text-xs">{producers.find((p) => p.id === id)?.name || id}<button onClick={() => setF({ ...f, producers: f.producers.filter((x) => x !== id) })}><X size={11} /></button></span>)}</div>
                <Select value="" onChange={(e) => e.target.value && setF({ ...f, producers: [...f.producers, e.target.value] })}>
                  <option value="" disabled>Añadir productora…</option>
                  {producers.filter((p) => !f.producers.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              </div>
            </Field>
          </div>
        )}

        {step === 1 && (
          <div className="flex flex-col gap-4">
            {([["none", "En blanco", "Departamentos por defecto, sin flujos ni presupuesto."], ["template", "Desde una plantilla", "Configuración y estructura de un proyecto tipo de Filma."], ["project", "Copiar otro proyecto", "Lo que elijas de un proyecto existente."]] as [SourceKind, string, string][]).map(([k, t, h]) => (
              <label key={k} className={`flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 ${source === k ? "border-slate-900" : "border-slate-200 hover:border-slate-300"}`}>
                <input type="radio" className="mt-1" checked={source === k} onChange={() => setSource(k)} />
                <span><span className="block text-[13px] font-medium text-slate-900">{t}</span><span className="text-xs text-slate-500">{h}</span></span>
              </label>
            ))}
            {source === "template" && (
              <Field label="Plantilla"><Select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                <option value="" disabled>{templates.length ? "Elige una plantilla" : "Aún no hay plantillas"}</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select></Field>
            )}
            {source === "project" && (
              <div className="grid gap-4 rounded-lg border border-slate-200 p-4">
                <Field label="Proyecto a copiar"><Select value={srcProject} onChange={(e) => setSrcProject(e.target.value)}>
                  <option value="" disabled>Elige un proyecto</option>
                  {live.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select></Field>
                <div className="grid gap-1.5 sm:grid-cols-2">{TEMPLATE_PARTS.map((p) => <Checkbox key={p.id} checked={clone.parts.includes(p.id)} onChange={(v) => setClone({ ...clone, parts: v ? [...clone.parts, p.id] : clone.parts.filter((x) => x !== p.id) })} label={p.label} hint={p.hint} />)}</div>
                <div className="grid gap-1.5 border-t border-slate-100 pt-3 sm:grid-cols-2">
                  {clone.parts.includes("budget") && <Checkbox checked={clone.includeAmounts} onChange={(v) => setClone({ ...clone, includeAmounts: v })} label="Con los importes del presupuesto" />}
                  <Checkbox checked={clone.includeSuppliers} onChange={(v) => setClone({ ...clone, includeSuppliers: v })} label="Copiar proveedores" />
                  <Checkbox checked={clone.includeMembers} onChange={(v) => setClone({ ...clone, includeMembers: v })} label="Copiar personas y permisos" hint="Mantiene los aprobadores concretos y los datos de la productora" />
                </div>
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="flex flex-col gap-6">
            <div><BlockTitle>Módulos</BlockTitle><div className="flex gap-5">
              <Checkbox checked={modules.accounting} onChange={(v) => setModules({ ...modules, accounting: v })} label="Contabilidad" />
              <Checkbox checked={modules.team} onChange={(v) => setModules({ ...modules, team: v })} label="Equipo" />
              <Checkbox checked={modules.sign} onChange={(v) => setModules({ ...modules, sign: v })} label="Filma Sign" hint={modules.sign && !f.producers.length ? "Se factura a una productora: añade una en Datos" : undefined} />
            </div></div>
            <div><BlockTitle count={departments.length}>Departamentos</BlockTitle>
              <div className="flex flex-wrap gap-1.5">{departments.map((d) => <span key={d} className="inline-flex items-center gap-1 rounded border border-slate-200 bg-[#F7F7F8] px-2 py-0.5 text-[12.5px]">{d}<button onClick={() => setDepartments(departments.filter((x) => x !== d))}><X size={11} /></button></span>)}</div>
              <div className="mt-2 flex gap-2"><Input className="w-56" value={newDept} onChange={(e) => setNewDept(e.target.value)} placeholder="Nuevo departamento" /><Button size="sm" onClick={() => { const v = newDept.trim(); if (v && !departments.includes(v)) { setDepartments([...departments, v]); setNewDept(""); } }}><Plus size={13} /> Añadir</Button></div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              {sourceHasBudget && <Button variant={budgetMode === "source" ? "primary" : "secondary"} onClick={() => setBudgetMode("source")}>{source === "template" ? "El de la plantilla" : "El del proyecto copiado"}</Button>}
              <Button variant={budgetMode === "file" ? "primary" : "secondary"} onClick={() => setBudgetMode("file")}>Importar un Excel</Button>
              <Button variant={budgetMode === "empty" ? "primary" : "secondary"} onClick={() => setBudgetMode("empty")}>Sin presupuesto por ahora</Button>
            </div>
            {budgetMode === "file" && (
              <>
                {budget && <p className="text-[13px] text-emerald-700"><Check size={13} className="inline" /> {budget.reduce((t, a) => t + a.subs.length, 0)} subcuentas listas de {budgetFile}</p>}
                <BudgetImporter onParsed={(a, name) => { setBudget(a); setBudgetFile(name); }} />
              </>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="flex flex-col gap-3">
            <p className="text-[13px] text-slate-500">Personas con cuenta en Filma que entran ya al proyecto. Al resto se le invita después desde el proyecto.{source === "project" && clone.includeMembers ? " Se copian además las del proyecto de origen; si alguien está en las dos, manda lo de aquí." : ""}</p>
            {team.map((t, i) => {
              const u = userById(t.uid);
              const set = (patch: Partial<TeamRow>) => setTeam(team.map((x, j) => (j === i ? { ...x, ...patch } : x)));
              return (
                <div key={t.uid} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                  <span className="w-48 truncate text-[13px] font-medium text-slate-900">{u?.name || t.uid}<span className="block truncate text-[11px] font-normal text-slate-500">{u?.email}</span></span>
                  <div className="w-32"><Select value={t.role} onChange={(e) => set({ role: e.target.value })}>{ROLE_OPTIONS.map((r) => <option key={r} value={r}>{r || "Sin rol"}</option>)}</Select></div>
                  <div className="w-40"><Select value={t.department} onChange={(e) => set({ department: e.target.value })}><option value="">Sin departamento</option>{departments.map((d) => <option key={d} value={d}>{d}</option>)}</Select></div>
                  <div className="w-32"><Select value={t.position} onChange={(e) => set({ position: e.target.value })}><option value="">—</option><option value="HOD">HOD</option><option value="Coordinator">Coordinación</option></Select></div>
                  <Checkbox checked={t.config} onChange={(v) => set({ config: v })} label="Config." />
                  <Checkbox checked={t.accounting} onChange={(v) => set({ accounting: v })} label="Contab." />
                  <Checkbox checked={t.team} onChange={(v) => set({ team: v })} label="Equipo" />
                  <IconButton label="Quitar" onClick={() => setTeam(team.filter((_, j) => j !== i))}><Trash2 size={13} /></IconButton>
                </div>
              );
            })}
            <div className="w-96"><Select value={addUser} onChange={(e) => { const v = e.target.value; if (v && !team.some((t) => t.uid === v)) setTeam([...team, { uid: v, role: "", department: "", position: "", config: false, accounting: true, team: false }]); setAddUser(""); }}>
              <option value="" disabled>Añadir persona…</option>
              {users.filter((u) => !team.some((t) => t.uid === u.id) && !u.suspended).sort((a, b) => (a.name || "").localeCompare(b.name || "")).map((u) => <option key={u.id} value={u.id}>{u.name} · {u.email}</option>)}
            </Select></div>
          </div>
        )}

        {step === 5 && (
          <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-[13px]">
            {[
              ["Proyecto", `${f.name}${f.id ? ` (${f.id})` : ""} · ${f.phase}`],
              ["Productoras", f.producers.map((id) => producers.find((p) => p.id === id)?.name || id).join(", ") || "—"],
              ["Punto de partida", source === "none" ? "En blanco" : source === "template" ? `Plantilla: ${templates.find((t) => t.id === templateId)?.name}` : `Copia de ${projects.find((p) => p.id === srcProject)?.name}: ${clone.parts.map((p) => TEMPLATE_PARTS.find((x) => x.id === p)?.label).join(", ")}${clone.includeSuppliers ? " + proveedores" : ""}${clone.includeMembers ? " + personas" : ""}`],
              ["Módulos", [modules.accounting && "Contabilidad", modules.team && "Equipo", modules.sign && "Filma Sign"].filter(Boolean).join(", ")],
              ["Departamentos", departments.join(", ")],
              ["Presupuesto", budgetMode === "file" ? `${budgetFile} (${budget?.reduce((t, a) => t + a.subs.length, 0)} subcuentas)` : budgetMode === "source" ? "El del punto de partida" : "Sin presupuesto"],
              ["Equipo", team.length ? team.map((t) => `${userById(t.uid)?.name || t.uid}${t.role ? ` (${t.role})` : ""}`).join(", ") : "—"],
            ].map(([k, v]) => <div key={k} className="flex gap-4 px-4 py-2.5"><dt className="w-40 flex-shrink-0 text-slate-500">{k}</dt><dd className="text-slate-900">{v}</dd></div>)}
          </dl>
        )}

        <div className="mt-8 flex items-center gap-2">
          {step > 0 && <Button variant="ghost" onClick={() => setStep(step - 1)}>Atrás</Button>}
          {step < STEPS.length - 1 && <Button variant="primary" disabled={!stepOk[step]} onClick={() => setStep(step + 1)}>Siguiente</Button>}
          {step === STEPS.length - 1 && <Button variant="primary" disabled={!stepOk.every(Boolean)} onClick={() => setReview(true)}>Revisar y crear</Button>}
          {!stepOk[step] && step === 0 && f.id && <Badge tone="warning">El ID no es válido</Badge>}
        </div>
      </div>

      <ChangeReview open={review} onClose={() => setReview(false)} title="Crear proyecto" confirmLabel="Crear proyecto" labelFor={label}
        simulate={async () => adminFetch<Simulation>("/api/admin/projects/build", { spec, dryRun: true })}
        apply={async ({ reason, confirmPhrase }) => {
          const r = await adminFetch<{ projectId: string }>("/api/admin/projects/build", { spec, dryRun: false, reason, confirmPhrase });
          return r;
        }}
        onDone={(r) => { toast.success("Proyecto creado"); router.push(`/admindashboard/project/${(r as { projectId: string }).projectId}/config`); }}
        reasonPlaceholder="Alta para la productora X, firmada el…" />
    </Page>
  );
}
