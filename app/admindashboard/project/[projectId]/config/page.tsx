"use client";

// ─── Admin · Proyecto · Configuración ────────────────────────────────────────
// Toda la configuración del proyecto en una ficha: fase, módulos,
// departamentos, flujos de aprobación (con simulador), reglas de coste y, en
// Avanzado, cualquier documento de configuración en bruto. Desde aquí también
// se aplica una plantilla, se guarda el proyecto como plantilla y se compara
// con otro proyecto o plantilla. Guardar pasa por el carril seguro.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { collection, doc, getDoc, getDocs, orderBy, query } from "firebase/firestore";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { db } from "@/lib/firebase";
import { Badge, Button, Checkbox, Field, IconButton, Input, Modal, Page, PageLoading, Segmented, Select, Textarea } from "@/components/ds";
import { BlockTitle, PHASES, adminFetch } from "@/components/admin/ui";
import { useAdminData } from "@/components/admin/AdminData";
import { ProjectOpsNav } from "@/components/admin/ops/ProjectOpsNav";
import { ChangeReview, type PreviewItem, type Simulation } from "@/components/admin/ops/ChangeReview";
import { ApprovalSimulator, ApprovalStepsEditor } from "@/components/admin/ops/ApprovalStepsEditor";
import { usePathLabel } from "@/components/admin/ops/labels";
import { useAdminLevel } from "@/components/admin/ops/useAdminLevel";
import { deepEqual, type AdminChange } from "@/lib/admin/changes";
import { plainDoc } from "@/lib/admin/clientJson";
import { compareSetups, TEMPLATE_PARTS, type ProjectSetup, type TemplatePart } from "@/lib/admin/templates";
import { normalizeSettings, type LedgerSettings } from "@/lib/budgetLedger";
import type { ApprovalStepConfig, FlowMember } from "@/lib/approvalFlow";
import { toast } from "@/lib/toast";

type FlowKey = "poApprovals" | "invoiceApprovals" | "boxApprovals";
const FLOW_LABEL: Record<FlowKey, string> = { poApprovals: "POs", invoiceApprovals: "Facturas", boxApprovals: "Caja" };

interface General { phase: string; language: string; modules: { accounting: boolean; team: boolean; sign: boolean }; departments: string[] }
interface Loaded {
  general: General;
  config: Record<string, Record<string, unknown>>;
  teamConfig: Record<string, Record<string, unknown>>;
  members: FlowMember[];
}

