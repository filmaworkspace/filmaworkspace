"use client";

// ─── Slate › Presupuesto › Mesa de personal ─────────────────────────────────
// Tablero de trabajo opcional para presupuestar el personal: tarifas, fechas
// (o sin fechas), Seguridad Social con los parámetros de cada año, horas
// extra y los complementos del proyecto. Lo calculado se envía después a las
// cuentas que use este presupuesto con reglas de destino. Se guarda en
// budgetingDrafts/{id}/personnel/main.

import { SlateDate } from "@/components/slate/SlateDate";
import { SlateSelect } from "@/components/slate/SlateSelect";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { collection, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { ArrowLeft, ChevronDown, ChevronRight, FileUp, Lock, LockOpen, Plus, Copy, X } from "lucide-react";
import { db } from "@/lib/firebase";
import { toast } from "@/lib/toast";
import { useUser } from "@/contexts/UserContext";
import { readSheetFile } from "@/lib/admin/sheet";
import { SlateModal, ModalLabel, ModalPrimary } from "@/components/slate/SlateModal";
import { SLATE_PAGE } from "@/components/slate/ui";
import { Checkbox } from "@/components/ds";
import {
  categoriesEnabled, resolveCategories, resolveGlobals, type BudgetingAccount, type BudgetingDetailLine, type BudgetingDraft, type BudgetingGlobal, type BudgetingSubchapter,
} from "@/lib/budgeting";
import {
  DEFAULT_CONCEPTS, DEFAULT_GRUPO_RULES, PARAMS_2026, PHASES, PHASE_LABEL, compareWithApproved, computeAll, conceptsFromLegacyParams, defaultHeader,
  emptyRow, importPersonnelSheets, migrateRow, num, paramsAt, paramsDiff, slimResults, totalsOf,
  type ApprovedSnapshot, type ExtraConcept, type GrupoRule, type PersonnelHeader, type PersonnelParams, type PersonnelRow,
} from "@/lib/slate/personnel";
import { buildSendPlan, defaultRoutes, normalizeRouting, type CategoryOf, type RouteBucket, type RouteRule } from "@/lib/slate/personnelRoutes";
import { applySend, computeSendDiff, pendingCount, type BudgetStructure } from "@/lib/slate/personnelSend";
import PersonnelTable from "@/components/slate/personnel/PersonnelTable";
import PersonnelTimeline from "@/components/slate/personnel/PersonnelTimeline";
import ParamsPanel, { ConceptsEditor, GrupoRulesEditor } from "@/components/slate/personnel/ParamsPanel";
import SendPanel from "@/components/slate/personnel/SendPanel";
import RowPanel from "@/components/slate/personnel/RowPanel";
import { BOX, ExprInput, LABEL, money0, signed0 } from "@/components/slate/personnel/parts";

type Approved = ApprovedSnapshot & { locked: boolean; grupoRules?: GrupoRule[] };
interface LockLog { action: "lock" | "unlock"; scenarioId: string; by: string; byName: string; at: string }
interface PersonnelDoc {
  header: PersonnelHeader;
  rows: PersonnelRow[];
  params: PersonnelParams[];
  /** Complementos del proyecto. */
  concepts: ExtraConcept[];
  /** Tabla del grupo de cotización automático. */
  grupoRules: GrupoRule[];
  /** Reglas de envío al presupuesto (cada una apunta a un concepto de envío). */
  routes: RouteRule[];
  /** Conceptos de envío: partidas del presupuesto y cómo se escriben. */
  buckets: RouteBucket[];
  approved: Record<string, Approved>;
  lockLog: LockLog[];
}

const TABS = [
  { id: "table", label: "Tabla" },
  { id: "timeline", label: "Línea de tiempo" },
  { id: "params", label: "Parámetros" },
  { id: "send", label: "Enviar" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const REAL = "real";
const newId = () => Math.random().toString(36).slice(2, 10);
const clean = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const BTN = "flex h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-700 hover:border-slate-300 disabled:opacity-50";

function freshDoc(year: number, lib: PersonnelParams[]): PersonnelDoc {
  const params = lib.length ? lib.map((p) => ({ ...p })) : [{ ...PARAMS_2026 }];
  return {
    header: defaultHeader(year), rows: [], params, concepts: DEFAULT_CONCEPTS.map((c) => ({ ...c })),
    grupoRules: DEFAULT_GRUPO_RULES.map((r) => ({ ...r })), routes: defaultRoutes().rules, buckets: defaultRoutes().buckets, approved: {}, lockLog: [],
  };
}

export default function PersonalPage() {
  const { draftId } = useParams<{ draftId: string }>();
  const { user } = useUser();
  const [draft, setDraft] = useState<BudgetingDraft | null>(null);
  const [data, setData] = useState<PersonnelDoc | null>(null);
  const [exists, setExists] = useState<boolean | null>(null);
  const [library, setLibrary] = useState<PersonnelParams[]>([]);
  const [tab, setTab] = useState<Tab>("table");
  const [view, setView] = useState<string>(REAL);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [headerOpen, setHeaderOpen] = useState(false);

  // ── Datos ──────────────────────────────────────────────────────────────
  useEffect(() => onSnapshot(doc(db, "budgetingDrafts", draftId), (s) => {
    if (s.exists()) setDraft({ id: s.id, ...s.data() } as BudgetingDraft);
  }), [draftId]);

  const dirtyUntil = useRef(0);
  useEffect(() => onSnapshot(doc(db, `budgetingDrafts/${draftId}/personnel`, "main"), (s) => {
    setExists(s.exists());
    if (!s.exists()) return;
    if (Date.now() < dirtyUntil.current) return;
    const d = s.data() as Partial<PersonnelDoc> & { destinations?: unknown };
    // Documentos de antes: complementos fijos en parámetros y destinos por concepto.
    setData({
      header: d.header || defaultHeader(new Date().getFullYear()),
      rows: (d.rows || []).map(migrateRow),
      params: d.params?.length ? d.params : [{ ...PARAMS_2026 }],
      concepts: d.concepts || conceptsFromLegacyParams(d.params?.[0]),
      grupoRules: d.grupoRules || DEFAULT_GRUPO_RULES.map((r) => ({ ...r })),
      ...(() => { const r = normalizeRouting(d); return { routes: r.rules, buckets: r.buckets }; })(),
      approved: d.approved || {},
      lockLog: d.lockLog || [],
    });
  }), [draftId]);

  useEffect(() => {
    if (!user?.uid) return;
    return onSnapshot(doc(db, `users/${user.uid}/budgetLibrary`, "personnel"), (s) => setLibrary((s.data()?.params as PersonnelParams[]) || []));
  }, [user?.uid]);

  // Estructura del presupuesto (para enviar y para «N cambios sin enviar»).
  const [chapters, setChapters] = useState<BudgetingAccount[]>([]);
  const [subsByChapter, setSubs] = useState<Record<string, BudgetingSubchapter[]>>({});
  const [linesBySub, setLines] = useState<Record<string, BudgetingDetailLine[]>>({});
  useEffect(() => onSnapshot(collection(db, `budgetingDrafts/${draftId}/accounts`), (s) => setChapters(s.docs.map((d) => ({ id: d.id, ...d.data() } as BudgetingAccount)))), [draftId]);
  const chapterKey = chapters.map((c) => c.id).join(",");
  useEffect(() => {
    const un = chapters.map((c) => onSnapshot(collection(db, `budgetingDrafts/${draftId}/accounts/${c.id}/subchapters`), (s) =>
      setSubs((p) => ({ ...p, [c.id]: s.docs.map((d) => ({ id: d.id, ...d.data() } as BudgetingSubchapter)) }))));
    return () => un.forEach((f) => f());
  }, [chapterKey, draftId]); // eslint-disable-line react-hooks/exhaustive-deps
  const subPairs = Object.entries(subsByChapter).flatMap(([cid, subs]) => subs.map((s) => [cid, s.id] as const));
  const subKey = subPairs.map((p) => p[1]).join(",");
  useEffect(() => {
    const un = subPairs.map(([cid, sid]) => onSnapshot(collection(db, `budgetingDrafts/${draftId}/accounts/${cid}/subchapters/${sid}/detailLines`), (s) =>
      setLines((p) => ({ ...p, [sid]: s.docs.map((d) => ({ id: d.id, ...d.data() } as BudgetingDetailLine)) }))));
    return () => un.forEach((f) => f());
  }, [subKey, draftId]); // eslint-disable-line react-hooks/exhaustive-deps
  const structure: BudgetStructure = useMemo(() => ({ chapters, subsByChapter, linesBySub }), [chapters, subsByChapter, linesBySub]);
  // Categoría (ATL, BTL...) de cada capítulo, para las reglas de envío.
  const budgetCategories = useMemo(() => (categoriesEnabled(draft) ? resolveCategories(draft) : []), [draft]);
  const categoryOf: CategoryOf = useMemo(() => {
    const m = new Map(chapters.map((c) => [c.code, c.category]));
    return (code: string) => m.get(code) || null;
  }, [chapters]);

  // ── Guardar ────────────────────────────────────────────────────────────
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<PersonnelDoc | null>(null);
  const flush = useCallback(async () => {
    if (!latest.current) return;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    try {
      await setDoc(doc(db, `budgetingDrafts/${draftId}/personnel`, "main"), { ...clean(latest.current), updatedAt: serverTimestamp() });
    } catch {
      toast.error("No se ha podido guardar la mesa de personal");
    }
  }, [draftId]);
  const save = useCallback((next: PersonnelDoc, now = false) => {
    latest.current = next;
    setData(next);
    dirtyUntil.current = Date.now() + 2500;
    if (timer.current) clearTimeout(timer.current);
    if (now) void flush(); else timer.current = setTimeout(() => void flush(), 700);
  }, [flush]);
  useEffect(() => () => { if (timer.current) void flush(); }, [flush]);

  // ── Escenario y lo que se ve ───────────────────────────────────────────
  const scenarios = draft?.scenarios || [];
  const globals = draft?.globals || [];
  const valuesFor = useCallback((key: string) => resolveGlobals(globals, key === REAL ? null : key).values, [globals]); // eslint-disable-line react-hooks/exhaustive-deps
  const approvedHere = data?.approved[view];
  const locked = !!approvedHere?.locked;
  const shown = locked && approvedHere
    ? {
      rows: approvedHere.rows.map(migrateRow), header: approvedHere.header, params: approvedHere.params, values: approvedHere.values,
      concepts: approvedHere.concepts || conceptsFromLegacyParams(approvedHere.params?.[0]), grupoRules: approvedHere.grupoRules || DEFAULT_GRUPO_RULES,
    }
    : data ? { rows: data.rows, header: data.header, params: data.params, values: valuesFor(view), concepts: data.concepts, grupoRules: data.grupoRules } : null;
  const results = useMemo(() => (shown ? computeAll(shown.rows, { header: shown.header, params: shown.params, values: shown.values, concepts: shown.concepts, grupoRules: shown.grupoRules }) : {}),
    [shown?.rows, shown?.header, shown?.params, shown?.concepts, shown?.grupoRules, JSON.stringify(shown?.values)]); // eslint-disable-line react-hooks/exhaustive-deps
  const totals = shown ? totalsOf(shown.rows, results) : null;

  const sendPlan = useMemo(() => (shown && data ? buildSendPlan(shown.rows, results, { rules: data.routes, buckets: data.buckets }, shown.concepts, categoryOf) : { lines: [], unrouted: [], byRule: {}, byBucket: {} }),
    [shown?.rows, results, data?.routes, data?.buckets, shown?.concepts, categoryOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = sendPlan.lines;
  const diff = useMemo(() => computeSendDiff(plan, structure), [plan, structure]);
  const unsent = pendingCount(diff);

  // ── Edición ────────────────────────────────────────────────────────────
  const patchRow = (id: string, patch: Partial<PersonnelRow>) => {
    if (!data || locked) return;
    save({ ...data, rows: data.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  };
  const addRow = (group: string) => {
    if (!data || locked) return;
    const inGroup = data.rows.filter((r) => r.group === group).sort((a, b) => a.order - b.order);
    const after = inGroup.at(-1)?.order ?? data.rows.reduce((m, r) => Math.max(m, r.order), -1);
    const row = emptyRow(newId(), after + 0.5, { group });
    const rows = [...data.rows, row].sort((a, b) => a.order - b.order).map((r, i) => ({ ...r, order: i }));
    save({ ...data, rows });
    setOpenRow(row.id);
  };
  const setHeader = (patch: Partial<PersonnelHeader>) => data && !locked && save({ ...data, header: { ...data.header, ...patch } });

  // Globales nuevos desde un campo.
  const [newGlobal, setNewGlobal] = useState<{ code: string; label: string; value: string } | null>(null);
  const createGlobal = async () => {
    if (!newGlobal || !draft) return;
    const g: BudgetingGlobal = { id: newId(), code: newGlobal.code.trim().toUpperCase(), label: newGlobal.label.trim() || newGlobal.code, value: newGlobal.value.trim() || "0" };
    await updateDoc(doc(db, "budgetingDrafts", draftId), { globals: clean([...globals, g]), updatedAt: serverTimestamp() });
    setNewGlobal(null);
    toast.success(`Global ${g.code} creado`);
  };
  const askGlobal = (code: string) => setNewGlobal({ code, label: "", value: "" });

  // ── Parámetros de Mi biblioteca ────────────────────────────────────────
  const saveToLibrary = async (p: PersonnelParams) => {
    if (!user?.uid) return;
    const next = [...library.filter((l) => l.id !== p.id), clean(p)];
    await setDoc(doc(db, `users/${user.uid}/budgetLibrary`, "personnel"), { params: next, updatedAt: serverTimestamp() });
    toast.success(`Parámetros ${p.label} guardados en Mi biblioteca`);
  };
  const libNews = data ? library.filter((l) => {
    const mine = data.params.find((p) => p.id === l.id);
    if (mine) return JSON.stringify({ ...mine }) !== JSON.stringify({ ...l }) && l.validFrom >= mine.validFrom;
    return l.validFrom > (data.params.map((p) => p.validFrom).sort().at(-1) || "");
  }) : [];
  const [diffOf, setDiffOf] = useState<PersonnelParams | null>(null);
  const applyLib = (l: PersonnelParams) => {
    if (!data) return;
    save({ ...data, params: [...data.params.filter((p) => p.id !== l.id), { ...l }] }, true);
    setDiffOf(null);
    toast.success(`Parámetros ${l.label} aplicados`);
  };

  // ── Aprobar, bloquear y comparar ───────────────────────────────────────
  const scenarioLabel = (key: string) => (key === REAL ? "Real" : scenarios.find((s) => s.id === key)?.label || "Escenario");
  const [confirm, setConfirm] = useState<"lock" | "unlock" | "duplicate" | null>(null);
  const [dupName, setDupName] = useState("");
  const [dupRows, setDupRows] = useState(true);
  const lock = () => {
    if (!data || !user) return;
    const values = valuesFor(view);
    const snap: Approved = {
      scenarioId: view, at: new Date().toISOString(), by: user.uid, byName: user.name, locked: true,
      header: data.header, rows: data.rows, params: data.params, values, results: slimResults(results), totals: totalsOf(data.rows, results),
      concepts: data.concepts, grupoRules: data.grupoRules,
    };
    save({ ...data, approved: { ...data.approved, [view]: snap }, lockLog: [...data.lockLog, { action: "lock", scenarioId: view, by: user.uid, byName: user.name, at: snap.at }] }, true);
    setConfirm(null);
    toast.success(`Escenario «${scenarioLabel(view)}» aprobado y bloqueado`);
  };
  const unlock = () => {
    if (!data || !user || !approvedHere) return;
    save({ ...data, approved: { ...data.approved, [view]: { ...approvedHere, locked: false } }, lockLog: [...data.lockLog, { action: "unlock", scenarioId: view, by: user.uid, byName: user.name, at: new Date().toISOString() }] }, true);
    setConfirm(null);
  };
  const duplicate = async () => {
    if (!data || !draft || !approvedHere) return;
    const id = `sc_${newId()}`;
    const label = dupName.trim() || `${scenarioLabel(view)} (copia)`;
    const nextGlobals = globals.map((g) => (view !== REAL && g.scenarioOverrides?.[view] != null ? { ...g, scenarioOverrides: { ...g.scenarioOverrides, [id]: g.scenarioOverrides[view] } } : g));
    await updateDoc(doc(db, "budgetingDrafts", draftId), { scenarios: clean([...scenarios, { id, label }]), globals: clean(nextGlobals), updatedAt: serverTimestamp() });
    if (dupRows) save({ ...data, rows: clean(approvedHere.rows), header: clean(approvedHere.header), params: clean(approvedHere.params) }, true);
    setView(id);
    setConfirm(null);
    toast.success(`Escenario «${label}» creado`);
  };

  const approvedKeys = data ? Object.keys(data.approved) : [];
  const [cmpBase, setCmpBase] = useState<string>("");
  const [cmpOpen, setCmpOpen] = useState(false);
  const [cmpExpanded, setCmpExpanded] = useState<string | null>(null);
  const baseKey = approvedKeys.includes(cmpBase) ? cmpBase : approvedKeys.find((k) => data?.approved[k].locked) || approvedKeys[0] || "";
  const base = baseKey ? data?.approved[baseKey] : undefined;
  const comparing = !!base && !(locked && baseKey === view);
  const cmp = useMemo(() => (comparing && base && shown ? compareWithApproved(base, shown.rows, results, shown.concepts) : []), [comparing, base, shown?.rows, results, shown?.concepts]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Enviar ─────────────────────────────────────────────────────────────
  const [sending, setSending] = useState(false);
  const send = async (relink: Set<string>) => {
    if (!data || locked) return;
    setSending(true);
    try {
      await flush();
      const n = await applySend(draftId, diff, { relink, fringes: draft?.fringes || [], structure });
      toast.success(n ? `Presupuesto actualizado (${n} ${n === 1 ? "cambio" : "cambios"})` : "No había nada que enviar");
    } catch {
      toast.error("No se ha podido enviar al presupuesto");
    } finally {
      setSending(false);
    }
  };

  // ── Importar Excel ─────────────────────────────────────────────────────
  const fileRef = useRef<HTMLInputElement>(null);
  const [imp, setImp] = useState<{ rows: PersonnelRow[]; params?: Partial<PersonnelParams>; concepts?: ExtraConcept[]; skipped: number; name: string } | null>(null);
  const [impReplace, setImpReplace] = useState(true);
  const [impParams, setImpParams] = useState(true);
  const readFile = async (f: File) => {
    try {
      const sheets = readSheetFile(f.name, new Uint8Array(await f.arrayBuffer()));
      const res = importPersonnelSheets(sheets, newId);
      if (!res.rows.length) { toast.error("No hay filas con tarifa o nombre en la hoja Personal"); return; }
      setImp({ ...res, name: f.name });
    } catch {
      toast.error("No se ha podido leer el archivo");
    }
  };
  const doImport = () => {
    if (!imp) return;
    const baseDoc = data || freshDoc(new Date().getFullYear(), library);
    const startOrder = impReplace ? 0 : baseDoc.rows.length;
    const rows = [...(impReplace ? [] : baseDoc.rows), ...imp.rows.map((r, i) => ({ ...r, order: startOrder + i }))];
    let params = baseDoc.params;
    if (impParams && imp.params && Object.keys(imp.params).length) {
      const label = imp.params.label || PARAMS_2026.label;
      const id = `p${label}_xl`;
      const merged: PersonnelParams = { ...(paramsAt(params, imp.params.validFrom || `${label}-01-01`)), ...imp.params, id, label } as PersonnelParams;
      params = [...params.filter((p) => p.id !== id && p.validFrom !== merged.validFrom), merged];
    }
    const concepts = impParams && imp.concepts ? imp.concepts : baseDoc.concepts;
    save({ ...baseDoc, rows, params, concepts }, true);
    setImp(null);
    toast.success(`${imp.rows.length} filas importadas`);
  };

  const start = () => save(freshDoc(new Date().getFullYear(), library), true);

  // ── Vista ──────────────────────────────────────────────────────────────
  const picker = <input ref={fileRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void readFile(f); e.target.value = ""; }} />;

  const importModal = (
    <SlateModal open={!!imp} onClose={() => setImp(null)} title="Importar del Excel" eyebrow="Mesa de personal"
      footer={<><button onClick={() => setImp(null)} className={BTN}>Cancelar</button><ModalPrimary onClick={doImport}>Importar {imp?.rows.length} filas</ModalPrimary></>}>
      {imp && (
        <div className="space-y-3 text-[13px] text-slate-700">
          <p>{imp.name}: {imp.rows.length} filas con datos en {new Set(imp.rows.map((r) => r.group)).size} grupos{imp.skipped ? `, ${imp.skipped} filas vacías sin importar` : ""}.</p>
          {data && data.rows.length > 0 && (
            <div className="space-y-1">
              <Checkbox checked={impReplace} onChange={setImpReplace} label="Sustituir las filas actuales" hint={impReplace ? `Se quitan las ${data.rows.length} filas de ahora` : "Se añaden al final"} />
            </div>
          )}
          {imp.params && Object.keys(imp.params).length > 0 && (
            <Checkbox checked={impParams} onChange={setImpParams} label={`Usar los parámetros del archivo (${imp.params.label || "sin año"})`} hint={imp.params.source} />
          )}
        </div>
      )}
    </SlateModal>
  );

  if (exists === null) return <div className="min-h-[60vh]" />;

  if (!exists || !data || !shown || !totals) {
    return (
      <div className={`${SLATE_PAGE} pb-20 pt-8`}>
        <Link href={`/slate/${draftId}`} className="mb-3 inline-flex items-center gap-1 text-[12px] text-slate-500 hover:text-slate-800"><ArrowLeft size={13} /> Presupuesto</Link>
        <h1 className="text-[22px] font-semibold tracking-tight text-slate-900">Mesa de personal</h1>
        <div className="mt-6 max-w-xl border border-slate-300 p-5">
          <p className="text-[14px] text-slate-700">Un tablero para calcular salarios, Seguridad Social, horas extra y complementos del equipo, con los parámetros de cotización de cada año. Lo que sale de aquí se envía a las cuentas del presupuesto que elijas.</p>
          <div className="mt-5 flex gap-2">
            <ModalPrimary onClick={start}>Empezar en blanco</ModalPrimary>
            <button onClick={() => fileRef.current?.click()} className={BTN}><FileUp size={14} /> Importar Excel</button>
          </div>
        </div>
        {picker}
        {importModal}
      </div>
    );
  }

  const h = shown.header;
  const weeksText = (t: string) => { const v = num(t, shown.values).value; return /^[\d.,\s]+$/.test(t) ? t : `${Math.round(v * 100) / 100}`; };
  const ro = locked;
  const rowOpen = openRow ? shown.rows.find((r) => r.id === openRow) : null;
  const fmtAt = (iso: string) => new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });

  return (
    <div className={`${SLATE_PAGE} pb-20 pt-8`}>
      <Link href={`/slate/${draftId}`} className="mb-3 inline-flex items-center gap-1 text-[12px] text-slate-500 hover:text-slate-800"><ArrowLeft size={13} /> Presupuesto</Link>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="text-[22px] font-semibold tracking-tight text-slate-900">Mesa de personal</h1>
        <nav className="ml-1 flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={`rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors ${tab === t.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
              {t.label}{t.id === "send" && unsent > 0 && !locked ? <span className="ml-1.5 rounded-full bg-[#E2762D] px-1.5 text-[10px] font-semibold text-white">{unsent}</span> : null}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-[#F7F7F8] p-0.5" title="Los cálculos usan los Globales del escenario">
            {[REAL, ...scenarios.map((s) => s.id)].map((k) => (
              <button key={k} onClick={() => setView(k)} className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors ${view === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
                {data.approved[k]?.locked && <Lock size={11} />}{scenarioLabel(k)}
              </button>
            ))}
          </div>
          {!locked && <button onClick={() => setConfirm("lock")} className={BTN}><Lock size={13} /> Aprobar y bloquear</button>}
          <button onClick={() => fileRef.current?.click()} disabled={locked} className={BTN}><FileUp size={14} /> Importar Excel</button>
        </div>
      </div>

      {locked && approvedHere && (
        <div className="mb-4 flex flex-wrap items-center gap-3 border border-slate-300 bg-[#F7F7F6] px-4 py-3 text-[12.5px] text-slate-700">
          <Lock size={14} className="text-slate-500" />
          <span>Aprobado el {fmtAt(approvedHere.at)} por {approvedHere.byName}. Solo lectura: es una foto fija de filas, cabecera, parámetros y Globales.</span>
          <span className="ml-auto flex gap-2">
            <button onClick={() => { setDupName(`${scenarioLabel(view)} (copia)`); setConfirm("duplicate"); }} className={BTN}><Copy size={13} /> Duplicar para seguir trabajando</button>
            <button onClick={() => setConfirm("unlock")} className={BTN}><LockOpen size={13} /> Desbloquear</button>
          </span>
        </div>
      )}

      {libNews.map((l) => (
        <div key={l.id} className="mb-3 flex items-center gap-2 border border-[#F5D5BE] bg-[#FDF6F1] px-4 py-2.5 text-[12.5px] text-slate-700">
          Hay parámetros {l.label}{l.provisional ? " (provisionales)" : ""} en Mi biblioteca:
          <button onClick={() => setDiffOf(l)} className="font-medium text-slate-900 underline-offset-2 hover:underline">ver diferencia</button>·
          <button disabled={locked} onClick={() => applyLib(l)} className="font-medium text-slate-900 underline-offset-2 hover:underline disabled:opacity-50">aplicar</button>
        </div>
      ))}

      {comparing && base && (
        <div className="mb-4 border border-slate-300">
          <div className="flex w-full items-center gap-4 px-4 py-2 text-[12.5px]">
          <button onClick={() => setCmpOpen((o) => !o)} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-left">
            {cmpOpen ? <ChevronDown size={14} className="text-slate-400" /> : <ChevronRight size={14} className="text-slate-400" />}
            <span className="text-slate-500">Aprobado{approvedKeys.length > 1 || baseKey !== view ? ` (${scenarioLabel(baseKey)})` : ""}</span>
            <span className="font-medium tabular-nums text-slate-900">{money0(base.totals.total)}</span>
            <span className="text-slate-500">· {scenarioLabel(view)}</span>
            <span className="font-medium tabular-nums text-slate-900">{money0(totals.total)}</span>
            <span className={`font-semibold tabular-nums ${totals.total - base.totals.total > 0.5 ? "text-[#B4561B]" : totals.total - base.totals.total < -0.5 ? "text-[#4E7F12]" : "text-slate-500"}`}>{signed0(totals.total - base.totals.total)}</span>
          </button>
            {approvedKeys.length > 1 && (
              <span className="flex flex-shrink-0 items-center gap-1 text-slate-500">
                Comparar con
                <SlateSelect variant="inline" value={baseKey} onChange={(v) => v && setCmpBase(v)} ariaLabel="Escenario base" minWidth={180} align="right"
                  options={approvedKeys.map((k) => ({ value: k, label: scenarioLabel(k) }))} />
              </span>
            )}
          </div>
          {cmpOpen && (
            <div className="border-t border-slate-100 px-4 py-2">
              {cmp.length === 0 && <p className="py-2 text-[12.5px] text-slate-500">Sin diferencias.</p>}
              {cmp.map((c) => (
                <div key={c.id} className="border-b border-slate-100 py-1.5 last:border-b-0">
                  <button onClick={() => setCmpExpanded(cmpExpanded === c.id ? null : c.id)} className="flex w-full items-center gap-3 text-left text-[12.5px]">
                    <span className="flex-1 truncate text-slate-800">{c.label}</span>
                    <span className="w-28 text-right tabular-nums text-slate-500">{money0(c.a)}</span>
                    <span className="w-28 text-right tabular-nums text-slate-900">{money0(c.b)}</span>
                    <span className="w-24 text-right font-medium tabular-nums">{signed0(c.diff)}</span>
                  </button>
                  {cmpExpanded === c.id && c.concepts.map((k) => (
                    <div key={k.key} className="flex items-center gap-3 pl-4 text-[12px] text-slate-500">
                      <span className="flex-1">{k.label}</span>
                      <span className="w-28 text-right tabular-nums">{money0(k.a)}</span>
                      <span className="w-28 text-right tabular-nums">{money0(k.b)}</span>
                      <span className="w-24 text-right tabular-nums">{signed0(k.b - k.a)}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {(tab === "table" || tab === "timeline") && (
        <div className="mb-4 border border-slate-300">
          <button onClick={() => setHeaderOpen((o) => !o)} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[12.5px] text-slate-600">
            {headerOpen ? <ChevronDown size={14} className="text-slate-400" /> : <ChevronRight size={14} className="text-slate-400" />}
            <span className="font-medium text-slate-900">Cabecera</span>
            <span className="truncate">
              {h.year}
              {PHASES.map((p) => (h.phases[p].weeks || h.phases[p].start ? ` · ${PHASE_LABEL[p]} ${h.phases[p].weeks ? `${weeksText(h.phases[p].weeks)} sem` : ""}${h.phases[p].start ? ` desde ${h.phases[p].start.split("-").reverse().join("/")}` : ""}` : "")).join("")}
              {h.raises.length ? ` · ${h.raises.length} ${h.raises.length === 1 ? "subida" : "subidas"} de convenio` : ""}
            </span>
          </button>
          {headerOpen && (
            <div className="grid grid-cols-[100px_repeat(3,minmax(0,1fr))_110px] gap-4 border-t border-slate-100 px-4 py-4">
              <label><span className={LABEL}>Año</span>
                <SlateSelect variant="field" className="w-full" disabled={ro} value={String(h.year)} onChange={(v) => v && setHeader({ year: Number(v) })} ariaLabel="Año"
                  options={Array.from({ length: 6 }, (_, i) => String(new Date().getFullYear() - 1 + i)).map((y) => ({ value: y, label: y }))} />
              </label>
              {PHASES.map((p) => (
                <div key={p}>
                  <span className={LABEL}>{PHASE_LABEL[p]}</span>
                  <div className="flex gap-2">
                    <SlateDate disabled={ro} value={h.phases[p].start || ""} onChange={(v) => setHeader({ phases: { ...h.phases, [p]: { ...h.phases[p], start: v || null } } })} ariaLabel={`Inicio de ${PHASE_LABEL[p]}`} placeholder="Inicio" className="min-w-0 flex-1" />
                    <div className="w-[130px]"><ExprInput value={h.phases[p].weeks} onChange={(v) => setHeader({ phases: { ...h.phases, [p]: { ...h.phases[p], weeks: v } } })} values={shown.values} onCreateGlobal={askGlobal} disabled={ro} placeholder="Semanas" ariaLabel={`Semanas de ${PHASE_LABEL[p]}`} className="h-8 rounded-md border border-slate-200 bg-white" /></div>
                  </div>
                </div>
              ))}
              <label><span className={LABEL}>Jornadas / semana</span>
                <SlateSelect variant="field" className="w-full" disabled={ro} value={String(h.daysPerWeek)} onChange={(v) => v && setHeader({ daysPerWeek: Number(v) })} ariaLabel="Días por semana"
                  options={["5", "6", "7"].map((n) => ({ value: n, label: `${n} días` }))} />
              </label>
              <div className="col-span-5">
                <span className={LABEL}>Subidas de convenio</span>
                <div className="flex flex-wrap items-center gap-2">
                  {h.raises.map((r, i) => (
                    <span key={r.id} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1 text-[12px] text-slate-600">
                      <div className="w-14"><ExprInput value={r.pct} onChange={(v) => setHeader({ raises: h.raises.map((x, j) => (j === i ? { ...x, pct: v } : x)) })} values={shown.values} disabled={ro} ariaLabel="Porcentaje" /></div>
                      % desde
                      <SlateDate variant="cell" className="!w-auto" disabled={ro} value={r.from} onChange={(v) => v && setHeader({ raises: h.raises.map((x, j) => (j === i ? { ...x, from: v } : x)) })} ariaLabel="Desde" />
                      {!ro && <button onClick={() => setHeader({ raises: h.raises.filter((_, j) => j !== i) })} aria-label="Quitar" className="text-slate-400 hover:text-slate-800"><X size={12} /></button>}
                    </span>
                  ))}
                  {!ro && <button onClick={() => setHeader({ raises: [...h.raises, { id: newId(), from: `${h.year}-07-01`, pct: "3" }] })} className="flex items-center gap-1 text-[12px] font-medium text-slate-600 hover:text-slate-900"><Plus size={12} /> Subida</button>}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "table" && (
        shown.rows.length === 0 ? (
          <div className="border border-dashed border-slate-300 px-6 py-12 text-center">
            <p className="text-[13px] text-slate-600">Todavía no hay nadie en la mesa.</p>
            <div className="mt-4 flex justify-center gap-2">
              <ModalPrimary onClick={() => addRow("")}>Añadir fila</ModalPrimary>
              <button onClick={() => fileRef.current?.click()} className={BTN}><FileUp size={14} /> Importar Excel</button>
            </div>
          </div>
        ) : (
          <PersonnelTable rows={shown.rows} results={results} header={h} values={shown.values} grupoRules={shown.grupoRules} readOnly={ro}
            onChange={patchRow} onOpen={(id) => setOpenRow(id)} onAdd={addRow} onCreateGlobal={askGlobal} />
        )
      )}
      {tab === "timeline" && (
        <PersonnelTimeline rows={shown.rows} results={results} header={h} values={shown.values} readOnly={ro} onChange={patchRow} onOpen={(id) => setOpenRow(id)} />
      )}
      {tab === "params" && (
        <div className="space-y-10">
          <ParamsPanel params={shown.params} library={library} readOnly={ro} onChange={(list) => save({ ...data, params: list })} onSaveToLibrary={saveToLibrary} />
          <div className="space-y-8 border-t border-slate-200 pt-6">
            <ConceptsEditor concepts={shown.concepts} readOnly={ro} onChange={(concepts) => save({ ...data, concepts })} />
            <GrupoRulesEditor rules={shown.grupoRules} readOnly={ro} onChange={(grupoRules) => save({ ...data, grupoRules })} />
          </div>
        </div>
      )}
      {tab === "send" && (
        <SendPanel routing={{ rules: data.routes, buckets: data.buckets }} onRouting={(r) => save({ ...data, routes: r.rules, buckets: r.buckets })}
          categories={budgetCategories} concepts={shown.concepts} rows={shown.rows}
          plan={sendPlan} diff={diff} locked={locked} sending={sending} onSend={send} />
      )}

      {rowOpen && (
        <RowPanel row={rowOpen} result={results[rowOpen.id]} header={h} values={shown.values} concepts={shown.concepts} grupoRules={shown.grupoRules} readOnly={ro}
          onChange={(patch) => patchRow(rowOpen.id, patch)} onClose={() => setOpenRow(null)} onCreateGlobal={askGlobal}
          onDelete={() => { save({ ...data, rows: data.rows.filter((r) => r.id !== rowOpen.id) }); setOpenRow(null); }}
          onDuplicate={() => {
            const copy = { ...clean(rowOpen), id: newId(), order: rowOpen.order + 0.5 };
            save({ ...data, rows: [...data.rows, copy].sort((a, b) => a.order - b.order).map((r, i) => ({ ...r, order: i })) });
            setOpenRow(copy.id);
          }} />
      )}

      {picker}
      {importModal}

      <SlateModal open={!!newGlobal} onClose={() => setNewGlobal(null)} title={`Crear global ${newGlobal?.code || ""}`} eyebrow="Globales"
        footer={<><button onClick={() => setNewGlobal(null)} className={BTN}>Cancelar</button><ModalPrimary onClick={createGlobal}>Crear</ModalPrimary></>}>
        {newGlobal && (
          <div className="space-y-3">
            <label className="block"><ModalLabel>Nombre</ModalLabel><input autoFocus value={newGlobal.label} onChange={(e) => setNewGlobal({ ...newGlobal, label: e.target.value })} placeholder="Semanas de rodaje" className={BOX} /></label>
            <label className="block"><ModalLabel>Valor</ModalLabel><input value={newGlobal.value} onChange={(e) => setNewGlobal({ ...newGlobal, value: e.target.value })} onKeyDown={(e) => e.key === "Enter" && void createGlobal()} placeholder="6" className={BOX} /></label>
            <p className="text-[12px] text-slate-500">Lo verás también en Globales del presupuesto. Al cambiarlo, se recalcula toda la mesa.</p>
          </div>
        )}
      </SlateModal>

      <SlateModal open={confirm === "lock"} onClose={() => setConfirm(null)} title={`Aprobar «${scenarioLabel(view)}»`} eyebrow="Bloquear escenario"
        footer={<><button onClick={() => setConfirm(null)} className={BTN}>Cancelar</button><ModalPrimary onClick={lock}>Aprobar y bloquear</ModalPrimary></>}>
        <p className="text-[13px] text-slate-700">Se guarda una foto fija de las filas, la cabecera, los parámetros y el valor de los Globales: {money0(totals.total)}. Quedará en solo lectura y no se podrá enviar al presupuesto desde aquí hasta desbloquearlo.</p>
      </SlateModal>

      <SlateModal open={confirm === "unlock"} onClose={() => setConfirm(null)} title={`Desbloquear «${scenarioLabel(view)}»`} eyebrow="Escenario aprobado"
        footer={<><button onClick={() => setConfirm(null)} className={BTN}>Cancelar</button><ModalPrimary onClick={unlock}>Desbloquear</ModalPrimary></>}>
        <p className="text-[13px] text-slate-700">Volverás a ver y editar las filas de trabajo. La foto aprobada se mantiene para comparar. Quedará registrado que lo has desbloqueado tú, hoy.</p>
        {data.lockLog.filter((l) => l.scenarioId === view).length > 0 && (
          <div className="mt-3 space-y-0.5 text-[11.5px] text-slate-500">
            {data.lockLog.filter((l) => l.scenarioId === view).slice(-4).map((l, i) => <p key={i}>{l.action === "lock" ? "Aprobado" : "Desbloqueado"} por {l.byName} el {fmtAt(l.at)}</p>)}
          </div>
        )}
      </SlateModal>

      <SlateModal open={confirm === "duplicate"} onClose={() => setConfirm(null)} title="Duplicar para seguir trabajando" eyebrow="Escenario aprobado"
        footer={<><button onClick={() => setConfirm(null)} className={BTN}>Cancelar</button><ModalPrimary onClick={duplicate}>Duplicar</ModalPrimary></>}>
        <div className="space-y-3">
          <label className="block"><ModalLabel>Nombre del nuevo escenario</ModalLabel><input autoFocus value={dupName} onChange={(e) => setDupName(e.target.value)} className={BOX} /></label>
          <Checkbox checked={dupRows} onChange={setDupRows} label="Partir de las filas aprobadas" hint="Sustituye las filas de trabajo actuales por las de la foto aprobada" />
        </div>
      </SlateModal>

      <SlateModal open={!!diffOf} onClose={() => setDiffOf(null)} title={`Parámetros ${diffOf?.label || ""}`} eyebrow="Diferencia" width="max-w-lg"
        footer={<><button onClick={() => setDiffOf(null)} className={BTN}>Cerrar</button>{!locked && diffOf && <ModalPrimary onClick={() => applyLib(diffOf)}>Aplicar</ModalPrimary>}</>}>
        {diffOf && (() => {
          const ref = data.params.find((p) => p.id === diffOf.id) || paramsAt(data.params, diffOf.validFrom);
          const rows = paramsDiff(ref, diffOf);
          return (
            <div className="text-[12.5px]">
              <p className="mb-2 text-slate-500">Frente a {ref.label}{diffOf.provisional ? ". Los nuevos son provisionales." : "."}</p>
              {rows.length === 0 ? <p className="text-slate-500">Son iguales.</p> : rows.map((r) => (
                <div key={r.label} className="flex gap-3 border-b border-slate-100 py-1.5 last:border-b-0">
                  <span className="flex-1 text-slate-700">{r.label}</span>
                  <span className="w-32 text-right tabular-nums text-slate-500">{r.a}</span>
                  <span className="w-32 text-right tabular-nums font-medium text-slate-900">{r.b}</span>
                </div>
              ))}
            </div>
          );
        })()}
      </SlateModal>
    </div>
  );
}
