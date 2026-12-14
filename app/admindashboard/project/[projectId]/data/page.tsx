"use client";

// ─── Admin · Proyecto · Datos ────────────────────────────────────────────────
// Cualquier colección del proyecto como hoja de cálculo: filtrar, editar en
// la celda, editar en bloque, abrir un documento entero en JSON, crear y
// borrar (a la papelera). Los cambios se acumulan y se aplican juntos por el
// carril seguro: simulación, motivo, contraseña y, si tocan facturas pagadas,
// POs cerradas o pagos, doble confirmación.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { collection, doc, getDocs, limit, query } from "firebase/firestore";
import { FilePlus2, Lock, RotateCcw, Trash2 } from "lucide-react";
import { db } from "@/lib/firebase";
import { Badge, Button, Checkbox, Field, Input, Modal, Page, Select, Spinner, Textarea } from "@/components/ds";
import { adminFetch } from "@/components/admin/ui";
import { ProjectOpsNav } from "@/components/admin/ops/ProjectOpsNav";
import { ChangeReview, type Simulation } from "@/components/admin/ops/ChangeReview";
import { usePathLabel } from "@/components/admin/ops/labels";
import { useAdminLevel } from "@/components/admin/ops/useAdminLevel";
import { DELETE_FIELD, isClosedMoney, isTimeValue, preview, type AdminChange } from "@/lib/admin/changes";
import { plainDoc } from "@/lib/admin/clientJson";
import { toast } from "@/lib/toast";

const COLLECTIONS: { id: string; label: string }[] = [
  { id: "pos", label: "POs" }, { id: "invoices", label: "Facturas" }, { id: "payments", label: "Pagos" },
  { id: "paymentForecasts", label: "Previsiones de pago" }, { id: "suppliers", label: "Proveedores" },
  { id: "accounts", label: "Cuentas" }, { id: "budgetLines", label: "Cifras de presupuesto" }, { id: "budgetVersions", label: "Versiones de presupuesto" },
  { id: "members", label: "Miembros" }, { id: "crew", label: "Equipo (crew)" }, { id: "cardExpenses", label: "Gastos de tarjeta" },
  { id: "transferExpenses", label: "Gastos por transferencia" }, { id: "cashMovements", label: "Movimientos de caja" },
  { id: "manualEntries", label: "Apuntes manuales" }, { id: "calendarEvents", label: "Calendario" }, { id: "horario", label: "Horarios" },
  { id: "config", label: "Configuración" }, { id: "teamConfig", label: "Configuración de Equipo" }, { id: "counters", label: "Contadores" },
  { id: "adminChanges", label: "Avisos de cambios (solo lectura)" },
];
const READ_ONLY = new Set(["adminChanges", "budgetVersions"]);
// Columnas que se enseñan primero si existen.
const PREFERRED = ["number", "code", "name", "displayName", "fiscalName", "description", "status", "approvalStatus", "department", "supplierName", "baseAmount", "totalAmount", "amount", "budgeted", "role", "email", "firstName", "lastName1", "createdAt"];

type Row = { id: string; path: string; data: Record<string, unknown> };
type Kind = "string" | "number" | "boolean" | "json";
const kindOf = (v: unknown): Kind => (typeof v === "number" ? "number" : typeof v === "boolean" ? "boolean" : typeof v === "string" || v === null || v === undefined ? "string" : "json");

function parseValue(text: string, kind: Kind): unknown {
  if (kind === "number") { const n = Number(text.replace(",", ".")); if (!Number.isFinite(n)) throw new Error("No es un número"); return n; }
  if (kind === "boolean") return text === "true";
  if (kind === "json") return JSON.parse(text);
  return text;
}