export default function AdminProjectConfig() {
  const { projectId } = useParams<{ projectId: string }>();
  const { projects } = useAdminData();
  const { can } = useAdminLevel();
  const label = usePathLabel();
  const [orig, setOrig] = useState<Loaded | null>(null);
  const [general, setGeneral] = useState<General | null>(null);
  const [flows, setFlows] = useState<Record<FlowKey, ApprovalStepConfig[]>>({ poApprovals: [], invoiceApprovals: [], boxApprovals: [] });
  const [cost, setCost] = useState<LedgerSettings>(normalizeSettings(null));
  const [raw, setRaw] = useState<Record<string, string>>({});
  const [rawErr, setRawErr] = useState<Record<string, string>>({});
  const [flowTab, setFlowTab] = useState<FlowKey>("poApprovals");
  const [newDept, setNewDept] = useState("");
  const [review, setReview] = useState(false);
  const [templates, setTemplates] = useState<{ id: string; name: string; parts: TemplatePart[]; data: Record<string, unknown> }[]>([]);
  const [applyOpen, setApplyOpen] = useState(false);
  const [applyT, setApplyT] = useState({ templateId: "", parts: [] as TemplatePart[], budgetMode: "merge" as "merge" | "replace" });
  const [applyReview, setApplyReview] = useState(false);
  const [saveTOpen, setSaveTOpen] = useState(false);
  const [saveT, setSaveT] = useState({ name: "", description: "", parts: TEMPLATE_PARTS.map((p) => p.id) as TemplatePart[], includeAmounts: false });
  const [saveTReview, setSaveTReview] = useState(false);
  const [cmpWith, setCmpWith] = useState("");
  const [cmpRows, setCmpRows] = useState<{ path: string; a: string | null; b: string | null }[] | null>(null);

  const load = useCallback(async () => {
    const base = `projects/${projectId}`;
    const [p, cfg, team, mem, tpl] = await Promise.all([
      getDoc(doc(db, "projects", projectId)), getDocs(collection(db, `${base}/config`)), getDocs(collection(db, `${base}/teamConfig`)),
      getDocs(collection(db, `${base}/members`)), getDocs(query(collection(db, "adminTemplates"), orderBy("name"))).catch(() => null),
    ]);
    const pd = p.data() || {};
    const loaded: Loaded = {
      general: { phase: pd.phase || "Desarrollo", language: pd.language || "es", modules: { accounting: pd.modules?.accounting !== false, team: pd.modules?.team !== false, sign: !!pd.modules?.sign }, departments: pd.departments || [] },
      config: Object.fromEntries(cfg.docs.map((d) => [d.id, plainDoc(d.data()) || {}])),
      teamConfig: Object.fromEntries(team.docs.map((d) => [d.id, plainDoc(d.data()) || {}])),
      members: mem.docs.map((d) => ({ userId: d.id, ...(d.data() as Omit<FlowMember, "userId">) })),
    };
    setOrig(loaded);
    setGeneral(loaded.general);
    const ap = loaded.config.approvals || {};
    setFlows({ poApprovals: (ap.poApprovals as ApprovalStepConfig[]) || [], invoiceApprovals: (ap.invoiceApprovals as ApprovalStepConfig[]) || [], boxApprovals: (ap.boxApprovals as ApprovalStepConfig[]) || [] });
    setCost(normalizeSettings(loaded.config.cost));
    setRaw(Object.fromEntries([...Object.entries(loaded.config).map(([k, v]) => [`config/${k}`, JSON.stringify(v, null, 2)]), ...Object.entries(loaded.teamConfig).map(([k, v]) => [`teamConfig/${k}`, JSON.stringify(v, null, 2)])]));
    setRawErr({});
    setTemplates((tpl?.docs || []).map((d) => ({ id: d.id, name: d.data().name, parts: d.data().parts || [], data: plainDoc(d.data()) || {} })));
  }, [projectId]);
  useEffect(() => { load(); }, [load]);

  // Cambios pendientes respecto a lo guardado.
  const changes = useMemo<AdminChange[]>(() => {
    if (!orig || !general) return [];
    const base = `projects/${projectId}`;
    const out: AdminChange[] = [];
    const pPatch: Record<string, unknown> = {};
    if (general.phase !== orig.general.phase) pPatch.phase = general.phase;
    if (general.language !== orig.general.language) pPatch.language = general.language;
    if (!deepEqual(general.modules, orig.general.modules)) pPatch.modules = general.modules;
    if (!deepEqual(general.departments, orig.general.departments)) pPatch.departments = general.departments;
    if (Object.keys(pPatch).length) out.push({ kind: "merge", path: base, data: pPatch });
    const ap = orig.config.approvals || {};
    const apChanged = (Object.keys(flows) as FlowKey[]).some((k) => !deepEqual(flows[k], (ap[k] as unknown) || []));
    const costChanged = !deepEqual(cost, normalizeSettings(orig.config.cost));
    // Avanzado: documentos editados a mano (si no es el mismo que se edita arriba).
    for (const [key, text] of Object.entries(raw)) {
      const [col, id] = key.split("/");
      const before = col === "config" ? orig.config[id] : orig.teamConfig[id];
      let parsed: unknown;
      try { parsed = JSON.parse(text); } catch { continue; }
      if (deepEqual(parsed, before ?? null)) continue;
      if ((key === "config/approvals" && apChanged) || (key === "config/cost" && costChanged)) continue;
      out.push({ kind: "set", path: `${base}/${key}`, data: parsed as Record<string, unknown> });
    }
    if (apChanged) out.push({ kind: "merge", path: `${base}/config/approvals`, data: { ...flows } });
    if (costChanged) out.push({ kind: "merge", path: `${base}/config/cost`, data: { ...cost } });
    return out;
  }, [orig, general, flows, cost, raw, projectId]);

  const runChanges = (dryRun: boolean, extra: Record<string, unknown> = {}) => adminFetch<{ previews: PreviewItem[]; needsDoubleConfirm: string[] }>("/api/admin/changes", {
    changes, dryRun, action: "config_edit", summary: `${projects.find((p) => p.id === projectId)?.name || projectId} · configuración`, ...extra,
  });

  const runCompare = async (target: string) => {
    setCmpWith(target);
    setCmpRows(null);
    if (!target || !orig) return;
    let other: Partial<ProjectSetup>;
    if (target.startsWith("t:")) {
      const t = templates.find((x) => x.id === target.slice(2));
      other = { project: (t?.data.project as ProjectSetup["project"]) || {}, config: (t?.data.config as ProjectSetup["config"]) || {}, teamConfig: (t?.data.teamConfig as ProjectSetup["teamConfig"]) || {} };
    } else {
      const pid = target.slice(2);
      const [p, cfg, team] = await Promise.all([getDoc(doc(db, "projects", pid)), getDocs(collection(db, `projects/${pid}/config`)), getDocs(collection(db, `projects/${pid}/teamConfig`))]);
      other = {
        project: { modules: p.data()?.modules, departments: p.data()?.departments },
        config: Object.fromEntries(cfg.docs.map((d) => [d.id, plainDoc(d.data()) || {}])),
        teamConfig: Object.fromEntries(team.docs.map((d) => [d.id, plainDoc(d.data()) || {}])),
      };
    }
    const mine: Partial<ProjectSetup> = { project: { modules: orig.general.modules, departments: orig.general.departments }, config: orig.config, teamConfig: orig.teamConfig };
    // Una plantilla solo trae algunas partes: se compara lo que tiene.
    if (target.startsWith("t:")) {
      mine.config = Object.fromEntries(Object.entries(orig.config).filter(([k]) => other.config && k in other.config));
      mine.teamConfig = Object.fromEntries(Object.entries(orig.teamConfig).filter(([k]) => other.teamConfig && k in other.teamConfig));
      if (!other.project?.modules) delete mine.project!.modules;
      if (!other.project?.departments) delete mine.project!.departments;
    }
    setCmpRows(compareSetups(mine, other));
  };

  if (!orig || !general) return <PageLoading />;
  const editable = can("write");
  const flowMembers = orig.members;

  return (
    <Page>
      <ProjectOpsNav projectId={projectId} actions={<>
        {can("write") && <Button onClick={() => { setApplyT({ templateId: templates[0]?.id || "", parts: templates[0]?.parts || [], budgetMode: "merge" }); setApplyOpen(true); }} disabled={!templates.length}>Aplicar plantilla</Button>}
        {can("templates") && <Button onClick={() => { setSaveT({ name: projects.find((p) => p.id === projectId)?.name || "", description: "", parts: TEMPLATE_PARTS.map((p) => p.id), includeAmounts: false }); setSaveTOpen(true); }}>Guardar como plantilla</Button>}
        {editable && <Button variant="primary" disabled={!changes.length || Object.keys(rawErr).length > 0} onClick={() => setReview(true)}>Guardar {changes.length ? `(${changes.length})` : ""}</Button>}
      </>} />

      <div className="mt-6 grid gap-10 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-10">
          <section>
            <BlockTitle>General</BlockTitle>
            <div className="grid gap-4 rounded-lg border border-slate-200 p-4 sm:grid-cols-2">
              <Field label="Fase"><Select value={general.phase} onChange={(e) => setGeneral({ ...general, phase: e.target.value })}>{PHASES.map((p) => <option key={p} value={p}>{p}</option>)}</Select></Field>
              <Field label="Idioma"><Select value={general.language} onChange={(e) => setGeneral({ ...general, language: e.target.value })}><option value="es">Español</option><option value="en">English</option></Select></Field>
              <div className="sm:col-span-2">
                <p className="mb-1.5 text-xs text-slate-500">Módulos activos</p>
                <div className="flex flex-wrap gap-4">
                  <Checkbox checked={general.modules.accounting} onChange={(v) => setGeneral({ ...general, modules: { ...general.modules, accounting: v } })} label="Contabilidad" />
                  <Checkbox checked={general.modules.team} onChange={(v) => setGeneral({ ...general, modules: { ...general.modules, team: v } })} label="Equipo" />
                  <Checkbox checked={general.modules.sign} onChange={(v) => setGeneral({ ...general, modules: { ...general.modules, sign: v } })} label="Filma Sign" />
                </div>
              </div>
            </div>
          </section>

          <section>
            <BlockTitle count={general.departments.length}>Departamentos</BlockTitle>
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap gap-1.5">
                {general.departments.map((d, i) => (
                  <span key={d} className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-[#F7F7F8] py-0.5 pl-2 pr-0.5 text-[12.5px] text-slate-800">
                    {d}
                    <IconButton label="Antes" onClick={() => { if (i === 0) return; const n = [...general.departments]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; setGeneral({ ...general, departments: n }); }}><ArrowUp size={11} /></IconButton>
                    <IconButton label="Después" onClick={() => { if (i === general.departments.length - 1) return; const n = [...general.departments]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; setGeneral({ ...general, departments: n }); }}><ArrowDown size={11} /></IconButton>
                    <IconButton label="Quitar" onClick={() => setGeneral({ ...general, departments: general.departments.filter((x) => x !== d) })}><X size={11} /></IconButton>
                  </span>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <Input className="w-56" placeholder="Nuevo departamento" value={newDept} onChange={(e) => setNewDept(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && newDept.trim() && !general.departments.includes(newDept.trim())) { setGeneral({ ...general, departments: [...general.departments, newDept.trim()] }); setNewDept(""); } }} />
                <Button size="sm" onClick={() => { const v = newDept.trim(); if (v && !general.departments.includes(v)) { setGeneral({ ...general, departments: [...general.departments, v] }); setNewDept(""); } }}><Plus size={13} /> Añadir</Button>
              </div>
              {orig.members.some((m) => m.department && !general.departments.includes(m.department)) && <p className="mt-2 text-xs text-amber-700">Hay miembros en departamentos que no están en la lista.</p>}
            </div>
          </section>

          <section>
            <BlockTitle action={<Segmented value={flowTab} onChange={setFlowTab} options={(Object.keys(FLOW_LABEL) as FlowKey[]).map((k) => ({ value: k, label: `${FLOW_LABEL[k]} (${flows[k].length})` }))} />}>Flujos de aprobación</BlockTitle>
            <ApprovalStepsEditor steps={flows[flowTab]} onChange={(s) => setFlows({ ...flows, [flowTab]: s })} members={flowMembers} departments={general.departments} />
          </section>

          <section>
            <BlockTitle>Reglas de coste</BlockTitle>
            <div className="grid gap-4 rounded-lg border border-slate-200 p-4 sm:grid-cols-2">
              <Field label="Una PO compromete presupuesto"><Select value={cost.poCommitmentTrigger} onChange={(e) => setCost({ ...cost, poCommitmentTrigger: e.target.value as LedgerSettings["poCommitmentTrigger"] })}><option value="on_approve">Al aprobarse</option><option value="on_create">Al crearse</option></Select></Field>
              <Field label="Una factura realiza gasto"><Select value={cost.invoiceActualTrigger} onChange={(e) => setCost({ ...cost, invoiceActualTrigger: e.target.value as LedgerSettings["invoiceActualTrigger"] })}><option value="on_code">Al codificarse</option><option value="on_account">Al contabilizarse</option></Select></Field>
              <Field label="Un gasto de caja realiza gasto"><Select value={cost.boxActualTrigger} onChange={(e) => setCost({ ...cost, boxActualTrigger: e.target.value as LedgerSettings["boxActualTrigger"] })}><option value="on_create">Al crearse</option><option value="on_account">Al contabilizarse</option></Select></Field>
              <div className="pt-6"><Checkbox checked={cost.proformaRealizes} onChange={(v) => setCost({ ...cost, proformaRealizes: v })} label="Las proformas realizan como facturas" /></div>
            </div>
          </section>

          <section>
            <BlockTitle count={Object.keys(raw).length}>Avanzado: documentos de configuración</BlockTitle>
            <p className="mb-2 text-xs text-slate-500">Edición directa en JSON de cada documento. Las fechas van como {"{ \"__time\": \"…\" }"}. Lo que cambies aquí se guarda entero.</p>
            <div className="space-y-2">
              {Object.keys(raw).sort().map((k) => (
                <details key={k} className="rounded-lg border border-slate-200">
                  <summary className="cursor-pointer px-3 py-2 font-mono text-[12px] text-slate-700">{k}{rawErr[k] && <Badge tone="danger">JSON no válido</Badge>}</summary>
                  <Textarea rows={12} className="rounded-none border-0 border-t font-mono text-[11.5px]" value={raw[k]} onChange={(e) => {
                    const v = e.target.value;
                    setRaw({ ...raw, [k]: v });
                    try { const x = JSON.parse(v); if (!x || typeof x !== "object" || Array.isArray(x)) throw new Error(); const { [k]: _, ...rest } = rawErr; void _; setRawErr(rest); }
                    catch { setRawErr({ ...rawErr, [k]: "JSON no válido" }); }
                  }} />
                </details>
              ))}
            </div>
          </section>
        </div>

        <aside className="min-w-0 space-y-10">
          <section>
            <BlockTitle>Simulador de aprobaciones</BlockTitle>
            <ApprovalSimulator flows={flows} members={flowMembers} departments={general.departments.length ? general.departments : ["Producción"]} />
            <p className="mt-1.5 text-xs text-slate-500">Con los flujos tal como están en pantalla (también sin guardar) y las personas del proyecto.</p>
          </section>
          <section>
            <BlockTitle>Comparar con…</BlockTitle>
            <Select value={cmpWith} onChange={(e) => runCompare(e.target.value)}>
              <option value="" disabled>Proyecto o plantilla</option>
              {templates.map((t) => <option key={t.id} value={`t:${t.id}`}>Plantilla · {t.name}</option>)}
              {projects.filter((p) => p.id !== projectId && !p.trashedAt).map((p) => <option key={p.id} value={`p:${p.id}`}>{p.name}</option>)}
            </Select>
            {cmpRows && (
              <div className="mt-2 max-h-[420px] overflow-y-auto rounded-lg border border-slate-200 text-[11.5px]">
                {cmpRows.length === 0 ? <p className="px-3 py-4 text-center text-slate-500">Misma configuración</p> : cmpRows.map((r) => (
                  <div key={r.path} className="border-b border-slate-100 px-3 py-1.5 last:border-0">
                    <p className="font-mono text-slate-500">{r.path}</p>
                    <p className="text-slate-700">Aquí: <span className="text-red-700">{r.a ?? "—"}</span></p>
                    <p className="text-slate-700">Allí: <span className="text-emerald-700">{r.b ?? "—"}</span></p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>

      <ChangeReview open={review} onClose={() => setReview(false)} title="Guardar configuración" labelFor={label}
        simulate={async (): Promise<Simulation> => runChanges(true)}
        apply={({ reason, confirmPhrase }) => runChanges(false, { reason, confirmPhrase })}
        onDone={() => { toast.success("Configuración guardada"); load(); }} />

      <Modal open={applyOpen} onClose={() => setApplyOpen(false)} title="Aplicar plantilla" width="max-w-lg"
        footer={<><Button variant="ghost" onClick={() => setApplyOpen(false)}>Cancelar</Button><Button variant="primary" disabled={!applyT.templateId || !applyT.parts.length} onClick={() => { setApplyOpen(false); setApplyReview(true); }}>Revisar</Button></>}>
        <div className="flex flex-col gap-4">
          <Field label="Plantilla"><Select value={applyT.templateId} onChange={(e) => { const t = templates.find((x) => x.id === e.target.value); setApplyT({ ...applyT, templateId: e.target.value, parts: t?.parts || [] }); }}>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select></Field>
          <div className="space-y-1.5">
            <p className="text-xs text-slate-500">Qué partes se aplican (sustituyen a las del proyecto)</p>
            {TEMPLATE_PARTS.filter((p) => templates.find((t) => t.id === applyT.templateId)?.parts.includes(p.id)).map((p) => (
              <Checkbox key={p.id} checked={applyT.parts.includes(p.id)} onChange={(v) => setApplyT({ ...applyT, parts: v ? [...applyT.parts, p.id] : applyT.parts.filter((x) => x !== p.id) })} label={p.label} hint={p.hint} />
            ))}
          </div>
          {applyT.parts.includes("budget") && <Segmented value={applyT.budgetMode} onChange={(v) => setApplyT({ ...applyT, budgetMode: v })} options={[{ value: "merge", label: "Fusionar presupuesto" }, { value: "replace", label: "Reemplazar presupuesto" }]} />}
        </div>
      </Modal>
      <ChangeReview open={applyReview} onClose={() => setApplyReview(false)} title="Aplicar plantilla" labelFor={label}
        simulate={async () => adminFetch("/api/admin/templates", { action: "apply", projectId, ...applyT, dryRun: true })}
        apply={({ reason, confirmPhrase }) => adminFetch("/api/admin/templates", { action: "apply", projectId, ...applyT, dryRun: false, reason, confirmPhrase })}
        onDone={() => { toast.success("Plantilla aplicada"); load(); }} />

      <Modal open={saveTOpen} onClose={() => setSaveTOpen(false)} title="Guardar como plantilla" width="max-w-lg"
        footer={<><Button variant="ghost" onClick={() => setSaveTOpen(false)}>Cancelar</Button><Button variant="primary" disabled={!saveT.name.trim() || !saveT.parts.length} onClick={() => { setSaveTOpen(false); setSaveTReview(true); }}>Revisar</Button></>}>
        <div className="flex flex-col gap-4">
          <Field label="Nombre"><Input value={saveT.name} onChange={(e) => setSaveT({ ...saveT, name: e.target.value })} placeholder="Serie de 8 capítulos" /></Field>
          <Field label="Descripción"><Textarea rows={2} value={saveT.description} onChange={(e) => setSaveT({ ...saveT, description: e.target.value })} /></Field>
          <div className="space-y-1.5">
            {TEMPLATE_PARTS.map((p) => <Checkbox key={p.id} checked={saveT.parts.includes(p.id)} onChange={(v) => setSaveT({ ...saveT, parts: v ? [...saveT.parts, p.id] : saveT.parts.filter((x) => x !== p.id) })} label={p.label} hint={p.hint} />)}
          </div>
          {saveT.parts.includes("budget") && <Checkbox checked={saveT.includeAmounts} onChange={(v) => setSaveT({ ...saveT, includeAmounts: v })} label="Incluir los importes del presupuesto" hint="Si no, solo cuentas y subcuentas, a 0" />}
          <p className="text-xs text-slate-500">Las personas concretas (aprobadores designados, miembros) no se guardan en la plantilla.</p>
        </div>
      </Modal>
      <ChangeReview open={saveTReview} onClose={() => setSaveTReview(false)} title="Guardar como plantilla" labelFor={label}
        simulate={async () => adminFetch("/api/admin/templates", { action: "fromProject", projectId, ...saveT, dryRun: true })}
        apply={({ reason, confirmPhrase }) => adminFetch("/api/admin/templates", { action: "fromProject", projectId, ...saveT, dryRun: false, reason, confirmPhrase })}
        onDone={() => { toast.success("Plantilla guardada"); load(); }} />
    </Page>
  );
}
