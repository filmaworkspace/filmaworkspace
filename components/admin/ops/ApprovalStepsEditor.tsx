"use client";

// Editor de pasos de aprobación (POs, facturas o caja) y simulador: "una PO
// de 12.000 € de Arte, ¿quién la aprueba?".

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Badge, Button, Checkbox, IconButton, Input, Select } from "@/components/ds";
import { APPROVER_TYPE_LABEL, buildFlow, stepLabel, type ApprovalStepConfig, type ApproverType, type FlowMember } from "@/lib/approvalFlow";

const ROLES = ["EP", "PM", "Controller", "PC"];

export function ApprovalStepsEditor({ steps, onChange, members, departments }: {
  steps: ApprovalStepConfig[];
  onChange: (s: ApprovalStepConfig[]) => void;
  members: FlowMember[];
  departments: string[];
}) {
  const update = (i: number, patch: Partial<ApprovalStepConfig>) => onChange(steps.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const move = (i: number, d: -1 | 1) => {
    const n = [...steps];
    const j = i + d;
    if (j < 0 || j >= n.length) return;
    [n[i], n[j]] = [n[j], n[i]];
    onChange(n.map((s, k) => ({ ...s, order: k + 1 })));
  };
  const add = () => onChange([...steps, { id: `step-${Date.now()}`, order: steps.length + 1, approverType: "role", roles: ["PM"], requireAll: false }]);
  const remove = (i: number) => onChange(steps.filter((_, j) => j !== i).map((s, k) => ({ ...s, order: k + 1 })));
  const withAccess = members.filter((m) => ["EP", "PM", "Controller", "PC"].includes(m.role || "") || m.permissions?.accounting);

  return (
    <div className="flex flex-col gap-2">
      {steps.length === 0 && <p className="text-[13px] text-slate-500">Sin pasos: todo queda aprobado al crearse.</p>}
      {steps.map((s, i) => (
        <div key={s.id || i} className="rounded-lg border border-slate-200 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-6 text-center text-xs font-medium text-slate-400">{i + 1}</span>
            <div className="w-48"><Select value={s.approverType} onChange={(e) => update(i, { approverType: e.target.value as ApproverType })}>
              {(Object.keys(APPROVER_TYPE_LABEL) as ApproverType[]).map((t) => <option key={t} value={t}>{APPROVER_TYPE_LABEL[t]}</option>)}
            </Select></div>
            {s.approverType === "role" && ROLES.map((r) => (
              <Checkbox key={r} checked={(s.roles || []).includes(r)} onChange={(v) => update(i, { roles: v ? [...(s.roles || []), r] : (s.roles || []).filter((x) => x !== r) })} label={r} />
            ))}
            {(s.approverType === "hod" || s.approverType === "coordinator") && (
              <div className="w-48"><Select value={s.department || ""} onChange={(e) => update(i, { department: e.target.value })}>
                <option value="">Del documento</option>
                {departments.map((d) => <option key={d} value={d}>{d}</option>)}
              </Select></div>
            )}
            <div className="ml-auto flex items-center gap-1">
              <Checkbox checked={!!s.requireAll} onChange={(v) => update(i, { requireAll: v })} label="Todos" />
              <IconButton label="Subir" onClick={() => move(i, -1)}><ArrowUp size={13} /></IconButton>
              <IconButton label="Bajar" onClick={() => move(i, 1)}><ArrowDown size={13} /></IconButton>
              <IconButton label="Quitar paso" onClick={() => remove(i)}><Trash2 size={13} /></IconButton>
            </div>
          </div>
          {s.approverType === "fixed" && (
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 pl-8">
              {withAccess.length === 0 && <span className="text-xs text-amber-700">Nadie del proyecto tiene acceso a contabilidad</span>}
              {withAccess.map((m) => (
                <Checkbox key={m.userId} checked={(s.approvers || []).includes(m.userId)} onChange={(v) => update(i, { approvers: v ? [...(s.approvers || []), m.userId] : (s.approvers || []).filter((x) => x !== m.userId) })} label={m.name || m.email || m.userId} />
              ))}
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2 pl-8 text-[13px]">
            <Checkbox checked={!!s.hasAmountThreshold} onChange={(v) => update(i, { hasAmountThreshold: v, amountCondition: s.amountCondition || "above", amountThreshold: s.amountThreshold || 1000 })} label="Solo según importe" />
            {s.hasAmountThreshold && (
              <>
                <div className="w-36"><Select value={s.amountCondition || "above"} onChange={(e) => update(i, { amountCondition: e.target.value as "above" })}>
                  <option value="above">por encima de</option><option value="below">por debajo de</option><option value="between">entre</option>
                </Select></div>
                <Input className="w-28" type="number" value={s.amountThreshold ?? 0} onChange={(e) => update(i, { amountThreshold: Number(e.target.value) || 0 })} />
                {s.amountCondition === "between" && <><span className="text-slate-500">y</span><Input className="w-28" type="number" value={s.amountThresholdMax ?? 0} onChange={(e) => update(i, { amountThresholdMax: Number(e.target.value) || 0 })} /></>}
                <span className="text-xs text-slate-500">€ de base imponible</span>
              </>
            )}
          </div>
        </div>
      ))}
      <div><Button size="sm" onClick={add}><Plus size={13} /> Añadir paso</Button></div>
    </div>
  );
}

export function ApprovalSimulator({ flows, members, departments }: {
  flows: Record<"poApprovals" | "invoiceApprovals" | "boxApprovals", ApprovalStepConfig[]>;
  members: FlowMember[];
  departments: string[];
}) {
  const [kind, setKind] = useState<"poApprovals" | "invoiceApprovals" | "boxApprovals">("poApprovals");
  const [dept, setDept] = useState(departments[0] || "");
  const [amount, setAmount] = useState(12000);
  const flow = useMemo(() => buildFlow(flows[kind] || [], members, { department: dept, baseAmount: amount }), [flows, kind, members, dept, amount]);
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="text-slate-500">Una</span>
        <div className="w-32"><Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="poApprovals">PO</option><option value="invoiceApprovals">factura</option><option value="boxApprovals">gasto de caja</option>
        </Select></div>
        <span className="text-slate-500">de</span>
        <Input className="w-28" type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value) || 0)} />
        <span className="text-slate-500">€ de</span>
        <div className="w-44"><Select value={dept} onChange={(e) => setDept(e.target.value)}>{departments.map((d) => <option key={d} value={d}>{d}</option>)}</Select></div>
        <span className="text-slate-500">¿quién la aprueba?</span>
      </div>
      <ol className="mt-3 space-y-1.5">
        {flow.steps.length === 0 && <li className="text-[13px] text-slate-500">Sin pasos: queda aprobada al crearse.</li>}
        {flow.steps.map((s, i) => (
          <li key={i} className="flex items-start gap-2 text-[13px]">
            <span className="w-5 text-right text-xs text-slate-400">{i + 1}</span>
            <span className="min-w-0">
              <span className="font-medium text-slate-900">{stepLabel(s, dept)}</span>{s.requireAll && <span className="text-xs text-slate-500"> (todos)</span>}
              {s.status === "skipped"
                ? <span className="ml-2"><Badge>Se omite</Badge> <span className="text-xs text-slate-500">{s.skipReason}</span></span>
                : <span className="ml-2 text-slate-600">{s.approverNames.join(", ")}</span>}
            </span>
          </li>
        ))}
      </ol>
      {flow.complete && flow.steps.length > 0 && <p className="mt-2 text-xs text-amber-700">Todos los pasos se omiten: el documento quedaría aprobado directamente.</p>}
    </div>
  );
}
