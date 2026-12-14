"use client";

// ─── Importador de presupuestos ──────────────────────────────────────────────
// Archivo → hoja → mapeo de columnas → vista previa con avisos → modo →
// simulación en el servidor → aplicar. Se usa en la ficha del proyecto, en
// Importar y en el asistente de alta (allí solo prepara las cuentas).

import { useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, FileSpreadsheet, Info, Upload, XCircle } from "lucide-react";
import { Badge, Button, Field, Input, Segmented, Select } from "@/components/ds";
import { adminFetch } from "@/components/admin/ui";
import { ChangeReview, type Simulation, type PreviewItem } from "./ChangeReview";
import { usePathLabel } from "./labels";
import { readSheetFile, cellText, type Sheet } from "@/lib/admin/sheet";
import { COLUMN_ROLE_LABEL, guessMapping, parseBudget, type ColumnRole, type ImportAccount, type Mapping } from "@/lib/admin/budgetImport";
import { toast } from "@/lib/toast";

const ROLES: ColumnRole[] = ["ignore", "code", "account", "subaccount", "description", "amount", "quantity", "units", "price"];
const eur = (n: number) => n.toLocaleString("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });

type Mode = "replace" | "merge" | "version";
const MODE_HINT: Record<Mode, string> = {
  merge: "Añade lo nuevo y actualiza importes y nombres. No borra nada.",
  replace: "El presupuesto queda exactamente como el archivo. Lo que sobra se borra, salvo subcuentas con gasto imputado.",
  version: "Solo guarda el archivo como versión para compararla. No toca el presupuesto.",
};

interface Stats { accountsNew: number; accountsUpdated: number; accountsRemoved: number; subsNew: number; subsUpdated: number; subsMoved: number; subsRemoved: number; subsKept: number; totalBefore: number; totalAfter: number }

export function BudgetImporter({ projectId, hasBudget, onApplied, onParsed }: {
  projectId?: string;
  /** El proyecto ya tiene presupuesto (cambia el modo por defecto). */
  hasBudget?: boolean;
  onApplied?: () => void;
  /** Modo asistente: devuelve las cuentas en vez de aplicar. */
  onParsed?: (accounts: ImportAccount[] | null, fileName: string) => void;
}) {
  const label = usePathLabel();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [mode, setMode] = useState<Mode>(hasBudget ? "merge" : "replace");
  const [versionName, setVersionName] = useState("");
  const [review, setReview] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [readError, setReadError] = useState("");

  const rows = useMemo(() => sheets?.[sheetIdx]?.rows || [], [sheets, sheetIdx]);
  const parsed = useMemo(() => (mapping && rows.length ? parseBudget(rows, mapping) : null), [rows, mapping]);
  const errors = parsed?.issues.filter((i) => i.level === "error") || [];
  const width = Math.min(14, Math.max(0, ...rows.slice(0, 60).map((r) => r.length)));

  const pickFile = async (f: File) => {
    setReadError(""); setSheets(null); setMapping(null);
    try {
      const all = readSheetFile(f.name, new Uint8Array(await f.arrayBuffer()));
      if (!all.length) throw new Error("El archivo no tiene hojas con datos");
      // La hoja con más filas con importe suele ser el detalle.
      const best = all.map((s, i) => ({ i, n: s.rows.filter((r) => r.some((c) => typeof c === "number")).length })).sort((a, b) => b.n - a.n)[0].i;
      setFileName(f.name); setSheets(all); setSheetIdx(best); setMapping(guessMapping(all[best].rows));
      setVersionName(f.name.replace(/\.[^.]+$/, ""));
      onParsed?.(null, f.name);
    } catch (e) {
      setReadError((e as Error).message || "No se pudo leer el archivo");
    }
  };

  const setRole = (i: number, role: ColumnRole) => setMapping((m) => {
    if (!m) return m;
    const columns = [...m.columns];
    while (columns.length <= i) columns.push("ignore");
    // Un papel por columna (salvo "No usar").
    if (role !== "ignore") columns.forEach((r, j) => { if (r === role && j !== i) columns[j] = "ignore"; });
    columns[i] = role;
    return { ...m, columns };
  });

  const body = (dryRun: boolean, extra: Record<string, unknown> = {}) => ({
    projectId, action: "import", mode, accounts: parsed?.accounts, versionName, fileName, dryRun, ...extra,
  });

  const simulate = async (): Promise<Simulation> => {
    const r = await adminFetch<{ previews: PreviewItem[]; needsDoubleConfirm: string[]; warnings: string[]; stats: Stats }>("/api/admin/budget", body(true));
    const s = r.stats;
    return {
      previews: r.previews, needsDoubleConfirm: r.needsDoubleConfirm, warnings: r.warnings,
      summary: (
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-md bg-[#F7F7F8] px-3 py-2.5 text-[13px] sm:grid-cols-4">
          <span>Total antes <b className="tabular-nums">{eur(s.totalBefore)}</b></span>
          <span>Total después <b className="tabular-nums">{eur(s.totalAfter)}</b></span>
          <span>Cuentas nuevas <b>{s.accountsNew}</b></span>
          <span>Cuentas que se borran <b>{s.accountsRemoved}</b></span>
          <span>Subcuentas nuevas <b>{s.subsNew}</b></span>
          <span>Subcuentas que cambian <b>{s.subsUpdated + s.subsMoved}</b></span>
          <span>Subcuentas que se borran <b>{s.subsRemoved}</b></span>
          <span>Se mantienen por gasto <b>{s.subsKept}</b></span>
        </div>
      ),
    };
  };

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Archivo */}
      <div className="flex flex-wrap items-center gap-3">
        <input ref={fileRef} type="file" accept=".xlsx,.csv,.tsv,.txt,.xls" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) pickFile(f); e.target.value = ""; }} />
        <Button onClick={() => fileRef.current?.click()}><Upload size={14} /> {fileName ? "Cambiar archivo" : "Elegir archivo"}</Button>
        {fileName && <span className="flex items-center gap-1.5 text-[13px] text-slate-700"><FileSpreadsheet size={14} className="text-slate-400" /> {fileName}</span>}
        {!fileName && <span className="text-xs text-slate-500">Excel (.xlsx) o CSV, con el formato que tenga la producción.</span>}
        {sheets && sheets.length > 1 && (
          <div className="w-56"><Select value={String(sheetIdx)} onChange={(e) => { const i = Number(e.target.value); setSheetIdx(i); setMapping(guessMapping(sheets[i].rows)); }}>
            {sheets.map((s, i) => <option key={i} value={i}>{s.name} ({s.rows.length} filas)</option>)}
          </Select></div>
        )}
      </div>
      {readError && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">{readError}</p>}

      {/* 2. Mapeo */}
      {mapping && rows.length > 0 && (
        <div>
          <div className="mb-2 flex flex-wrap items-end gap-3">
            <Field label="Fila de cabecera"><Input className="w-24" type="number" min={0} value={mapping.headerRow + 1} onChange={(e) => setMapping({ ...mapping, headerRow: Math.max(-1, Number(e.target.value) - 1) })} /></Field>
            <Field label="Dígitos de cuenta" hint="Solo si los códigos no llevan puntos ni guiones (010101)"><Input className="w-24" type="number" min={1} max={6} value={mapping.accountDigits} onChange={(e) => setMapping({ ...mapping, accountDigits: Math.max(1, Math.min(6, Number(e.target.value) || 2)) })} /></Field>
            <p className="pb-1.5 text-xs text-slate-500">Revisa qué es cada columna. La propuesta sale de la cabecera del archivo.</p>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="bg-[#F7F7F8]">
                  <th className="w-10 px-2 py-1.5 text-left font-normal text-slate-400">Fila</th>
                  {Array.from({ length: width }, (_, i) => (
                    <th key={i} className="min-w-[120px] px-1.5 py-1.5 text-left font-normal">
                      <Select value={mapping.columns[i] || "ignore"} onChange={(e) => setRole(i, e.target.value as ColumnRole)}>
                        {ROLES.map((r) => <option key={r} value={r}>{COLUMN_ROLE_LABEL[r]}</option>)}
                      </Select>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(Math.max(0, mapping.headerRow), Math.max(0, mapping.headerRow) + 12).map((r, k) => {
                  const ri = Math.max(0, mapping.headerRow) + k;
                  const isHeader = ri === mapping.headerRow;
                  return (
                    <tr key={ri} className={`border-t border-slate-100 ${isHeader ? "bg-blue-50/50 font-medium" : ""}`}>
                      <td className="px-2 py-1 tabular-nums text-slate-400">{ri + 1}</td>
                      {Array.from({ length: width }, (_, i) => (
                        <td key={i} className={`max-w-[220px] truncate px-2 py-1 ${mapping.columns[i] && mapping.columns[i] !== "ignore" ? "text-slate-900" : "text-slate-400"}`}>{cellText(r[i])}</td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. Vista previa */}
      {parsed && (
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]">
            <Badge>{parsed.accounts.length} cuentas</Badge>
            <Badge>{parsed.subCount} subcuentas</Badge>
            <Badge tone="info">Total {eur(parsed.total)}</Badge>
            {parsed.skippedRows > 0 && <span className="text-xs text-slate-500">{parsed.skippedRows} filas de total o sin código no se importan</span>}
          </div>
          {parsed.issues.length > 0 && (
            <ul className="mb-3 max-h-40 space-y-1 overflow-y-auto rounded-md border border-slate-200 px-3 py-2 text-xs">
              {parsed.issues.map((i, k) => (
                <li key={k} className={`flex items-start gap-1.5 ${i.level === "error" ? "text-red-700" : i.level === "warning" ? "text-amber-800" : "text-slate-500"}`}>
                  {i.level === "error" ? <XCircle size={13} className="mt-0.5 flex-shrink-0" /> : i.level === "warning" ? <AlertTriangle size={13} className="mt-0.5 flex-shrink-0" /> : <Info size={13} className="mt-0.5 flex-shrink-0" />}
                  {i.message}
                </li>
              ))}
            </ul>
          )}
          <div className="max-h-[340px] overflow-y-auto rounded-lg border border-slate-200 text-[13px]">
            {parsed.accounts.map((a) => {
              const isOpen = open.has(a.code);
              const sum = a.subs.reduce((t, s) => t + s.budgeted, 0);
              return (
                <div key={a.code} className="border-b border-slate-100 last:border-0">
                  <button className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#FAFAFA]" onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(a.code)) n.delete(a.code); else n.add(a.code); return n; })}>
                    {isOpen ? <ChevronDown size={13} className="text-slate-400" /> : <ChevronRight size={13} className="text-slate-400" />}
                    <span className="w-24 flex-shrink-0 font-mono text-xs text-slate-500">{a.code}</span>
                    <span className="truncate font-medium text-slate-900">{a.description}</span>
                    {a.synthetic && <Badge tone="warning">Sin fila propia</Badge>}
                    <span className="ml-auto tabular-nums text-slate-700">{eur(sum)}</span>
                    <span className="w-10 text-right text-xs text-slate-400">{a.subs.length}</span>
                  </button>
                  {isOpen && a.subs.map((s) => (
                    <div key={s.code} className="flex items-center gap-2 py-1 pl-9 pr-3 text-[12.5px]">
                      <span className="w-28 flex-shrink-0 font-mono text-[11px] text-slate-500">{s.code}</span>
                      <span className="truncate text-slate-700">{s.description}</span>
                      <span className="ml-auto tabular-nums text-slate-700">{eur(s.budgeted)}</span>
                      <span className="w-10" />
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. Modo y aplicar */}
      {parsed && !onParsed && projectId && (
        <div className="flex flex-col gap-3 rounded-lg border border-slate-200 p-4">
          <Segmented value={mode} onChange={setMode} options={[
            { value: "merge", label: "Fusionar" }, { value: "replace", label: "Reemplazar" }, { value: "version", label: "Solo versión" },
          ]} />
          <p className="text-xs text-slate-600">{MODE_HINT[mode]} Antes de cambiar nada se guarda una foto del presupuesto actual como versión.</p>
          <Field label="Nombre de la versión"><Input value={versionName} onChange={(e) => setVersionName(e.target.value)} placeholder="Presupuesto aprobado" /></Field>
          <div><Button variant="primary" disabled={!!errors.length || !parsed.subCount} onClick={() => setReview(true)}>Revisar e importar</Button>
            {!!errors.length && <span className="ml-3 text-xs text-red-700">Corrige los errores antes de importar</span>}</div>
        </div>
      )}
      {parsed && onParsed && (
        <div><Button variant="primary" disabled={!!errors.length || !parsed.subCount} onClick={() => { onParsed(parsed.accounts, fileName); toast.success(`Presupuesto listo: ${parsed.subCount} subcuentas`); }}>Usar este presupuesto</Button></div>
      )}

      {projectId && (
        <ChangeReview
          open={review}
          onClose={() => setReview(false)}
          title="Importar presupuesto"
          confirmLabel={mode === "version" ? "Guardar versión" : "Importar"}
          labelFor={label}
          simulate={simulate}
          apply={({ reason, confirmPhrase }) => adminFetch("/api/admin/budget", body(false, { reason, confirmPhrase }))}
          onDone={() => { toast.success(mode === "version" ? "Versión guardada" : "Presupuesto importado"); onApplied?.(); }}
          reasonPlaceholder="Presupuesto aprobado por la productora, versión de rodaje…"
        />
      )}
    </div>
  );
}
