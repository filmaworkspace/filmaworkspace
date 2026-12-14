"use client";

// ─── Admin · Importar ────────────────────────────────────────────────────────
// Presupuesto, proveedores o equipo de un proyecto desde Excel o CSV, con
// mapeo de columnas, validación y simulación antes de escribir nada.

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Field, Page, PageHeader, Select } from "@/components/ds";
import { Pills } from "@/components/admin/ui";
import { useAdminData } from "@/components/admin/AdminData";
import { BudgetImporter } from "@/components/admin/ops/BudgetImporter";
import { RecordImporter } from "@/components/admin/ops/RecordImporter";
import { useAdminLevel } from "@/components/admin/ops/useAdminLevel";

type Kind = "budget" | "suppliers" | "crew";

export default function AdminImport() {
  const params = useSearchParams();
  const { projects } = useAdminData();
  const { can } = useAdminLevel();
  const [projectId, setProjectId] = useState(params.get("project") || "");
  const [kind, setKind] = useState<Kind>((params.get("kind") as Kind) || "budget");
  const [nonce, setNonce] = useState(0);
  const live = useMemo(() => projects.filter((p) => !p.trashedAt).sort((a, b) => a.name.localeCompare(b.name)), [projects]);

  return (
    <Page>
      <PageHeader title="Importar" />
      {!can("import") && <p className="mt-4 rounded-md border border-amber-200 bg-[#FFFBEB] px-3 py-2 text-xs text-amber-900">Puedes preparar y simular, pero importar requiere nivel Operaciones.</p>}
      <div className="mt-6 flex flex-wrap items-end gap-4">
        <Field label="Proyecto">
          <div className="w-80"><Select value={projectId} onChange={(e) => { setProjectId(e.target.value); setNonce((n) => n + 1); }}>
            <option value="" disabled>Elige un proyecto</option>
            {live.map((p) => <option key={p.id} value={p.id}>{p.name}{p.frozen ? " (congelado)" : ""}</option>)}
          </Select></div>
        </Field>
        <Pills value={kind} onChange={(k) => { setKind(k); setNonce((n) => n + 1); }} label="Qué importar" options={[
          { value: "budget", label: "Presupuesto" }, { value: "suppliers", label: "Proveedores" }, { value: "crew", label: "Equipo" },
        ]} />
        {projectId && kind === "budget" && <Link href={`/admindashboard/project/${projectId}/budget`} className="pb-1.5 text-xs text-slate-500 hover:text-slate-900">Versiones del presupuesto →</Link>}
      </div>
      <div className="mt-6">
        {!projectId ? <p className="rounded-lg border border-dashed border-slate-200 px-4 py-10 text-center text-[13px] text-slate-400">Elige el proyecto al que importar.</p>
          : kind === "budget" ? <BudgetImporter key={`b${nonce}`} projectId={projectId} onApplied={() => setNonce((n) => n + 1)} />
          : <RecordImporter key={`r${nonce}`} projectId={projectId} kind={kind} onApplied={() => setNonce((n) => n + 1)} />}
      </div>
    </Page>
  );
}
