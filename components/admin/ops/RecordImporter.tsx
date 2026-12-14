"use client";

// Importar proveedores o equipo a un proyecto desde Excel o CSV.

import { useMemo, useRef, useState } from "react";
import { AlertTriangle, FileSpreadsheet, Upload, XCircle } from "lucide-react";
import { Badge, Button, Field, Input, Segmented, Select } from "@/components/ds";
import { adminFetch } from "@/components/admin/ui";
import { ChangeReview, type PreviewItem, type Simulation } from "./ChangeReview";
import { usePathLabel } from "./labels";
import { cellText, readSheetFile, type Sheet } from "@/lib/admin/sheet";
import { FIELDS, guessRecordMapping, parseRecords, type RecordKind, type RecordMapping } from "@/lib/admin/records";
import { toast } from "@/lib/toast";

export function RecordImporter({ projectId, kind, onApplied }: { projectId: string; kind: RecordKind; onApplied?: () => void }) {
  const label = usePathLabel();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [mapping, setMapping] = useState<RecordMapping | null>(null);
  const [mode, setMode] = useState<"add" | "upsert">("upsert");
  const [review, setReview] = useState(false);
  const [readError, setReadError] = useState("");
  const rows = useMemo(() => sheets?.[sheetIdx]?.rows || [], [sheets, sheetIdx]);
  const parsed = useMemo(() => (mapping ? parseRecords(kind, rows, mapping) : null), [kind, rows, mapping]);
  const width = Math.min(16, Math.max(0, ...rows.slice(0, 40).map((r) => r.length)));
  const fields = FIELDS[kind];
  const errors = parsed?.issues.filter((i) => i.level === "error" && i.row === 0) || [];

  const pick = async (f: File) => {
    setReadError("");
    try {
      const all = readSheetFile(f.name, new Uint8Array(await f.arrayBuffer()));
      setFileName(f.name); setSheets(all); setSheetIdx(0); setMapping(guessRecordMapping(kind, all[0]?.rows || []));
    } catch (e) { setReadError((e as Error).message); }
  };
  const setCol = (i: number, key: string) => setMapping((m) => {
    if (!m) return m;
    const columns = [...m.columns];
    while (columns.length <= i) columns.push("");
    if (key) columns.forEach((k, j) => { if (k === key && j !== i) columns[j] = ""; });
    columns[i] = key;
    return { ...m, columns };
  });
  const body = (dryRun: boolean, extra: Record<string, unknown> = {}) => ({ projectId, kind, mode, records: parsed?.records, fileName, dryRun, ...extra });
  const simulate = async (): Promise<Simulation> => {
    const r = await adminFetch<{ previews: PreviewItem[]; needsDoubleConfirm: string[]; warnings: string[]; stats: { created: number; updated: number; skipped: number } }>("/api/admin/records", body(true));
    return { ...r, summary: <p className="text-[13px] text-slate-600">{r.stats.created} nuevos · {r.stats.updated} se actualizan · {r.stats.skipped} ya estaban</p> };
  };

  const shownCols = fields.filter((f) => mapping?.columns.includes(f.key));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <input ref={fileRef} type="file" accept=".xlsx,.csv,.tsv,.txt,.xls" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = ""; }} />
        <Button onClick={() => fileRef.current?.click()}><Upload size={14} /> {fileName ? "Cambiar archivo" : "Elegir archivo"}</Button>
        {fileName && <span className="flex items-center gap-1.5 text-[13px] text-slate-700"><FileSpreadsheet size={14} className="text-slate-400" /> {fileName}</span>}
        {sheets && sheets.length > 1 && (
          <div className="w-56"><Select value={String(sheetIdx)} onChange={(e) => { const i = Number(e.target.value); setSheetIdx(i); setMapping(guessRecordMapping(kind, sheets[i].rows)); }}>
            {sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}
          </Select></div>
        )}
      </div>
      {readError && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">{readError}</p>}

      {mapping && rows.length > 0 && (
        <div>
          <Field label="Fila de cabecera"><Input className="w-24" type="number" min={1} value={mapping.headerRow + 1} onChange={(e) => setMapping({ ...mapping, headerRow: Math.max(-1, Number(e.target.value) - 1) })} /></Field>
          <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-[12px]">
              <thead><tr className="bg-[#F7F7F8]">
                {Array.from({ length: width }, (_, i) => (
                  <th key={i} className="min-w-[130px] px-1.5 py-1.5 text-left font-normal">
                    <Select value={mapping.columns[i] || ""} onChange={(e) => setCol(i, e.target.value)}>
                      <option value="">No usar</option>
                      {fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                    </Select>
                  </th>
                ))}
              </tr></thead>
              <tbody>
                {rows.slice(Math.max(0, mapping.headerRow), Math.max(0, mapping.headerRow) + 8).map((r, k) => (
                  <tr key={k} className={`border-t border-slate-100 ${k === 0 && mapping.headerRow >= 0 ? "bg-blue-50/50 font-medium" : ""}`}>
                    {Array.from({ length: width }, (_, i) => <td key={i} className={`max-w-[200px] truncate px-2 py-1 ${mapping.columns[i] ? "text-slate-900" : "text-slate-400"}`}>{cellText(r[i])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {parsed && (
        <div>
          <div className="mb-2 flex items-center gap-2"><Badge>{parsed.records.length} {kind === "crew" ? "personas" : "proveedores"}</Badge></div>
          {parsed.issues.length > 0 && (
            <ul className="mb-3 max-h-36 space-y-1 overflow-y-auto rounded-md border border-slate-200 px-3 py-2 text-xs">
              {parsed.issues.map((i, k) => (
                <li key={k} className={`flex items-start gap-1.5 ${i.level === "error" ? "text-red-700" : "text-amber-800"}`}>
                  {i.level === "error" ? <XCircle size={13} className="mt-0.5 flex-shrink-0" /> : <AlertTriangle size={13} className="mt-0.5 flex-shrink-0" />}{i.message}
                </li>
              ))}
            </ul>
          )}
          {parsed.records.length > 0 && (
            <div className="max-h-[300px] overflow-auto rounded-lg border border-slate-200">
              <table className="w-full text-[12px]">
                <thead className="sticky top-0 bg-[#F7F7F8] text-left text-xs text-slate-500"><tr>{shownCols.map((f) => <th key={f.key} className="px-2 py-1.5 font-normal">{f.label}</th>)}</tr></thead>
                <tbody>{parsed.records.slice(0, 200).map((r, i) => (
                  <tr key={i} className="border-t border-slate-100">{shownCols.map((f) => <td key={f.key} className="max-w-[200px] truncate px-2 py-1 text-slate-800">{String(r[f.key] ?? "")}</td>)}</tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Segmented value={mode} onChange={setMode} options={[{ value: "upsert", label: "Añadir y completar" }, { value: "add", label: "Solo añadir nuevos" }]} />
            <Button variant="primary" disabled={!parsed.records.length || !!errors.length} onClick={() => setReview(true)}>Revisar e importar</Button>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">{kind === "suppliers" ? "Se reconocen por NIF/CIF." : "Se reconocen por email, o por nombre y primer apellido."} Nunca se borra nada.</p>
        </div>
      )}

      <ChangeReview
        open={review}
        onClose={() => setReview(false)}
        title={kind === "crew" ? "Importar equipo" : "Importar proveedores"}
        confirmLabel="Importar"
        labelFor={label}
        simulate={simulate}
        apply={({ reason, confirmPhrase }) => adminFetch("/api/admin/records", body(false, { reason, confirmPhrase }))}
        onDone={() => { toast.success("Importado"); onApplied?.(); }}
      />
    </div>
  );
}
