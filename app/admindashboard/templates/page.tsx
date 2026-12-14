"use client";

// ─── Admin · Plantillas ──────────────────────────────────────────────────────
// Proyectos tipo de Filma: módulos, departamentos, flujos de aprobación,
// permisos, reglas de coste, configuración de Equipo y estructura del
// presupuesto. Solo las crea Filma. Se crean desde un proyecto que ya está
// bien montado y se usan en el alta o se aplican a proyectos existentes.

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { collection, getDocs, orderBy, query, type Timestamp } from "firebase/firestore";
import { Layers, Plus } from "lucide-react";
import { db } from "@/lib/firebase";
import { Badge, Button, Checkbox, EmptyState, Field, Input, Modal, Page, PageHeader, PageLoading, Segmented, Select, Textarea } from "@/components/ds";
import { BlockTitle, adminFetch, fmtDate } from "@/components/admin/ui";
import { useAdminData } from "@/components/admin/AdminData";
import { ChangeReview, type Simulation } from "@/components/admin/ops/ChangeReview";
import { usePathLabel } from "@/components/admin/ops/labels";
import { useAdminLevel } from "@/components/admin/ops/useAdminLevel";
import { TEMPLATE_PARTS, type TemplatePart } from "@/lib/admin/templates";
import { stepLabel, type ApprovalStepConfig } from "@/lib/approvalFlow";
import type { FlatLine } from "@/lib/admin/budgetImport";
import { toast } from "@/lib/toast";

interface Template {
  id: string; name: string; description: string; parts: TemplatePart[]; includeAmounts: boolean;
  project: { modules?: Record<string, boolean>; departments?: string[] };
  config: Record<string, Record<string, unknown>>; teamConfig: Record<string, Record<string, unknown>>; budget: FlatLine[];
  sourceProjectName?: string; createdByName?: string; createdAt: Timestamp | null; updatedAt: Timestamp | null;
}

const eur = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 0 });