export default function AdminProjectData() {
  const { projectId } = useParams<{ projectId: string }>();
  const params = useSearchParams();
  const label = usePathLabel();
  const { can } = useAdminLevel();
  const [col, setCol] = useState(params.get("c") || "pos");
  const [sub, setSub] = useState<string>(""); // cuenta para ver sus subcuentas
  const [rows, setRows] = useState<Row[] | null>(null);
  const [search, setSearch] = useState("");
  const [cols, setCols] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [edits, setEdits] = useState<Record<string, AdminChange>>({});
  const [cell, setCell] = useState<{ path: string; field: string; text: string; kind: Kind } | null>(null);
  const [open, setOpen] = useState<{ path: string; text: string; isNew?: boolean } | null>(null);
  const [bulk, setBulk] = useState<{ field: string; text: string; kind: Kind } | null>(null);
  const [review, setReview] = useState(false);
  const [jsonErr, setJsonErr] = useState("");

  const colPath = sub ? `projects/${projectId}/accounts/${sub}/subaccounts` : `projects/${projectId}/${col}`;
  const load = useCallback(async () => {
    setRows(null); setSelected(new Set());
    const snap = await getDocs(query(collection(db, colPath), limit(1000))).catch((e) => { toast.error(e); return null; });
    const list = (snap?.docs || []).map((d) => ({ id: d.id, path: d.ref.path, data: plainDoc(d.data()) || {} }));
    setRows(list);
    const counts = new Map<string, number>();
    list.forEach((r) => Object.keys(r.data).forEach((k) => counts.set(k, (counts.get(k) || 0) + 1)));
    const keys = [...counts.keys()];
    const pref = PREFERRED.filter((k) => counts.has(k));
    const rest = keys.filter((k) => !pref.includes(k)).sort((a, b) => (counts.get(b) || 0) - (counts.get(a) || 0));
    setCols([...pref, ...rest].slice(0, 8));
  }, [colPath]);
  useEffect(() => { load(); }, [load]);

  const allKeys = useMemo(() => [...new Set((rows || []).flatMap((r) => Object.keys(r.data)))].sort(), [rows]);
  // Valor que se ve: el de la edición pendiente si la hay.
  const effective = useCallback((r: Row): Record<string, unknown> | null => {
    const e = edits[r.path];
    if (!e) return r.data;
    if (e.kind === "delete") return null;
    if (e.kind === "set") return e.data || {};
    const out = { ...r.data };
    for (const [k, v] of Object.entries(e.data || {})) { if (v && typeof v === "object" && "__delete" in (v as object)) delete out[k]; else out[k] = v; }
    return out;
  }, [edits]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = [...(rows || []), ...Object.values(edits).filter((e) => e.kind === "set" && !(rows || []).some((r) => r.path === e.path) && e.path.startsWith(colPath + "/")).map((e) => ({ id: e.path.split("/").pop()!, path: e.path, data: {} as Record<string, unknown> }))];
    return list.filter((r) => !q || r.id.toLowerCase().includes(q) || JSON.stringify(effective(r) || {}).toLowerCase().includes(q));
  }, [rows, search, effective, edits, colPath]);

  const stage = (path: string, patch: Record<string, unknown>) => setEdits((cur) => {
    const prev = cur[path];
    if (prev?.kind === "set") return { ...cur, [path]: { ...prev, data: { ...prev.data, ...patch } } };
    if (prev?.kind === "delete") return cur;
    return { ...cur, [path]: { kind: "merge", path, data: { ...(prev?.data || {}), ...patch } } };
  });
  const readOnly = READ_ONLY.has(col) || !can("write");
  const pending = Object.values(edits);
  const closedCount = pending.filter((e) => isClosedMoney(e.path, (rows || []).find((r) => r.path === e.path)?.data || null)).length;

  const saveCell = () => {
    if (!cell) return;
    try { stage(cell.path, { [cell.field]: parseValue(cell.text, cell.kind) }); setCell(null); }
    catch (e) { toast.error((e as Error).message || "Valor no válido"); }
  };
  const fmt = (v: unknown) => (v === undefined ? "" : isTimeValue(v) ? new Date(v.__time).toLocaleDateString("es-ES") : typeof v === "number" ? v.toLocaleString("es-ES", { maximumFractionDigits: 2 }) : preview(v, 60));

  return (
    <Page width="max-w-none">
      <ProjectOpsNav projectId={projectId} actions={!readOnly && <>
        {pending.length > 0 && <Button variant="ghost" onClick={() => setEdits({})}><RotateCcw size={13} /> Descartar</Button>}
        <Button variant="primary" disabled={!pending.length} onClick={() => setReview(true)}>Revisar cambios {pending.length ? `(${pending.length})` : ""}</Button>
      </>} />

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="w-60"><Select value={col} onChange={(e) => { setCol(e.target.value); setSub(""); setSearch(""); }}>{COLLECTIONS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select></div>
        {col === "accounts" && rows && !sub && <span className="text-xs text-slate-500">Abre una cuenta (su código) para ver sus subcuentas</span>}
        {sub && <Button size="sm" variant="ghost" onClick={() => setSub("")}>← Cuentas</Button>}
        <Input className="w-56" placeholder="Buscar en cualquier campo" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="w-56"><Select value="" onChange={(e) => { const k = e.target.value; if (k) setCols(cols.includes(k) ? cols.filter((x) => x !== k) : [...cols, k]); }}>
          <option value="" disabled>Columnas ({cols.length})…</option>
          {allKeys.map((k) => <option key={k} value={k}>{cols.includes(k) ? "✓ " : ""}{k}</option>)}
        </Select></div>
        {!readOnly && <Button size="sm" onClick={() => { const id = doc(collection(db, colPath)).id; setOpen({ path: `${colPath}/${id}`, text: "{\n  \n}", isNew: true }); }}><FilePlus2 size={13} /> Nuevo</Button>}
        {!readOnly && selected.size > 0 && (
          <>
            <Badge tone="info">{selected.size} seleccionados</Badge>
            <Button size="sm" onClick={() => setBulk({ field: cols[0] || "", text: "", kind: "string" })}>Editar en bloque</Button>
            {can("delete") && <Button size="sm" variant="danger" onClick={() => { setEdits((cur) => { const n = { ...cur }; selected.forEach((p) => { n[p] = { kind: "delete", path: p }; }); return n; }); setSelected(new Set()); }}><Trash2 size={13} /> Borrar</Button>}
          </>
        )}
        {closedCount > 0 && <Badge tone="danger">{closedCount} con dinero cerrado: pedirá doble confirmación</Badge>}
      </div>

      <div className="mt-3 overflow-auto rounded-lg border border-slate-200" style={{ maxHeight: "calc(100vh - 260px)" }}>
        {!rows ? <div className="p-6"><Spinner /></div> : (
          <table className="w-full text-[12.5px]">
            <thead className="sticky top-0 z-10 bg-[#F7F7F8] text-left text-[11.5px] text-slate-500">
              <tr>
                {!readOnly && <th className="w-8 px-2 py-1.5"><input type="checkbox" checked={shown.length > 0 && shown.every((r) => selected.has(r.path))} onChange={(e) => setSelected(e.target.checked ? new Set(shown.map((r) => r.path)) : new Set())} /></th>}
                <th className="px-2 py-1.5 font-normal">ID</th>
                {cols.map((c) => <th key={c} className="whitespace-nowrap px-2 py-1.5 font-mono font-normal">{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={cols.length + 2} className="px-3 py-8 text-center text-slate-400">Sin documentos</td></tr>}
              {shown.slice(0, 500).map((r) => {
                const eff = effective(r);
                const e = edits[r.path];
                const closed = isClosedMoney(r.path, r.data);
                return (
                  <tr key={r.path} className={`border-t border-slate-100 ${e?.kind === "delete" ? "bg-red-50 line-through decoration-red-300" : e ? "bg-amber-50/60" : "hover:bg-[#FAFAFA]"}`}>
                    {!readOnly && <td className="px-2 py-1"><input type="checkbox" checked={selected.has(r.path)} onChange={(ev) => setSelected((s) => { const n = new Set(s); if (ev.target.checked) n.add(r.path); else n.delete(r.path); return n; })} /></td>}
                    <td className="whitespace-nowrap px-2 py-1">
                      <button className="font-mono text-[11px] text-blue-700 hover:underline" onClick={() => setOpen({ path: r.path, text: JSON.stringify(eff || r.data, null, 2) })}>{r.id.slice(0, 10)}</button>
                      {closed && <span className="ml-1 inline-block align-middle text-red-600" title={closed}><Lock size={11} /></span>}
                      {col === "accounts" && !sub && <button className="ml-2 text-[11px] text-slate-500 hover:text-slate-900" onClick={() => setSub(r.id)}>subcuentas →</button>}
                    </td>
                    {cols.map((c) => {
                      const v = eff?.[c];
                      const changed = e?.kind !== "delete" && e?.data && c in e.data;
                      return (
                        <td key={c} className={`max-w-[240px] truncate px-2 py-1 ${changed ? "font-medium text-amber-900" : "text-slate-800"} ${readOnly ? "" : "cursor-text"}`}
                          onDoubleClick={() => !readOnly && e?.kind !== "delete" && setCell({ path: r.path, field: c, kind: kindOf(r.data[c]), text: kindOf(r.data[c]) === "json" ? JSON.stringify(v ?? null, null, 2) : v === undefined || v === null ? "" : String(v) })}>
                          {fmt(v)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">{rows ? `${shown.length} de ${rows.length} documentos${rows.length >= 1000 ? " (se muestran los 1.000 primeros)" : ""}.` : ""} Doble clic en una celda para editarla. Los cambios no se guardan hasta revisarlos.</p>

      {/* Editar una celda */}
      <Modal open={!!cell} onClose={() => setCell(null)} title={cell ? `${cell.field}` : ""} width="max-w-lg"
        footer={<><Button variant="ghost" onClick={() => setCell(null)}>Cancelar</Button>
          {cell && <Button variant="ghost" onClick={() => { stage(cell.path, { [cell.field]: DELETE_FIELD }); setCell(null); }}>Quitar campo</Button>}
          <Button variant="primary" onClick={saveCell}>Aplicar</Button></>}>
        {cell && (
          <div className="flex flex-col gap-3">
            <p className="font-mono text-[11px] text-slate-500">{label(cell.path)}</p>
            <Field label="Tipo"><Select value={cell.kind} onChange={(e) => setCell({ ...cell, kind: e.target.value as Kind })}>
              <option value="string">Texto</option><option value="number">Número</option><option value="boolean">Sí / No</option><option value="json">JSON</option>
            </Select></Field>
            {cell.kind === "boolean" ? <Select value={cell.text === "true" ? "true" : "false"} onChange={(e) => setCell({ ...cell, text: e.target.value })}><option value="true">Sí (true)</option><option value="false">No (false)</option></Select>
              : cell.kind === "json" ? <Textarea rows={10} className="font-mono text-[12px]" value={cell.text} onChange={(e) => setCell({ ...cell, text: e.target.value })} />
              : <Input autoFocus value={cell.text} onChange={(e) => setCell({ ...cell, text: e.target.value })} onKeyDown={(e) => e.key === "Enter" && saveCell()} />}
          </div>
        )}
      </Modal>

      {/* Documento entero */}
      <Modal open={!!open} onClose={() => { setOpen(null); setJsonErr(""); }} title={open?.isNew ? "Nuevo documento" : "Documento"} width="max-w-2xl"
        footer={<><Button variant="ghost" onClick={() => { setOpen(null); setJsonErr(""); }}>Cerrar</Button>
          {!readOnly && open && <Button variant="primary" onClick={() => {
            try {
              const data = JSON.parse(open.text);
              if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Tiene que ser un objeto { … }");
              setEdits((cur) => ({ ...cur, [open.path]: { kind: "set", path: open.path, data } }));
              setOpen(null); setJsonErr("");
            } catch (e) { setJsonErr((e as Error).message); }
          }}>Aplicar</Button>}</>}>
        {open && (
          <div className="flex flex-col gap-2">
            <p className="font-mono text-[11px] text-slate-500">{open.path}</p>
            <Textarea rows={22} className="font-mono text-[11.5px]" value={open.text} onChange={(e) => setOpen({ ...open, text: e.target.value })} readOnly={readOnly} />
            {jsonErr && <p className="text-xs text-red-700">{jsonErr}</p>}
            <p className="text-xs text-slate-500">Las fechas van como {"{ \"__time\": \"2026-01-31T00:00:00.000Z\" }"} y la hora del servidor como {"{ \"__now\": true }"}.</p>
          </div>
        )}
      </Modal>

      {/* Edición en bloque */}
      <Modal open={!!bulk} onClose={() => setBulk(null)} title={`Editar ${selected.size} documentos`} width="max-w-lg"
        footer={<><Button variant="ghost" onClick={() => setBulk(null)}>Cancelar</Button><Button variant="primary" disabled={!bulk?.field} onClick={() => {
          if (!bulk) return;
          try { const v = parseValue(bulk.text, bulk.kind); selected.forEach((p) => stage(p, { [bulk.field]: v })); setBulk(null); setSelected(new Set()); }
          catch (e) { toast.error((e as Error).message || "Valor no válido"); }
        }}>Aplicar a todos</Button></>}>
        {bulk && (
          <div className="flex flex-col gap-3">
            <Field label="Campo"><Input value={bulk.field} onChange={(e) => setBulk({ ...bulk, field: e.target.value.trim() })} list="admin-fields" placeholder="status" /></Field>
            <datalist id="admin-fields">{allKeys.map((k) => <option key={k} value={k} />)}</datalist>
            <Field label="Tipo"><Select value={bulk.kind} onChange={(e) => setBulk({ ...bulk, kind: e.target.value as Kind })}><option value="string">Texto</option><option value="number">Número</option><option value="boolean">Sí / No</option><option value="json">JSON</option></Select></Field>
            {bulk.kind === "boolean"
              ? <Select value={bulk.text || "false"} onChange={(e) => setBulk({ ...bulk, text: e.target.value })}><option value="true">Sí (true)</option><option value="false">No (false)</option></Select>
              : <Field label="Valor"><Input value={bulk.text} onChange={(e) => setBulk({ ...bulk, text: e.target.value })} /></Field>}
          </div>
        )}
      </Modal>

      <ChangeReview open={review} onClose={() => setReview(false)} title="Aplicar cambios" labelFor={label}
        simulate={async () => adminFetch<Simulation>("/api/admin/changes", { changes: pending, dryRun: true })}
        apply={({ reason, confirmPhrase }) => adminFetch("/api/admin/changes", { changes: pending, dryRun: false, reason, confirmPhrase, action: "doc_edit", summary: `${label(`projects/${projectId}`)} · ${COLLECTIONS.find((c) => c.id === col)?.label || col}: ${pending.length} documentos` })}
        onDone={() => { toast.success("Cambios aplicados"); setEdits({}); load(); }} />
    </Page>
  );
}