export default function AdminTemplates() {
  const { projects } = useAdminData();
  const { can } = useAdminLevel();
  const label = usePathLabel();
  const [list, setList] = useState<Template[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [create, setCreate] = useState(false);
  const [form, setForm] = useState({ projectId: "", name: "", description: "", parts: TEMPLATE_PARTS.map((p) => p.id) as TemplatePart[], includeAmounts: false });
  const [review, setReview] = useState<null | "create" | "update" | "delete" | "apply">(null);
  const [edit, setEdit] = useState({ name: "", description: "" });
  const [apply, setApply] = useState({ projectId: "", parts: [] as TemplatePart[], budgetMode: "merge" as "merge" | "replace" });
  const [applyOpen, setApplyOpen] = useState(false);

  const load = useCallback(async () => {
    const s = await getDocs(query(collection(db, "adminTemplates"), orderBy("name")));
    setList(s.docs.map((d) => ({ id: d.id, ...d.data() } as Template)));
  }, []);
  useEffect(() => { load(); }, [load]);
  const t = useMemo(() => list?.find((x) => x.id === sel) || null, [list, sel]);
  useEffect(() => { if (t) setEdit({ name: t.name, description: t.description || "" }); }, [t]);

  if (!list) return <PageLoading />;
  const live = projects.filter((p) => !p.trashedAt).sort((a, b) => a.name.localeCompare(b.name));
  const call = (body: Record<string, unknown>) => (dryRun: boolean, extra: Record<string, unknown> = {}) => adminFetch<Simulation>("/api/admin/templates", { ...body, dryRun, ...extra });
  const bodies = {
    create: call({ action: "fromProject", ...form }),
    update: call({ action: "update", templateId: sel, ...edit }),
    delete: call({ action: "delete", templateId: sel }),
    apply: call({ action: "apply", templateId: sel, ...apply }),
  };

  return (
    <Page>
      <PageHeader title="Plantillas" actions={can("templates") && <Button variant="primary" onClick={() => { setForm({ ...form, projectId: "", name: "", description: "" }); setCreate(true); }}><Plus size={14} /> Nueva desde un proyecto</Button>} />
      <p className="mt-2 max-w-2xl text-[13px] text-slate-500">Proyectos tipo de Filma. Se usan en el alta de proyecto o se aplican a uno existente desde su Configuración. No guardan personas concretas.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <div>
          {list.length === 0 ? <EmptyState title="Aún no hay plantillas" /> : (
            <div className="overflow-hidden rounded-lg border border-slate-200">
              {list.map((x) => (
                <button key={x.id} onClick={() => setSel(x.id)} className={`block w-full border-b border-slate-100 px-3 py-2.5 text-left last:border-0 hover:bg-[#FAFAFA] ${sel === x.id ? "bg-[#F4F4F5]" : ""}`}>
                  <p className="flex items-center gap-2 text-[13px] font-medium text-slate-900"><Layers size={13} className="text-slate-400" /> {x.name}</p>
                  <p className="truncate text-xs text-slate-500">{x.description || `${x.parts.length} partes`}{x.sourceProjectName ? ` · desde ${x.sourceProjectName}` : ""}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="min-w-0">
          {!t ? <p className="rounded-lg border border-dashed border-slate-200 px-4 py-10 text-center text-[13px] text-slate-400">Elige una plantilla para ver qué lleva.</p> : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[16px] font-semibold text-slate-900">{t.name}</h2>
                  {t.description && <p className="text-[13px] text-slate-600">{t.description}</p>}
                  <p className="mt-1 text-xs text-slate-500">Actualizada {fmtDate(t.updatedAt || t.createdAt)}{t.createdByName ? ` · ${t.createdByName}` : ""}</p>
                </div>
                <div className="flex gap-2">
                  <Link href={`/admindashboard/projects/new?template=${t.id}`}><Button variant="primary">Usar en un alta</Button></Link>
                  {can("write") && <Button onClick={() => { setApply({ projectId: "", parts: t.parts, budgetMode: "merge" }); setApplyOpen(true); }}>Aplicar a un proyecto</Button>}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">{TEMPLATE_PARTS.map((p) => <Badge key={p.id} tone={t.parts.includes(p.id) ? "success" : "neutral"}>{t.parts.includes(p.id) ? "✓" : "—"} {p.label}</Badge>)}</div>

              {t.project.modules && <section><BlockTitle>Módulos</BlockTitle><p className="text-[13px] text-slate-700">{Object.entries(t.project.modules).filter(([, v]) => v).map(([k]) => ({ accounting: "Contabilidad", team: "Equipo", sign: "Filma Sign" }[k] || k)).join(", ") || "Ninguno"}</p></section>}
              {t.project.departments && <section><BlockTitle count={t.project.departments.length}>Departamentos</BlockTitle><p className="text-[13px] text-slate-700">{t.project.departments.join(" · ")}</p></section>}
              {t.config.approvals && (
                <section><BlockTitle>Flujos de aprobación</BlockTitle>
                  {(["poApprovals", "invoiceApprovals", "boxApprovals"] as const).map((k) => {
                    const steps = (t.config.approvals[k] as ApprovalStepConfig[]) || [];
                    return <p key={k} className="text-[13px] text-slate-700"><span className="inline-block w-20 text-slate-500">{{ poApprovals: "POs", invoiceApprovals: "Facturas", boxApprovals: "Caja" }[k]}</span>{steps.length ? steps.map((s) => `${stepLabel(s)}${s.hasAmountThreshold ? ` (${s.amountCondition === "below" ? "<" : ">"} ${eur(s.amountThreshold || 0)} €)` : ""}`).join(" → ") : "sin pasos"}</p>;
                  })}
                </section>
              )}
              {t.budget.length > 0 && (
                <section><BlockTitle>Presupuesto</BlockTitle>
                  <p className="text-[13px] text-slate-700">{new Set(t.budget.map((l) => l.a)).size} cuentas · {t.budget.filter((l) => l.c).length} subcuentas{t.includeAmounts ? ` · ${eur(t.budget.reduce((s, l) => s + l.b, 0))} €` : " · sin importes"}</p>
                </section>
              )}
              {Object.keys(t.teamConfig || {}).length > 0 && <section><BlockTitle>Configuración de Equipo</BlockTitle><p className="font-mono text-[12px] text-slate-600">{Object.keys(t.teamConfig).join(" · ")}</p></section>}

              {can("templates") && (
                <section className="rounded-lg border border-slate-200 p-4">
                  <BlockTitle>Editar</BlockTitle>
                  <div className="grid gap-3">
                    <Field label="Nombre"><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
                    <Field label="Descripción"><Textarea rows={2} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
                    <div className="flex gap-2">
                      <Button disabled={edit.name === t.name && edit.description === (t.description || "")} onClick={() => setReview("update")}>Guardar</Button>
                      <Button variant="danger" onClick={() => setReview("delete")}>Borrar plantilla</Button>
                    </div>
                    <p className="text-xs text-slate-500">Para cambiar el contenido, ajusta un proyecto y vuelve a guardarlo como plantilla.</p>
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>

      <Modal open={create} onClose={() => setCreate(false)} title="Nueva plantilla desde un proyecto" width="max-w-lg"
        footer={<><Button variant="ghost" onClick={() => setCreate(false)}>Cancelar</Button><Button variant="primary" disabled={!form.projectId || !form.name.trim() || !form.parts.length} onClick={() => { setCreate(false); setReview("create"); }}>Revisar</Button></>}>
        <div className="flex flex-col gap-4">
          <Field label="Proyecto de partida"><Select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value, name: form.name || projects.find((p) => p.id === e.target.value)?.name || "" })}>
            <option value="" disabled>Elige un proyecto</option>
            {live.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select></Field>
          <Field label="Nombre"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Largometraje estándar" /></Field>
          <Field label="Descripción"><Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <div className="space-y-1.5">{TEMPLATE_PARTS.map((p) => <Checkbox key={p.id} checked={form.parts.includes(p.id)} onChange={(v) => setForm({ ...form, parts: v ? [...form.parts, p.id] : form.parts.filter((x) => x !== p.id) })} label={p.label} hint={p.hint} />)}</div>
          {form.parts.includes("budget") && <Checkbox checked={form.includeAmounts} onChange={(v) => setForm({ ...form, includeAmounts: v })} label="Incluir importes del presupuesto" />}
        </div>
      </Modal>

      <Modal open={applyOpen} onClose={() => setApplyOpen(false)} title={`Aplicar "${t?.name || ""}"`} width="max-w-lg"
        footer={<><Button variant="ghost" onClick={() => setApplyOpen(false)}>Cancelar</Button><Button variant="primary" disabled={!apply.projectId || !apply.parts.length} onClick={() => { setApplyOpen(false); setReview("apply"); }}>Revisar</Button></>}>
        <div className="flex flex-col gap-4">
          <Field label="Proyecto"><Select value={apply.projectId} onChange={(e) => setApply({ ...apply, projectId: e.target.value })}>
            <option value="" disabled>Elige un proyecto</option>
            {live.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select></Field>
          <div className="space-y-1.5">{TEMPLATE_PARTS.filter((p) => t?.parts.includes(p.id)).map((p) => <Checkbox key={p.id} checked={apply.parts.includes(p.id)} onChange={(v) => setApply({ ...apply, parts: v ? [...apply.parts, p.id] : apply.parts.filter((x) => x !== p.id) })} label={p.label} hint={p.hint} />)}</div>
          {apply.parts.includes("budget") && <Segmented value={apply.budgetMode} onChange={(v) => setApply({ ...apply, budgetMode: v })} options={[{ value: "merge", label: "Fusionar presupuesto" }, { value: "replace", label: "Reemplazar presupuesto" }]} />}
        </div>
      </Modal>

      {review && (
        <ChangeReview open onClose={() => setReview(null)} labelFor={label}
          title={{ create: "Crear plantilla", update: "Guardar plantilla", delete: "Borrar plantilla", apply: "Aplicar plantilla" }[review]}
          confirmLabel={{ create: "Crear", update: "Guardar", delete: "Borrar", apply: "Aplicar" }[review]}
          simulate={async () => bodies[review](true)}
          apply={({ reason, confirmPhrase }) => bodies[review](false, { reason, confirmPhrase })}
          onDone={() => { toast.success("Hecho"); if (review === "delete") setSel(null); load(); }} />
      )}
    </Page>
  );
}
