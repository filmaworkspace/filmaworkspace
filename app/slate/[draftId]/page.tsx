"use client";

import { ColumnHeader, useLevelWidths } from "@/components/slate/ColumnWidth";
import { SlateSelect } from "@/components/slate/SlateSelect";
import { SlateModal, ModalLabel, ModalPrimary } from "@/components/slate/SlateModal";
import { Button } from "@/components/ds";

// ─── Framework ────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";

// ─── Firebase ────────────────────────────────────────────────────────────────
import { db } from "@/lib/firebase";
import {
  addDoc, collection, deleteDoc, doc, onSnapshot,
  serverTimestamp, setDoc, Timestamp, updateDoc,
} from "firebase/firestore";

// ─── Icons ───────────────────────────────────────────────────────────────────
import {
  AlertCircle, BookmarkPlus, Check, ChevronRight, Copy,
  ChevronDown, Download, FileText, GitCompare, Link2, History, Upload, Plus, Search, Trash2, UsersRound, X,
} from "lucide-react";

// ─── Internal ────────────────────────────────────────────────────────────────
import { useUser } from "@/contexts/UserContext";
import {
  applyMarkups, MARKUP_PRESETS, type BudgetMarkup, type BudgetingSnapshot,
  BTN_LIGHT, BTN_LIGHT_ACTIVE, BudgetingDraft, BudgetingCategoryDef, BudgetingAccount, BudgetingSubchapter, BudgetingDetailLine, BudgetingExportConfig, BudgetingFolder, BudgetingFringe, BudgetingFringeVisibility, BudgetingProjectInfo, FringeGroupTarget,
  CELL_INPUT, autoColumnPx, DEFAULT_FRINGE_VISIBILITY, DEFAULT_TEXT_LINE_COLOR, DEFAULT_UNITS, normalizeExportConfig, categoriesEnabled, clearBudgetingClipboard, computeFringeAmountForLine, computeLineTotalForScenario, effectiveLineUnits, focusBudgetingRowField, getBudgetingClipboard, groupFringeSumsByFolder, orderAfter, resolveCategories, resolveGlobals, setBudgetingClipboard, fmtCurrency, ICON_BTN_LIGHT, sortByOrder, subchapterTotal,
} from "@/lib/budgeting";
import { useSlateItems } from "@/lib/slate/production";
import { buildFwbFromDraft, downloadFwb, parseFwbText, type FwbFile } from "@/lib/budgetingExport";
import { downloadBudgetExcel, downloadBudgetPdf } from "@/lib/budgetingReports";
import BudgetingColumnsMenu from "@/components/BudgetingColumnsMenu";
import BudgetingFringeLineRow from "@/components/BudgetingFringeLineRow";
import BudgetingRowContextMenu, { BudgetingRowContextMenuState } from "@/components/BudgetingRowContextMenu";
import BudgetShareModal from "@/components/slate/BudgetShareModal";
import { fwbSummary, importFwbIntoDraft, type FwbImportMode } from "@/lib/slate/fwbImport";
import BudgetingPhantomRow from "@/components/BudgetingPhantomRow";
import BudgetingDragHandle from "@/components/BudgetingDragHandle";
import BudgetingFloatingMenu from "@/components/BudgetingFloatingMenu";
import { useRowDrag, resolveDragAfterId } from "@/hooks/useRowDrag";
import { useSlashCommands } from "@/hooks/useSlashCommands";
import BudgetingReportsModal from "@/components/BudgetingReportsModal";

// ─────────────────────────────────────────────────────────────────────────────

type DeleteTarget = { chapterId: string; label: string };
// Array siempre (aunque sea de un solo capítulo), para poder borrar toda la
// selección múltiple de una vez, igual que copiar/cortar.
type DeleteTargets = DeleteTarget[];
// Columnas del Top Sheet. La celda de importes agrupa peso, versión comparada,
// diferencia y total; con comparación activa se ensancha.
// Código e importes miden lo que pide su contenido más largo y la descripción
// se lleva el resto (variables --c-code, --c-desc y --amt, fijadas en la
// página); un ancho puesto a mano en la cabecera manda sobre el automático.
const COLS_BASE = "grid-cols-[20px_26px_var(--c-code)_var(--c-desc)_var(--amt)_var(--c-end)]";
const COLS_CMP = "grid-cols-[20px_26px_var(--c-code)_var(--c-desc)_calc(var(--amt)*3)_var(--c-end)]";
const META_BASE = "grid-cols-[minmax(0,1fr)]";
const META_CMP = "grid-cols-[var(--amt)_var(--amt)_minmax(0,1fr)]";

const HDR_BTN = "flex h-[32px] items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[12.5px] font-medium text-slate-700 hover:border-slate-300";
const MENU_BOX = "absolute right-0 top-full z-30 mt-1 w-56 rounded-md border border-slate-200 bg-white py-1 shadow-lg";
const MENU_LABEL = "px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400";
const MENU_ITEM = "flex w-full items-center gap-2 px-3 py-1.5 text-[12px] text-slate-700 hover:bg-slate-50";

/** Celda de importes de una fila de capítulo: [versión, diferencia] y total. */
function MetaCell({ total, base, max, prev, fmt }: { total: number; base: number; max: number; prev?: number | null; fmt: (n: number) => string }) {
  const compare = prev !== undefined;
  const diff = compare ? total - (prev || 0) : 0;
  return (
    <span className={`grid w-full ${compare ? META_CMP : META_BASE} items-center`}>
      {compare && <span className="whitespace-nowrap pr-2 text-right text-xs tabular-nums text-slate-400">{prev === null ? "Nuevo" : fmt(prev || 0)}</span>}
      {compare && (
        <span className={`pr-2 text-right text-xs tabular-nums ${Math.abs(diff) < 0.005 ? "text-slate-300" : diff > 0 ? "text-[#C2410C]" : "text-sky-700"}`}>
          {Math.abs(diff) < 0.005 ? "=" : `${diff > 0 ? "+" : "−"}${fmt(Math.abs(diff))}`}
        </span>
      )}
      <span className="whitespace-nowrap pr-2 text-right text-xs font-medium tabular-nums text-slate-800">{fmt(total)}</span>
    </span>
  );
}

/** Todo lo que hace falta para recrear un Capítulo entero al copiarlo/cortarlo: sus Cuentas y las líneas de Detalle de cada una. */
interface ChapterLineClipboardData {
  code: string; description: string; units: number; unitsExpr: string | null; unit: string;
  multiplier: number; multiplierExpr: string | null; rate: number; rateExpr: string | null; total: number;
  notes: string; tags: string[]; fringeIds: string[];
  isTextLine: boolean; isSubtotal: boolean; textBold: boolean; textColor: string | null;
}
interface ChapterSubClipboardData {
  code: string; description: string; isTextLine: boolean; isSubtotal: boolean; textBold: boolean; textColor: string | null;
  lines: ChapterLineClipboardData[];
}
interface ChapterClipboardData {
  code: string; description: string; isTextLine: boolean; isSubtotal: boolean; textBold: boolean; textColor: string | null;
  subchapters: ChapterSubClipboardData[];
}

/** Recargo editable en el pie del Top Sheet: nombre y porcentaje, se guardan al salir. */
function MarkupRow({ m, amount, fmt, cols, onChange, onDelete }: {
  m: BudgetMarkup; amount: number; fmt: (n: number) => string; cols: string;
  onChange: (patch: Partial<BudgetMarkup>) => void; onDelete: () => void;
}) {
  const [label, setLabel] = useState(m.label);
  const [pct, setPct] = useState(String(m.pct).replace(".", ","));
  useEffect(() => { setLabel(m.label); setPct(String(m.pct).replace(".", ",")); }, [m.label, m.pct]);
  const commitPct = () => {
    const n = Number(pct.replace(",", "."));
    if (!isFinite(n) || n < 0) { setPct(String(m.pct).replace(".", ",")); return; }
    if (n !== m.pct) onChange({ pct: Math.round(n * 100) / 100 });
  };
  return (
    <div className={`group grid ${cols} items-center pl-3 pr-3`}>
      <span /><span />
      <span className="flex items-center pl-2">
        <input value={pct} onChange={(e) => setPct(e.target.value)} onBlur={commitPct} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          aria-label={`Porcentaje de ${m.label}`} inputMode="decimal"
          className="w-12 rounded bg-transparent px-1 py-1.5 text-right text-xs tabular-nums text-slate-700 outline-none hover:bg-slate-100 focus:bg-white focus:ring-1 focus:ring-[#E2762D]" />
        <span className="ml-0.5 text-xs text-slate-400">%</span>
      </span>
      <input value={label} onChange={(e) => setLabel(e.target.value)} onBlur={() => label.trim() && label.trim() !== m.label ? onChange({ label: label.trim() }) : setLabel(m.label)}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} aria-label="Nombre del recargo"
        className="w-full rounded bg-transparent px-2 py-1.5 text-xs text-slate-700 outline-none hover:bg-slate-100 focus:bg-white focus:ring-1 focus:ring-[#E2762D]" />
      <span className="whitespace-nowrap pr-2 text-right text-xs tabular-nums text-slate-700">{fmt(amount)}</span>
      <span className="flex items-center justify-end pl-2 opacity-0 transition-opacity group-hover:opacity-100">
        <button onClick={onDelete} className="rounded p-0.5 text-slate-300 transition-colors hover:text-red-500" title="Quitar recargo" aria-label="Quitar recargo"><Trash2 size={11} /></button>
      </span>
    </div>
  );
}

// ─── Fila de capítulo, siempre editable in situ (MMB-style): sin caja, sin
// placeholder, guarda sola al perder el foco. Componentes de módulo
// estables: no se redefinen entre renders, así los inputs no pierden el foco. ──
function ChapterRow({
  chapter, draftId, fmt, total, subtotalValue, autoFocus, selected, cols, meta,
  onCommit, onCommitTextLine, onHandleMouseDown, onDelete, onCreateTextAfter, onCreateSubtotalAfter, onContextMenu, onRowMouseDown,
}: {
  chapter: BudgetingAccount; draftId: string; fmt: (n: number) => string; total: number; subtotalValue?: number; autoFocus?: boolean; selected?: boolean;
  cols: string; meta: React.ReactNode;
  onCommit: (code: string, description: string) => void;
  onCommitTextLine: (patch: { description?: string; textBold?: boolean; textColor?: string }) => void;
  onHandleMouseDown: (e: React.MouseEvent) => void;
  onDelete: () => void; onCreateTextAfter: () => void; onCreateSubtotalAfter: () => void;
  onContextMenu: (e: React.MouseEvent) => void; onRowMouseDown: (e: React.MouseEvent) => void;
}) {
  const [code, setCode] = useState(chapter.code);
  const [description, setDescription] = useState(chapter.description);
  const descWrapRef = useRef<HTMLDivElement>(null);

  // Las filas ya existen desde que se crean (botón "+ Añadir línea" o clic
  // derecho), así que cada campo se guarda por su cuenta al salir de la
  // celda: no hace falta rellenar código y descripción a la vez, o el otro
  // se borraba solo al perder el foco.
  const commit = () => onCommit(code.trim(), description.trim());
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") { e.preventDefault(); if (!focusBudgetingRowField(e.currentTarget, "down")) e.currentTarget.blur(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); focusBudgetingRowField(e.currentTarget, "down"); }
    else if (e.key === "ArrowUp") { e.preventDefault(); focusBudgetingRowField(e.currentTarget, "up"); }
    else if (e.key === "Escape") { setCode(chapter.code); setDescription(chapter.description); }
  };

  // Comandos "/" en Descripción: solo se disparan cuando "/" es lo primero
  // que hay en el campo (ver useSlashCommands), así que conviven sin
  // problema con el guardado normal de una descripción ya escrita.
  const { isCommand, matches } = useSlashCommands(description);
  const runSlashCommand = (cmd: string) => {
    setDescription("");
    if (cmd === "texto") onCreateTextAfter();
    else if (cmd === "subtotal") onCreateSubtotalAfter();
  };
  const handleDescriptionKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === "Enter" || e.key === "Tab") && isCommand && matches.length > 0) { e.preventDefault(); runSlashCommand(matches[0].cmd); return; }
    // Escape con "/" a medio escribir: mismo revert completo que un Escape
    // normal, así una descripción real que ya hubiera antes de escribir "/"
    // no se pierde por el camino.
    handleKeyDown(e);
  };
  const handleDescriptionBlur = () => {
    if (isCommand) { setDescription(chapter.description); return; }
    commit();
  };

  if (chapter.isTextLine || chapter.isSubtotal) {
    const isSubtotal = !!chapter.isSubtotal;
    const commitText = () => {
      if (!description.trim()) { setDescription(chapter.description); return; }
      if (description.trim() !== chapter.description) onCommitTextLine({ description: description.trim() });
    };
    const handleTextKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") { e.preventDefault(); if (!focusBudgetingRowField(e.currentTarget, "down")) e.currentTarget.blur(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); focusBudgetingRowField(e.currentTarget, "down"); }
      else if (e.key === "ArrowUp") { e.preventDefault(); focusBudgetingRowField(e.currentTarget, "up"); }
      else if (e.key === "Escape") setDescription(chapter.description);
    };
    return (
      <div data-budget-row data-drag-row-id={chapter.id} className={`grid ${cols} gap-0 divide-x divide-slate-200 pl-3 pr-3 hover:bg-white group ${selected ? "bg-[#E2762D]/[0.08]" : ""}`} onContextMenu={onContextMenu} onMouseDown={onRowMouseDown}>
        <BudgetingDragHandle onMouseDown={onHandleMouseDown} />
        <span className="!border-l-0" />
        <input
          autoFocus={autoFocus}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={commitText}
          onKeyDown={handleTextKeyDown}
          placeholder={isSubtotal ? "Subtotal" : "Texto"}
          style={{ gridColumn: isSubtotal ? "3 / 5" : "3 / 6", color: chapter.textColor || DEFAULT_TEXT_LINE_COLOR, fontWeight: chapter.textBold ? 700 : 400 }}
          className={`${CELL_INPUT} text-xs pl-2`}
        />
        {isSubtotal && (
          <span className="flex items-center justify-end text-xs pr-2" style={{ color: chapter.textColor || DEFAULT_TEXT_LINE_COLOR, fontWeight: chapter.textBold ? 700 : 400 }}>
            {fmt(subtotalValue || 0)}
          </span>
        )}
        <span className="flex items-center justify-end pl-2 opacity-0 group-hover:opacity-100 transition-opacity">
          <button onClick={onDelete} className="p-0.5 text-slate-300 hover:text-red-500 rounded transition-colors" title="Borrar línea">
            <Trash2 size={11} />
          </button>
        </span>
      </div>
    );
  }

  return (
    <div data-budget-row data-drag-row-id={chapter.id} className={`grid ${cols} gap-0 divide-x divide-slate-200 pl-3 pr-3 hover:bg-white group ${selected ? "bg-[#E2762D]/[0.08]" : ""}`} onContextMenu={onContextMenu} onMouseDown={onRowMouseDown}>
      <BudgetingDragHandle onMouseDown={onHandleMouseDown} />
      <Link href={`/slate/${draftId}/accounts/${chapter.id}`} className="flex items-center justify-center !border-l-0" title="Entrar">
        <ChevronRight size={13} className="text-slate-300 group-hover:text-[#E2762D] group-hover:translate-x-0.5 transition-all" />
      </Link>
      <input autoFocus={autoFocus} value={code} onChange={(e) => setCode(e.target.value)} onBlur={commit} onKeyDown={handleKeyDown}
        className={`${CELL_INPUT} tabular-nums text-xs pl-2`} />
      <div ref={descWrapRef} className="relative h-full">
        <input value={description} onChange={(e) => setDescription(e.target.value)} onBlur={handleDescriptionBlur} onKeyDown={handleDescriptionKeyDown}
          className={`${CELL_INPUT} text-xs pl-2`} />
        {isCommand && matches.length > 0 && (
          <BudgetingFloatingMenu anchorRef={descWrapRef} className="w-56 bg-white border border-slate-200 rounded-lg shadow-lg py-1">
            {matches.map((c) => (
              <button
                key={c.cmd}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runSlashCommand(c.cmd)}
                className="w-full flex flex-col items-start px-2.5 py-1.5 text-left hover:bg-slate-50"
              >
                <span className="text-xs font-medium" style={{ color: "#E2762D" }}>/{c.cmd}</span>
                <span className="text-[10px] text-slate-400">{c.hint}</span>
              </button>
            ))}
          </BudgetingFloatingMenu>
        )}
      </div>
      <span className="flex items-center">{meta}</span>
      <span className="flex items-center justify-end pl-2 opacity-0 group-hover:opacity-100 transition-opacity">
        <button onClick={onDelete} className="p-0.5 text-slate-300 hover:text-red-500 rounded transition-colors" title="Borrar capítulo">
          <Trash2 size={11} />
        </button>
      </span>
    </div>
  );
}

export default function BudgetingTopPage() {
  const { draftId } = useParams() as { draftId: string };
  const { user } = useUser();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [draft, setDraft] = useState<BudgetingDraft | null>(null);
  const [chapters, setChapters] = useState<BudgetingAccount[]>([]);
  const [subchaptersByChapter, setSubchaptersByChapter] = useState<Record<string, BudgetingSubchapter[]>>({});
  const [linesBySubchapter, setLinesBySubchapter] = useState<Record<string, BudgetingDetailLine[]>>({});
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [search, setSearch] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<DeleteTargets | null>(null);
  // id de la última línea de texto recién creada, para autoenfocarla al aparecer
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  // Menú de clic derecho: la categoría se guarda aparte porque el componente
  // compartido no la conoce, solo hace falta para saber dónde insertar.
  const [chapterMenu, setChapterMenu] = useState<BudgetingRowContextMenuState | null>(null);
  const [chapterMenuCategory, setChapterMenuCategory] = useState<string | null>(null);
  // Selección múltiple de Capítulos (mismo patrón que en Detalle): shift =
  // rango desde la última ancla, cmd/ctrl = suelta una a una. La ancla
  // guarda también la categoría, porque el rango solo tiene sentido dentro
  // de la lista de esa categoría (o la lista plana si no hay categorías).
  const [selectedChapterIds, setSelectedChapterIds] = useState<Set<string>>(new Set());
  const [chapterSelectionAnchor, setChapterSelectionAnchor] = useState<{ id: string; category: string | null } | null>(null);

  // Snapshots / versiones
  const [showSnapshotModal, setShowSnapshotModal] = useState(false);
  const [snapshotLabel, setSnapshotLabel] = useState("");
  const [savingSnapshot, setSavingSnapshot] = useState(false);

  // Reportes: modal único para configurar y descargar Portada/Top
  // Sheet/Detalle (PDF), Excel y .fwb — reemplaza el desplegable "Exportar"
  // de siempre, que apretaba toda esa configuración en un popover pequeño. El
  // botón que lo abre vive en BudgetingShell (junto a "Librería"), visible
  // desde cualquier página del borrador: navega aquí con ?reports=1, y este
  // efecto lo recoge y limpia la URL, igual que "Librería" hace con ?library=.
  const [showReportsModal, setShowReportsModal] = useState(false);
  useEffect(() => {
    if (searchParams.get("reports") === "1") {
      setShowReportsModal(true);
      router.replace(`/slate/${draftId}`, { scroll: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, draftId]);

  // "···" Más acciones: agrupa lo que antes eran 5 iconos sueltos (plantilla,
  // versiones, guardar versión, duplicar) para no saturar la barra superior;
  // "Enviar a proyecto" se queda fuera, como botón propio, por ser la acción
  // principal de cierre de un presupuesto.
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const [fileMenuOpen, setFileMenuOpen] = useState(false);
  const fileMenuRef = useRef<HTMLDivElement>(null);
  const fwbInputRef = useRef<HTMLInputElement>(null);
  const [fwbImport, setFwbImport] = useState<{ fwb: FwbFile; fileName: string } | null>(null);
  const [fwbMode, setFwbMode] = useState<FwbImportMode>("append");
  const [fwbBusy, setFwbBusy] = useState(false);
  const [fwbError, setFwbError] = useState("");
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) setMoreMenuOpen(false);
      if (fileMenuRef.current && !fileMenuRef.current.contains(e.target as Node)) setFileMenuOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  // Guardar como plantilla: estructura reutilizable para arrancar otro borrador
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateError, setTemplateError] = useState("");

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, "budgetingDrafts", draftId),
      (snap) => {
        if (!snap.exists()) { setNotFound(true); setLoading(false); return; }
        setDraft({ id: snap.id, ...snap.data() } as BudgetingDraft);
        setLoading(false);
      },
      () => { setNotFound(true); setLoading(false); }
    );
    return () => unsub();
  }, [draftId]);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, `budgetingDrafts/${draftId}/accounts`), (snap) => {
      setChapters(snap.docs.map((d) => ({ id: d.id, ...d.data() } as BudgetingAccount)));
    });
    return () => unsub();
  }, [draftId]);


  useEffect(() => {
    const unsubs: Record<string, () => void> = {};
    chapters.forEach((c) => {
      unsubs[c.id] = onSnapshot(collection(db, `budgetingDrafts/${draftId}/accounts/${c.id}/subchapters`), (snap) => {
        setSubchaptersByChapter((prev) => ({ ...prev, [c.id]: snap.docs.map((d) => ({ id: d.id, ...d.data() } as BudgetingSubchapter)) }));
      });
    });
    return () => { Object.values(unsubs).forEach((fn) => fn()); };
  }, [chapters, draftId]);

  const allSubchapters = Object.entries(subchaptersByChapter).flatMap(([chapterId, subs]) => subs.map((s) => ({ chapterId, sub: s })));

  useEffect(() => {
    const unsubs: Record<string, () => void> = {};
    allSubchapters.forEach(({ chapterId, sub }) => {
      unsubs[sub.id] = onSnapshot(collection(db, `budgetingDrafts/${draftId}/accounts/${chapterId}/subchapters/${sub.id}/detailLines`), (snap) => {
        setLinesBySubchapter((prev) => ({ ...prev, [sub.id]: snap.docs.map((d) => ({ id: d.id, ...d.data() } as BudgetingDetailLine)) }));
      });
    });
    return () => { Object.values(unsubs).forEach((fn) => fn()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(allSubchapters.map((s) => s.sub.id)), draftId]);

  const catEnabled = categoriesEnabled(draft);
  const cats: BudgetingCategoryDef[] = catEnabled ? resolveCategories(draft) : [];
  const fringes: BudgetingFringe[] = draft?.fringes || [];
  const fringeFolders: BudgetingFolder[] = draft?.fringeFolders || [];
  const fringeVisibility: BudgetingFringeVisibility = draft?.fringeVisibility || DEFAULT_FRINGE_VISIBILITY;
  const scenarios = draft?.scenarios || [];

  // Escenarios: solo una previsualización en vivo, recalcula el total de las
  // líneas con fórmula bajo otro juego de Globales, sin escribir nada. Las
  // líneas sin fórmula (número suelto) no cambian entre escenarios.
  const activeScenarioId = draft?.activeScenarioId || null;
  const scenarioGlobalValues = useMemo(
    () => resolveGlobals(draft?.globals || [], activeScenarioId).values,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(draft?.globals), activeScenarioId]
  );
  const effectiveLines = (subId: string): BudgetingDetailLine[] => {
    const raw = linesBySubchapter[subId] || [];
    if (!activeScenarioId) return raw;
    return raw.map((l) => ({ ...l, total: computeLineTotalForScenario(l, scenarioGlobalValues), units: effectiveLineUnits(l, scenarioGlobalValues) }));
  };
  const setActiveScenario = async (id: string | null) => {
    await updateDoc(doc(db, "budgetingDrafts", draftId), { activeScenarioId: id, updatedAt: serverTimestamp() });
  };

  const fringeAmount = (f: BudgetingFringe, line: BudgetingDetailLine) => computeFringeAmountForLine(f, line);

  const subTotal = (sub: BudgetingSubchapter) => {
    const lines = effectiveLines(sub.id);
    const subScoped = lines.reduce((s, l) => s + (l.fringeIds || [])
      .map((id) => fringes.find((f) => f.id === id))
      .filter((f): f is BudgetingFringe => !!f && f.scope === "subchapter")
      .reduce((s2, f) => s2 + fringeAmount(f, l), 0), 0);
    return subchapterTotal(sub, lines) + subScoped;
  };
  const chapterFringesTotal = (chapterId: string) => {
    const subs = subchaptersByChapter[chapterId] || [];
    let sum = 0;
    for (const sub of subs) {
      for (const l of effectiveLines(sub.id)) {
        for (const id of l.fringeIds || []) {
          const f = fringes.find((fr) => fr.id === id);
          if (f && f.scope === "chapter") sum += fringeAmount(f, l);
        }
      }
    }
    return sum;
  };
  // Cargas sociales con alcance de todo el presupuesto: agrupadas por
  // carpeta en una sola línea de presupuesto (ver groupFringeSumsByFolder);
  // las que no tienen carpeta siguen apareciendo cada una con su propio código.
  const topFringeBreakdown = (() => {
    const sums = new Map<string, number>();
    for (const sub of allSubchapters) {
      for (const l of effectiveLines(sub.sub.id)) {
        for (const id of l.fringeIds || []) {
          const f = fringes.find((fr) => fr.id === id);
          if (!f || f.scope !== "total") continue;
          sums.set(f.id, (sums.get(f.id) || 0) + fringeAmount(f, l));
        }
      }
    }
    return groupFringeSumsByFolder(sums, fringes, fringeFolders);
  })();

  const chaptersByCategory = (categoryId: string | null) => sortByOrder(chapters.filter((c) => c.category === categoryId));
  const chapterTotal = (chapterId: string) => Math.round(((subchaptersByChapter[chapterId] || []).reduce((s, sub) => s + subTotal(sub), 0) + chapterFringesTotal(chapterId)) * 100) / 100;
  const categoryTotal = (categoryId: string) => chaptersByCategory(categoryId).reduce((s, c) => s + chapterTotal(c.id), 0);
  const grandTotalFringes = Math.round(topFringeBreakdown.reduce((s, b) => s + b.amount, 0) * 100) / 100;
  const grandTotal = (catEnabled
    ? cats.reduce((s, c) => s + categoryTotal(c.id), 0)
    : chapters.reduce((s, c) => s + chapterTotal(c.id), 0)) + grandTotalFringes;
  const totalLines = Object.values(linesBySubchapter).reduce((s, lines) => s + lines.length, 0);
  const totalSubchapters = allSubchapters.length;

  const currency = draft?.currency || "EUR";
  const fmt = (n: number) => fmtCurrency(n, currency);

  // ── Recargos, comparación con versiones y coste por día de rodaje ──────
  const markups: BudgetMarkup[] = draft?.markups || [];
  const withMarkups = applyMarkups(grandTotal, markups);
  const saveMarkups = (next: BudgetMarkup[]) => updateDoc(doc(db, "budgetingDrafts", draftId), { markups: next, updatedAt: serverTimestamp() });
  const addMarkup = (label: string, pct: number) => { setMarkupMenu(false); void saveMarkups([...markups, { id: crypto.randomUUID().slice(0, 8), label, pct }]); };

  const [snapshots, setSnapshots] = useState<BudgetingSnapshot[]>([]);
  const [compareId, setCompareId] = useState<string | null>(null);
  useEffect(() => onSnapshot(collection(db, `budgetingDrafts/${draftId}/snapshots`), (snap) => {
    setSnapshots(snap.docs.map((d) => ({ id: d.id, ...d.data() } as BudgetingSnapshot))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)));
  }, () => {}), [draftId]);
  const compareSnap = snapshots.find((x) => x.id === compareId) || null;
  // Totales por capítulo de la versión: los guardados (con cargas) o, en
  // versiones antiguas, la suma de sus líneas.
  const prevTotals = useMemo(() => {
    if (!compareSnap) return null;
    const saved = (compareSnap as BudgetingSnapshot & { chapterTotals?: Record<string, number> }).chapterTotals;
    const m = new Map<string, number>();
    for (const c of compareSnap.chapters) m.set(c.id, saved?.[c.id] ?? c.subchapters.reduce((s, sub) => s + sub.lines.reduce((s2, l) => s2 + (l.total || 0), 0), 0));
    return m;
  }, [compareSnap]);
  const cols = compareSnap ? COLS_CMP : COLS_BASE;
  const levelWidths = useLevelWidths(draftId, "top", draft?.columnWidths);
  const maxChapter = Math.max(0, ...chapters.filter((c) => !c.isTextLine && !c.isSubtotal).map((c) => chapterTotal(c.id)));
  const metaFor = (chapterId: string) => (
    <MetaCell total={chapterTotal(chapterId)} base={grandTotal} max={maxChapter} fmt={fmt}
      prev={prevTotals ? (prevTotals.has(chapterId) ? prevTotals.get(chapterId)! : null) : undefined} />
  );
  const { items: shootDays } = useSlateItems(draftId, "day");
  const [markupMenu, setMarkupMenu] = useState(false);

  const q = search.trim().toLowerCase();
  const matchesSearch = (c: BudgetingAccount) => !q || c.code.toLowerCase().includes(q) || c.description.toLowerCase().includes(q);

  const touchDraft = async () => {
    if (!user) return;
    const now = serverTimestamp();
    await Promise.all([
      updateDoc(doc(db, "budgetingDrafts", draftId), { updatedAt: now }),
      updateDoc(doc(db, `userBudgetingDrafts/${user.uid}/drafts`, draftId), { updatedAt: now }),
    ]);
  };

  // El código y el nombre de una fila de fringes se editan desde su propia
  // línea en el Top Sheet: si la fila es una carpeta (varios fringes
  // fundidos), edita esa carpeta; si es un fringe sin carpeta, edita ese
  // fringe. El importe de la fila no se toca aquí, sale calculado.
  const handleCommitFringeGroup = async (target: FringeGroupTarget, code: string, label: string) => {
    if (target.type === "folder") {
      const folder = fringeFolders.find((fo) => fo.id === target.folderId);
      if (folder && code === (folder.code || "") && label === folder.label) return;
      const next = fringeFolders.map((fo) => (fo.id === target.folderId ? { ...fo, code, label } : fo));
      await updateDoc(doc(db, "budgetingDrafts", draftId), { fringeFolders: next, updatedAt: serverTimestamp() });
    } else {
      const fringe = fringes.find((f) => f.id === target.fringeId);
      if (fringe && code === fringe.code && label === fringe.label) return;
      const next = fringes.map((f) => (f.id === target.fringeId ? { ...f, code, label } : f));
      await updateDoc(doc(db, "budgetingDrafts", draftId), { fringes: next, updatedAt: serverTimestamp() });
    }
    await touchDraft();
  };

  const updateFringeVisibility = async (patch: Partial<BudgetingFringeVisibility>) => {
    await updateDoc(doc(db, "budgetingDrafts", draftId), { fringeVisibility: { ...fringeVisibility, ...patch }, updatedAt: serverTimestamp() });
    await touchDraft();
  };

  const handleDuplicateDraft = async () => {
    if (!draft || !user) return;
    setDuplicating(true);
    try {
      const newName = `${draft.name} (copia)`;
      const newRef = doc(collection(db, "budgetingDrafts"));
      const now = serverTimestamp();
      await setDoc(newRef, {
        name: newName, ownerUid: user.uid, ownerName: user.name, currency: draft.currency,
        createdAt: now, updatedAt: now, sentToProjectId: null, sentToProjectName: null, sentAt: null,
        categoriesEnabled: draft.categoriesEnabled ?? true,
        categories: draft.categories ?? [],
        globals: draft.globals ?? [], globalFolders: draft.globalFolders ?? [],
        fringes: draft.fringes ?? [], fringeFolders: draft.fringeFolders ?? [],
        phases: draft.phases ?? [], exportConfig: draft.exportConfig ?? null,
        detailColumnsConfig: draft.detailColumnsConfig ?? null,
      });
      await setDoc(doc(db, `userBudgetingDrafts/${user.uid}/drafts`, newRef.id), {
        name: newName, updatedAt: now, status: "draft", sentToProjectName: null,
      });
      // Nota: la copia no preserva redirecciones entre líneas (routedTo); se copian como líneas normales, sin redirigir.
      for (const chapter of chapters) {
        const newChapterRef = await addDoc(collection(db, `budgetingDrafts/${newRef.id}/accounts`), {
          code: chapter.code, description: chapter.description, category: chapter.category, createdAt: Timestamp.now(),
          isTextLine: chapter.isTextLine || false, isSubtotal: chapter.isSubtotal || false, textBold: chapter.textBold || false, textColor: chapter.textColor || null,
        });
        for (const sub of subchaptersByChapter[chapter.id] || []) {
          const newSubRef = await addDoc(collection(db, `budgetingDrafts/${newRef.id}/accounts/${newChapterRef.id}/subchapters`), {
            code: sub.code, description: sub.description, createdAt: Timestamp.now(),
            isTextLine: sub.isTextLine || false, isSubtotal: sub.isSubtotal || false, textBold: sub.textBold || false, textColor: sub.textColor || null,
          });
          for (const line of linesBySubchapter[sub.id] || []) {
            await addDoc(collection(db, `budgetingDrafts/${newRef.id}/accounts/${newChapterRef.id}/subchapters/${newSubRef.id}/detailLines`), {
              code: line.code, description: line.description, units: line.units, unitsExpr: line.unitsExpr ?? null, unit: line.unit || "",
              multiplier: line.multiplier, multiplierExpr: line.multiplierExpr ?? null, rate: line.rate, rateExpr: line.rateExpr ?? null, total: line.total,
              notes: line.notes || "", tags: line.tags || [], fringeIds: line.fringeIds || [],
              isTextLine: line.isTextLine || false, isSubtotal: line.isSubtotal || false, textBold: line.textBold || false, textColor: line.textColor || null,
              createdAt: Timestamp.now(),
            });
          }
        }
      }
      router.push(`/slate/${newRef.id}`);
    } catch (e) {
      console.error("[Slate] Error duplicando borrador:", e);
    } finally {
      setDuplicating(false);
    }
  };

  // Las líneas de texto son solo notas dentro de la app: no se mandan a
  // Excel/.fwb (ahí no tienen importe ni código que mostrar). El PDF sí las
  // incluye, con su negrita/color, porque ahí se ve el presupuesto completo
  // tal cual está montado en pantalla.
  const buildReportParams = (includeTextLines: boolean) => ({
    draftName: draft?.name || "Presupuesto",
    currency,
    categoriesEnabled: catEnabled,
    categories: cats,
    chaptersByCategory: (categoryId: string | null) => chaptersByCategory(categoryId)
      .filter((c) => includeTextLines || (!c.isTextLine && !c.isSubtotal))
      .map((c) => ({ id: c.id, code: c.code, description: c.description, isTextLine: c.isTextLine || false, isSubtotal: c.isSubtotal || false, textBold: c.textBold || false, textColor: c.textColor || null })),
    // `subchaptersByChapter`/`linesBySubchapter` vienen de onSnapshot en el
    // orden que Firestore quiera darlos, no en el orden manual de la app
    // (campo `order`): hay que ordenarlos aquí igual que en pantalla, o el
    // export sale con las filas descolocadas frente a lo que se ve.
    subchaptersByChapter: Object.fromEntries(Object.entries(subchaptersByChapter).map(([k, v]) => [k, sortByOrder(v)
      .filter((s) => includeTextLines || (!s.isTextLine && !s.isSubtotal))
      .map((s) => ({
        id: s.id, code: s.code, description: s.description, receivedTotal: s.receivedTotal || 0,
        // Sin valor por defecto en español aquí: si no se ha puesto uno propio,
        // el builder del PDF rellena el texto por defecto en el idioma elegido.
        receivedCode: s.receivedCode || "", receivedLabel: s.receivedLabel || "",
        isTextLine: s.isTextLine || false, isSubtotal: s.isSubtotal || false, textBold: s.textBold || false, textColor: s.textColor || null,
      }))])),
    linesBySubchapter: Object.fromEntries(Object.entries(linesBySubchapter).map(([k, v]) => [k, sortByOrder(v)
      .filter((l) => includeTextLines || (!l.isTextLine && !l.isSubtotal))
      .map((l) => ({
        id: l.id, code: l.code, description: l.description, units: l.units, unit: l.unit, multiplier: l.multiplier, rate: l.rate, total: l.total,
        notes: l.notes, tags: l.tags, fringeIds: l.fringeIds || [],
        routedTo: l.routedTo ? { subchapterCode: l.routedTo.subchapterCode } : null,
        isTextLine: l.isTextLine || false, isSubtotal: l.isSubtotal || false, textBold: l.textBold || false, textColor: l.textColor || null,
      }))])),
    fringes,
    fringeFolders,
    units: draft?.units ?? DEFAULT_UNITS,
    projectInfo: draft?.projectInfo,
    grandTotal,
    markups: withMarkups.rows.map((m) => ({ label: m.label, pct: m.pct, amount: m.amount })),
    exportConfig: draft?.exportConfig,
  });
  const reportParams = () => buildReportParams(false);
  const pdfReportParams = () => buildReportParams(true);

  const handleExportFwb = () => {
    if (!draft) return;
    const { draftName, ...rest } = reportParams();
    const fwb = buildFwbFromDraft({ name: draftName, ...rest });
    downloadFwb(fwb, draft.name.replace(/[^\w\-]+/g, "_"));
  };
  const handlePickFwb = async (file: File) => {
    setFwbError("");
    try {
      const fwb = parseFwbText(await file.text());
      setFwbMode(chapters.length ? "append" : "replace");
      setFwbImport({ fwb, fileName: file.name });
    } catch (e: any) {
      setFwbImport(null);
      setFwbError(e?.message || "No se pudo leer el archivo");
    }
  };
  const handleImportFwb = async () => {
    if (!fwbImport || !draft) return;
    setFwbBusy(true);
    setFwbError("");
    try {
      await importFwbIntoDraft(draftId, fwbImport.fwb, fwbMode, {
        chapters: chapters.map((c) => ({ id: c.id, code: c.code })),
        subsByChapter: Object.fromEntries(Object.entries(subchaptersByChapter).map(([k, v]) => [k, v.map((sc) => ({ id: sc.id, code: sc.code }))])),
        categoryIds: cats.map((c) => c.id),
      });
      setFwbImport(null);
    } catch (e: any) {
      setFwbError(e?.message || "No se pudo importar");
    } finally {
      setFwbBusy(false);
    }
  };
  const handleExportExcel = () => downloadBudgetExcel(reportParams());
  const handleExportPdf = (watermark?: string) => downloadBudgetPdf({ ...pdfReportParams(), watermark });

  // ── Guardar como plantilla: misma estructura que un .fwb, pero se queda
  // guardada en la cuenta del usuario para arrancar otro borrador desde ahí. ──
  const handleSaveTemplate = async () => {
    if (!user || !draft || !templateName.trim()) return;
    setSavingTemplate(true);
    setTemplateError("");
    try {
      const { draftName, ...rest } = reportParams();
      const structure = buildFwbFromDraft({ name: templateName.trim(), ...rest });
      await addDoc(collection(db, `userBudgetingTemplates/${user.uid}/templates`), {
        name: templateName.trim(),
        structure,
        chapterCount: chapters.length,
        lineCount: totalLines,
        createdAt: Timestamp.now(),
      });
      setShowTemplateModal(false);
      setTemplateName("");
    } catch (e: any) {
      console.error("[Slate] Error guardando plantilla:", e);
      setTemplateError(e?.message || "No se pudo guardar la plantilla");
    } finally {
      setSavingTemplate(false);
    }
  };

  const exportConfig: BudgetingExportConfig = normalizeExportConfig(draft?.exportConfig);
  const updateExportConfig = async (patch: Partial<Omit<BudgetingExportConfig, "fields">> & { fields?: Partial<BudgetingExportConfig["fields"]> }) => {
    const next: BudgetingExportConfig = { ...exportConfig, ...patch, fields: { ...exportConfig.fields, ...(patch.fields || {}) } };
    await updateDoc(doc(db, "budgetingDrafts", draftId), { exportConfig: next, updatedAt: serverTimestamp() });
  };

  // ── Datos de producción para la portada del PDF (ver lib/budgetingReports.ts
  // y BudgetingReportsModal, que trae su propio formulario/estado local). ──
  const projectInfo: BudgetingProjectInfo = draft?.projectInfo || {};
  const handleSaveProjectInfo = async (info: BudgetingProjectInfo) => {
    await updateDoc(doc(db, "budgetingDrafts", draftId), { projectInfo: info, updatedAt: serverTimestamp() });
  };

  // ── Snapshots / versiones: foto congelada del árbol, sin duplicar el borrador ──
  const handleSaveSnapshot = async () => {
    if (!user || !snapshotLabel.trim()) return;
    setSavingSnapshot(true);
    try {
      // Mismo orden que en pantalla (campo `order`), no el que devuelva
      // Firestore, para que el comparador de versiones no salga descolocado.
      const tree = sortByOrder(chapters).map((chapter) => ({
        id: chapter.id, code: chapter.code, description: chapter.description, category: chapter.category,
        subchapters: sortByOrder(subchaptersByChapter[chapter.id] || []).map((sub) => ({
          id: sub.id, code: sub.code, description: sub.description,
          lines: sortByOrder(linesBySubchapter[sub.id] || []).map((l) => ({ id: l.id, code: l.code, description: l.description, total: l.total || 0 })),
        })),
      }));
      await addDoc(collection(db, `budgetingDrafts/${draftId}/snapshots`), {
        label: snapshotLabel.trim(), createdAt: Timestamp.now(), createdBy: user.uid, grandTotal, chapters: tree,
        chapterTotals: Object.fromEntries(chapters.map((c) => [c.id, chapterTotal(c.id)])),
      });
      setShowSnapshotModal(false);
      setSnapshotLabel("");
    } finally {
      setSavingSnapshot(false);
    }
  };

  // ── Capítulos: fila siempre editable, sin modal ─────────────────────────
  const handleCommitChapter = async (chapter: BudgetingAccount, code: string, description: string) => {
    if (code === chapter.code && description === chapter.description) return;
    await updateDoc(doc(db, `budgetingDrafts/${draftId}/accounts`, chapter.id), { code, description });
    await touchDraft();
  };

  // ── Línea de texto / subtotal (mismo doc de capítulo, marcado con
  // isTextLine/isSubtotal, para poder intercalarlas entre capítulos reales).
  // Se insertan justo debajo de la fila donde se abrió el menú contextual. ──
  const handleInsertChapter = async (afterId: string | null, category: string | null, kind: "item" | "text" | "subtotal") => {
    const siblings = chaptersByCategory(category);
    const order = orderAfter(siblings, afterId);
    const base: Record<string, unknown> = { category, order, createdAt: Timestamp.now(), code: "", description: "" };
    if (kind === "text") Object.assign(base, { isTextLine: true, textBold: false, textColor: DEFAULT_TEXT_LINE_COLOR });
    if (kind === "subtotal") Object.assign(base, { description: "Subtotal", isSubtotal: true, textBold: true, textColor: DEFAULT_TEXT_LINE_COLOR });
    const ref = await addDoc(collection(db, `budgetingDrafts/${draftId}/accounts`), base);
    await touchDraft();
    setJustAddedId(ref.id);
  };
  /** Primera fila de una categoría (o de la lista plana) vacía: se crea de verdad en cuanto se escribe algo, no antes (ver BudgetingPhantomRow). */
  const handleCreateChapterFromPhantom = async (category: string | null, code: string, description: string) => {
    const ref = await addDoc(collection(db, `budgetingDrafts/${draftId}/accounts`), { category, order: orderAfter([], null), createdAt: Timestamp.now(), code, description });
    await touchDraft();
    setJustAddedId(ref.id);
  };
  const handleCommitTextChapter = async (chapter: BudgetingAccount, patch: { description?: string; textBold?: boolean; textColor?: string }) => {
    await updateDoc(doc(db, `budgetingDrafts/${draftId}/accounts`, chapter.id), patch);
    await touchDraft();
  };
  /** Suma de los capítulos normales desde el subtotal anterior (o el principio) hasta `subtotalId`, dentro de la misma categoría. */
  const chapterSubtotalValue = (category: string | null, subtotalId: string): number => {
    const siblings = chaptersByCategory(category);
    const idx = siblings.findIndex((c) => c.id === subtotalId);
    if (idx < 0) return 0;
    let sum = 0;
    for (let i = idx - 1; i >= 0; i--) {
      const c = siblings[i];
      if (c.isSubtotal) break;
      if (!c.isTextLine) sum += chapterTotal(c.id);
    }
    return Math.round(sum * 100) / 100;
  };

  // Arrastrar y soltar (ver hooks/useRowDrag.ts): solo hay que tocar el
  // documento arrastrado, `orderAfter` calcula un hueco entre sus nuevos
  // vecinos sin reescribir el `order` de nadie más. Un único callback para
  // toda la página (no uno por categoría) porque el hook ya no necesita que
  // cada fila traiga su propio onDrop: la categoría del capítulo arrastrado
  // se mira aquí mismo a partir de su id.
  const chapterDrag = useRowDrag(async (chapterId, dragOver) => {
    if (!dragOver) return;
    const chapter = chapters.find((c) => c.id === chapterId);
    if (!chapter) return;
    const category = chapter.category;
    const siblings = chaptersByCategory(category).filter((c) => c.id !== chapterId);
    const afterId = resolveDragAfterId(siblings, chapterId, dragOver);
    const order = orderAfter(siblings, afterId);
    await updateDoc(doc(db, `budgetingDrafts/${draftId}/accounts`, chapterId), { order });
    await touchDraft();
  });

  // ── Copiar/cortar/pegar uno o varios Capítulos enteros, con sus Cuentas y
  // líneas de Detalle (mismo árbol que handleDuplicateDraft, incluida la
  // simplificación de no preservar `routedTo` entre líneas al copiar).
  // Portapapeles compartido con Detalle: mismo mecanismo, "kind" distinto. ──
  const chapterToClipboardData = (chapter: BudgetingAccount): ChapterClipboardData => ({
    code: chapter.code, description: chapter.description,
    isTextLine: chapter.isTextLine || false, isSubtotal: chapter.isSubtotal || false,
    textBold: chapter.textBold || false, textColor: chapter.textColor || null,
    subchapters: (subchaptersByChapter[chapter.id] || []).map((sub) => ({
      code: sub.code, description: sub.description,
      isTextLine: sub.isTextLine || false, isSubtotal: sub.isSubtotal || false,
      textBold: sub.textBold || false, textColor: sub.textColor || null,
      lines: (linesBySubchapter[sub.id] || []).map((line) => ({
        code: line.code, description: line.description, units: line.units, unitsExpr: line.unitsExpr ?? null, unit: line.unit || "",
        multiplier: line.multiplier, multiplierExpr: line.multiplierExpr ?? null, rate: line.rate, rateExpr: line.rateExpr ?? null, total: line.total,
        notes: line.notes || "", tags: line.tags || [], fringeIds: line.fringeIds || [],
        isTextLine: line.isTextLine || false, isSubtotal: line.isSubtotal || false, textBold: line.textBold || false, textColor: line.textColor || null,
      })),
    })),
  });

  const handleCopyChapters = (list: BudgetingAccount[]) => {
    if (list.length === 0) return;
    setBudgetingClipboard<ChapterClipboardData[]>({ kind: "chapter", mode: "copy", data: list.map(chapterToClipboardData) });
  };

  const handleCutChapters = async (list: BudgetingAccount[]) => {
    if (list.length === 0) return;
    setBudgetingClipboard<ChapterClipboardData[]>({ kind: "chapter", mode: "cut", data: list.map(chapterToClipboardData) });
    setSaving(true);
    try {
      for (const chapter of list) {
        const subs = subchaptersByChapter[chapter.id] || [];
        for (const sub of subs) {
          const lines = linesBySubchapter[sub.id] || [];
          await Promise.all(lines.map((l) => deleteDoc(doc(db, `budgetingDrafts/${draftId}/accounts/${chapter.id}/subchapters/${sub.id}/detailLines`, l.id))));
          await deleteDoc(doc(db, `budgetingDrafts/${draftId}/accounts/${chapter.id}/subchapters`, sub.id));
        }
        await deleteDoc(doc(db, `budgetingDrafts/${draftId}/accounts`, chapter.id));
      }
      await touchDraft();
      setSelectedChapterIds(new Set());
    } finally {
      setSaving(false);
    }
  };

  /** Pega todos los Capítulos del portapapeles, con sus Cuentas y líneas, justo debajo de `afterId` (o al principio si es null), dentro de `category`. */
  const handlePasteChapters = async (afterId: string | null, category: string | null) => {
    const clip = getBudgetingClipboard<ChapterClipboardData[]>("chapter");
    if (!clip || clip.data.length === 0) return;
    setSaving(true);
    try {
      const cursor: { id: string; order?: number; createdAt?: Timestamp | null }[] =
        sortByOrder(chaptersByCategory(category)).map((c) => ({ id: c.id, order: c.order, createdAt: c.createdAt }));
      let anchorId = afterId;
      let firstNewId: string | null = null;
      for (const src of clip.data) {
        const order = orderAfter(cursor, anchorId);
        const chapterRef = await addDoc(collection(db, `budgetingDrafts/${draftId}/accounts`), {
          code: src.code, description: src.description, category, order, createdAt: Timestamp.now(),
          isTextLine: src.isTextLine, isSubtotal: src.isSubtotal, textBold: src.textBold, textColor: src.textColor,
        });
        for (const sub of src.subchapters) {
          const subRef = await addDoc(collection(db, `budgetingDrafts/${draftId}/accounts/${chapterRef.id}/subchapters`), {
            code: sub.code, description: sub.description, createdAt: Timestamp.now(),
            isTextLine: sub.isTextLine, isSubtotal: sub.isSubtotal, textBold: sub.textBold, textColor: sub.textColor,
          });
          for (const line of sub.lines) {
            await addDoc(collection(db, `budgetingDrafts/${draftId}/accounts/${chapterRef.id}/subchapters/${subRef.id}/detailLines`), {
              code: line.code, description: line.description, units: line.units, unitsExpr: line.unitsExpr, unit: line.unit,
              multiplier: line.multiplier, multiplierExpr: line.multiplierExpr, rate: line.rate, rateExpr: line.rateExpr, total: line.total,
              notes: line.notes, tags: line.tags, fringeIds: line.fringeIds,
              isTextLine: line.isTextLine, isSubtotal: line.isSubtotal, textBold: line.textBold, textColor: line.textColor,
              createdAt: Timestamp.now(),
            });
          }
        }
        cursor.splice(cursor.findIndex((c) => c.id === anchorId) + 1, 0, { id: chapterRef.id, order });
        anchorId = chapterRef.id;
        if (!firstNewId) firstNewId = chapterRef.id;
      }
      await touchDraft();
      if (firstNewId) setJustAddedId(firstNewId);
      setSelectedChapterIds(new Set());
      if (clip.mode === "cut") clearBudgetingClipboard();
    } finally {
      setSaving(false);
    }
  };

  // ── Selección múltiple sobre las filas visibles de una categoría (o la
  // lista plana): shift extiende el rango desde la última ancla, cmd/ctrl
  // suelta una a una, clic normal la limpia sin robar el foco. ─────────────
  const handleChapterMouseDown = (chapter: BudgetingAccount, category: string | null, visible: BudgetingAccount[], e: React.MouseEvent) => {
    // Solo el botón izquierdo: el derecho también dispara mousedown antes del
    // contextmenu, y si no se ignora aquí, el clic derecho para copiar/cortar
    // varios capítulos los deseleccionaba justo antes de abrir el menú.
    if (e.button !== 0) return;
    if (e.shiftKey) {
      e.preventDefault();
      (document.activeElement as HTMLElement | null)?.blur();
      const anchor = chapterSelectionAnchor && chapterSelectionAnchor.category === category ? chapterSelectionAnchor.id : chapter.id;
      const anchorIdx = visible.findIndex((c) => c.id === anchor);
      const clickedIdx = visible.findIndex((c) => c.id === chapter.id);
      if (anchorIdx < 0 || clickedIdx < 0) { setSelectedChapterIds(new Set([chapter.id])); setChapterSelectionAnchor({ id: chapter.id, category }); return; }
      const [from, to] = anchorIdx < clickedIdx ? [anchorIdx, clickedIdx] : [clickedIdx, anchorIdx];
      setSelectedChapterIds(new Set(visible.slice(from, to + 1).map((c) => c.id)));
    } else if (e.metaKey || e.ctrlKey) {
      e.preventDefault();
      (document.activeElement as HTMLElement | null)?.blur();
      setSelectedChapterIds((prev) => {
        const next = new Set(prev);
        if (next.has(chapter.id)) next.delete(chapter.id); else next.add(chapter.id);
        return next;
      });
      setChapterSelectionAnchor({ id: chapter.id, category });
    } else {
      // Clic normal: no roba el foco, pero recuerda esta fila como
      // referencia para un Shift+clic posterior ("de la primera a la
      // última" empezando con un clic normal en la primera).
      setChapterSelectionAnchor({ id: chapter.id, category });
      if (selectedChapterIds.size > 0) setSelectedChapterIds(new Set());
    }
  };

  // Cmd/Ctrl+C/X/V sobre la selección múltiple, igual que en Detalle: se
  // ignora si el foco está en un input/textarea.
  useEffect(() => {
    const isEditable = (el: Element | null) => !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || (el as HTMLElement).isContentEditable);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && selectedChapterIds.size > 0 && !isEditable(document.activeElement)) {
        setSelectedChapterIds(new Set());
        setChapterSelectionAnchor(null);
        return;
      }
      if (!(e.metaKey || e.ctrlKey) || isEditable(document.activeElement)) return;
      const key = e.key.toLowerCase();
      if ((key === "c" || key === "x") && selectedChapterIds.size === 0) return;
      const category = chapterSelectionAnchor?.category ?? null;
      const visible = chaptersByCategory(category);
      if (key === "c") {
        e.preventDefault();
        handleCopyChapters(visible.filter((c) => selectedChapterIds.has(c.id)));
      } else if (key === "x") {
        e.preventDefault();
        handleCutChapters(visible.filter((c) => selectedChapterIds.has(c.id)));
      } else if (key === "v") {
        const clip = getBudgetingClipboard<ChapterClipboardData[]>("chapter");
        if (!clip) return;
        e.preventDefault();
        const selectedVisible = visible.filter((c) => selectedChapterIds.has(c.id));
        const anchorId = selectedVisible.length > 0 ? selectedVisible[selectedVisible.length - 1].id : (visible.length > 0 ? visible[visible.length - 1].id : null);
        handlePasteChapters(anchorId, category);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedChapterIds, chapterSelectionAnchor, chapters]);

  // Clic derecho sobre un capítulo que ya forma parte de la selección actúa
  // sobre toda la selección; sobre uno suelto, solo sobre ese (igual que en
  // Detalle/Finder/Sheets). Compartido por la vista categorizada y la plana.
  const openChapterMenu = (chapter: BudgetingAccount, category: string | null, visible: BudgetingAccount[], e: React.MouseEvent) => {
    e.preventDefault();
    setChapterMenuCategory(category);
    const targetChapters = selectedChapterIds.has(chapter.id) && selectedChapterIds.size > 1
      ? visible.filter((c) => selectedChapterIds.has(c.id))
      : [chapter];
    const canPaste = !!getBudgetingClipboard<ChapterClipboardData[]>("chapter");
    setChapterMenu({
      x: e.clientX, y: e.clientY, rowId: chapter.id,
      style: (targetChapters.length === 1 && (chapter.isTextLine || chapter.isSubtotal)) ? {
        bold: !!chapter.textBold, color: chapter.textColor || DEFAULT_TEXT_LINE_COLOR,
        onChangeBold: (v) => handleCommitTextChapter(chapter, { textBold: v }),
        onChangeColor: (c) => handleCommitTextChapter(chapter, { textColor: c }),
      } : undefined,
      onDelete: () => setDeleteTarget(targetChapters.map((c) => ({ chapterId: c.id, label: c.description }))),
      onCopy: () => handleCopyChapters(targetChapters),
      onCut: () => handleCutChapters(targetChapters),
      onPaste: canPaste ? () => handlePasteChapters(chapter.id, category) : undefined,
    });
  };

  // El icono de papelera de una fila: si esa fila forma parte de la
  // selección múltiple activa, borra toda la selección; si no, solo esa.
  const deleteTargetsFor = (chapter: BudgetingAccount, visible: BudgetingAccount[]): DeleteTargets =>
    (selectedChapterIds.has(chapter.id) && selectedChapterIds.size > 1
      ? visible.filter((c) => selectedChapterIds.has(c.id))
      : [chapter]
    ).map((c) => ({ chapterId: c.id, label: c.description }));

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteTarget.length === 0) return;
    setSaving(true);
    try {
      for (const target of deleteTarget) {
        const subs = subchaptersByChapter[target.chapterId] || [];
        for (const sub of subs) {
          const lines = linesBySubchapter[sub.id] || [];
          await Promise.all(lines.map((l) => deleteDoc(doc(db, `budgetingDrafts/${draftId}/accounts/${target.chapterId}/subchapters/${sub.id}/detailLines`, l.id))));
          await deleteDoc(doc(db, `budgetingDrafts/${draftId}/accounts/${target.chapterId}/subchapters`, sub.id));
        }
        await deleteDoc(doc(db, `budgetingDrafts/${draftId}/accounts`, target.chapterId));
      }
      await touchDraft();
      setDeleteTarget(null);
      setSelectedChapterIds(new Set());
    } finally {
      setSaving(false);
    }
  };


  // ── Render ───────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-slate-700" />
      </div>
    );
  }

  if (notFound || !draft || draft.ownerUid !== user?.uid) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-6">
        <AlertCircle size={28} className="text-slate-300" />
        <p className="text-sm text-slate-500">Este presupuesto no existe o no tienes acceso.</p>
      </div>
    );
  }

  const days = shootDays.length;
  const budgetFooter = (
    <div className="border-t border-slate-300 bg-[#FAFAF9] py-0.5">
      <div className={`grid ${cols} items-center pl-3 pr-3 py-1`}>
        <span /><span /><span />
        <span className="pl-2 text-xs font-semibold text-slate-900">{markups.length ? "Total costes" : "Total"}</span>
        <span className="whitespace-nowrap pr-2 text-right text-xs font-semibold tabular-nums text-slate-900">{fmt(grandTotal)}</span>
        <span />
      </div>
      {withMarkups.rows.map((m) => (
        <MarkupRow key={m.id} m={m} amount={m.amount} fmt={fmt} cols={cols}
          onChange={(patch) => saveMarkups(markups.map((x) => (x.id === m.id ? { ...x, ...patch } : x)))}
          onDelete={() => saveMarkups(markups.filter((x) => x.id !== m.id))} />
      ))}
      <div className={`grid ${cols} items-center pl-3 pr-3`}>
        <span /><span />
        <span className="relative col-span-2 pl-1">
          <button onClick={() => setMarkupMenu((o) => !o)} className="flex items-center gap-1 px-1 py-1 text-[11.5px] font-medium text-slate-400 transition-colors hover:text-[#E2762D]">
            <Plus size={12} /> Recargo
          </button>
          {markupMenu && (
            <div className="absolute left-0 top-full z-30 mt-1 w-60 border border-slate-200 bg-white py-1 shadow-lg" onMouseLeave={() => setMarkupMenu(false)}>
              {MARKUP_PRESETS.filter((pr) => !markups.some((m) => m.label === pr.label)).map((pr) => (
                <button key={pr.label} onClick={() => addMarkup(pr.label, pr.pct)} className="flex w-full items-center justify-between px-3 py-2 text-xs text-slate-700 hover:bg-slate-50">
                  {pr.label}<span className="tabular-nums text-slate-400">{String(pr.pct).replace(".", ",")} %</span>
                </button>
              ))}
              <button onClick={() => addMarkup("Otro recargo", 0)} className="flex w-full items-center px-3 py-2 text-xs text-slate-700 hover:bg-slate-50">Otro</button>
            </div>
          )}
        </span>
      </div>
      {markups.length > 0 && (
        <div className={`grid ${cols} items-center border-t border-slate-200 pl-3 pr-3 py-2.5`}>
          <span /><span /><span />
          <span className="pl-2 text-[13px] font-bold text-slate-900">Total presupuesto</span>
          <span className="whitespace-nowrap pr-2 text-right text-[13px] font-bold tabular-nums text-slate-900">{fmt(withMarkups.total)}</span>
          <span />
        </div>
      )}
      {days > 0 && (
        <div className={`grid ${cols} items-center pl-3 pr-3 pb-1`}>
          <span /><span /><span />
          <Link href={`/slate/${draftId}/plan`} className="pl-2 text-[11.5px] text-slate-500 hover:text-[#E2762D]">Por día de rodaje · {days} {days === 1 ? "día" : "días"} en el plan</Link>
          <span className="whitespace-nowrap pr-2 text-right text-[11.5px] tabular-nums text-slate-500">{fmt(withMarkups.total / days)}</span>
          <span />
        </div>
      )}
    </div>
  );

  const amtChars = Math.max(fmt(withMarkups.total).length, fmt(grandTotal).length, ...[...(prevTotals?.values() || [])].map((v) => fmt(v).length)) + 1;
  const codeChars = Math.max(6, ...chapters.map((c) => (c.code || "").length));
  const lw = levelWidths.widths;
  const widthVars = {
    ["--c-code" as string]: `${lw.code ?? autoColumnPx(codeChars, 72)}px`,
    ["--c-desc" as string]: lw.description != null ? `${lw.description}px` : "minmax(0,1fr)",
    ["--c-end" as string]: lw.description != null ? "minmax(40px,1fr)" : "40px",
    ["--amt" as string]: `${lw.total ?? autoColumnPx(amtChars, 110)}px`,
  };
  return (
    <div className="w-full px-8 2xl:px-12 pb-20 pt-8" style={widthVars}>
      {/* Cabecera como el resto de secciones de Slate */}
      <div className="mb-6 flex min-h-[36px] flex-wrap items-center gap-3">
        <h1 className="text-[22px] font-semibold tracking-tight text-slate-900">Presupuesto</h1>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {scenarios.length > 0 && (
            <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-[#F7F7F8] p-0.5" title="Vista previa de escenario: no cambia lo guardado">
              <button onClick={() => setActiveScenario(null)} className={`rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors ${!activeScenarioId ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>Real</button>
              {scenarios.map((sc) => (
                <button key={sc.id} onClick={() => setActiveScenario(sc.id)} className={`rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors ${activeScenarioId === sc.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>{sc.label}</button>
              ))}
            </div>
          )}

          {snapshots.length > 0 && (
            <label className="flex h-[34px] items-center gap-2 rounded-lg border border-slate-200 bg-white pl-2.5 pr-1 text-[12px] text-slate-500" title="Comparar cada capítulo con una versión guardada">
              <GitCompare size={13} className={compareSnap ? "text-[#E2762D]" : "text-slate-400"} />
              <SlateSelect value={compareId || ""} onChange={(v) => setCompareId(v || null)} ariaLabel="Comparar con versión" placeholder="Comparar con…" clearable align="right"
                options={snapshots.map((sn) => ({ value: sn.id, label: sn.label }))} className="font-medium" />
            </label>
          )}

          <div className="relative w-48">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar capítulo"
              className="h-[34px] w-full rounded-lg border border-slate-200 pl-8 pr-2 text-[12.5px] text-slate-700 outline-none focus:border-[#E2762D]" />
          </div>

          <Link href={`/slate/${draftId}/personal`} className={HDR_BTN}>
            <UsersRound size={14} /> Personal
          </Link>

          {/* Archivo: entrada/salida y compartir */}
          <div ref={fileMenuRef} className="relative">
            <button onClick={() => { setFileMenuOpen((o) => !o); setMoreMenuOpen(false); }} className={HDR_BTN} aria-haspopup="menu">
              Archivo <ChevronDown size={13} className="text-slate-400" />
            </button>
            {fileMenuOpen && (
              <div className={MENU_BOX}>
                <p className={MENU_LABEL}>Importar</p>
                <button onClick={() => { setFileMenuOpen(false); fwbInputRef.current?.click(); }} className={MENU_ITEM}>
                  <Upload size={13} className="text-slate-400" /> Importar .fwb
                </button>
                <p className={MENU_LABEL}>Exportar</p>
                <button onClick={() => { setFileMenuOpen(false); handleExportFwb(); }} className={MENU_ITEM}>
                  <Download size={13} className="text-slate-400" /> Descargar .fwb
                </button>
                <button onClick={() => { setFileMenuOpen(false); setShowReportsModal(true); }} className={MENU_ITEM}>
                  <FileText size={13} className="text-slate-400" /> Reportes PDF y Excel
                </button>
                <p className={MENU_LABEL}>Compartir</p>
                <button onClick={() => { setFileMenuOpen(false); setShowShareModal(true); }} className={MENU_ITEM}>
                  <Link2 size={13} className="text-slate-400" /> Enlace de lectura
                </button>
              </div>
            )}
          </div>

          {/* Versiones: copias, plantilla y duplicado */}
          <div ref={moreMenuRef} className="relative">
            <button onClick={() => { setMoreMenuOpen((o) => !o); setFileMenuOpen(false); }} className={HDR_BTN} aria-haspopup="menu">
              Versiones <ChevronDown size={13} className="text-slate-400" />
            </button>
            {moreMenuOpen && (
              <div className={MENU_BOX}>
                <p className={MENU_LABEL}>Versiones</p>
                <button onClick={() => { setMoreMenuOpen(false); setShowSnapshotModal(true); }} className={MENU_ITEM}>
                  <Check size={13} className="text-slate-400" /> Guardar versión
                </button>
                <Link href="?library=versions" onClick={() => setMoreMenuOpen(false)} className={MENU_ITEM}>
                  <History size={13} className="text-slate-400" /> Ver versiones
                </Link>
                <p className={MENU_LABEL}>Copias</p>
                <button onClick={() => { setMoreMenuOpen(false); setTemplateError(""); setShowTemplateModal(true); }} className={MENU_ITEM}>
                  <BookmarkPlus size={13} className="text-slate-400" /> Guardar como plantilla
                </button>
                <button onClick={() => { setMoreMenuOpen(false); handleDuplicateDraft(); }} disabled={duplicating} className={`${MENU_ITEM} disabled:opacity-50`}>
                  <Copy size={13} className="text-slate-400" /> {duplicating ? "Duplicando..." : "Duplicar presupuesto"}
                </button>
              </div>
            )}
          </div>
          <input ref={fwbInputRef} type="file" accept=".fwb,application/json" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) handlePickFwb(f); }} />
        </div>
      </div>

      {fwbError && !fwbImport && (
        <div className="mb-3 flex items-center gap-2 text-[12px] text-red-600">
          <AlertCircle size={13} /> {fwbError}
          <button onClick={() => setFwbError("")} className="text-slate-400 hover:text-slate-700"><X size={12} /></button>
        </div>
      )}

      {activeScenarioId && (
        <div className="mb-3 flex items-center gap-1.5 text-[12px] font-medium text-[#E2762D]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#E2762D]" />
          Escenario «{scenarios.find((sc) => sc.id === activeScenarioId)?.label}»: los importes son una simulación, no se ha guardado nada.
        </div>
      )}

      <div className="border border-slate-300">
        <div className={`grid ${cols} gap-0 pl-3 pr-3 border-b border-slate-300 divide-x divide-slate-200 text-[10px] font-semibold uppercase tracking-wide text-slate-500 bg-[#F3F3F1]`}>
          <span></span>
          <span className="!border-l-0"></span>
          <ColumnHeader col="code" label="Código" lw={levelWidths} className="flex items-center py-1.5 pl-2" />
          <ColumnHeader col="description" label="Descripción" lw={levelWidths} className="flex items-center py-1.5 pl-2" />
          <span className={`grid ${compareSnap ? META_CMP : META_BASE} items-center`}>
            {compareSnap && <span className="truncate py-1.5 pr-2 text-right" title={compareSnap.label}>{compareSnap.label}</span>}
            {compareSnap && <span className="py-1.5 pr-2 text-right">Diferencia</span>}
            <ColumnHeader col="total" label="Total" lw={levelWidths} className="flex items-center justify-end py-1.5 pr-2" />
          </span>
          <span className="flex items-center justify-end pl-2">
            <BudgetingColumnsMenu title="Columnas">
              <label className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-700">Mostrar cargas sociales</span>
                <input type="checkbox" checked={fringeVisibility.topSheet} onChange={(e) => updateFringeVisibility({ topSheet: e.target.checked })} className="accent-[#E2762D]" />
              </label>
            </BudgetingColumnsMenu>
          </span>
        </div>
        {catEnabled && cats.length > 0 ? (
          <>
            {cats.map((cat) => {
              const catChapters = chaptersByCategory(cat.id).filter(matchesSearch);
              if (q && catChapters.length === 0) return null;
              return (
                <div key={cat.id} className="border-b border-slate-100 last:border-0">
                  <div className="flex items-center gap-2 px-4 py-2 bg-slate-50/70">
                    {cat.code && <span className="text-[10px] font-mono text-slate-400">{cat.code}</span>}
                    <span className="text-xs font-semibold" style={{ color: "#1D201F" }}>{cat.label}</span>
                    <span className="text-[10px] text-slate-400 ml-auto">{fmt(categoryTotal(cat.id))}</span>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {catChapters.map((chapter) => (
                      <ChapterRow
                        key={chapter.id}
                        chapter={chapter}
                        draftId={draftId}
                        fmt={fmt}
                        total={chapterTotal(chapter.id)}
                        cols={cols}
                        meta={metaFor(chapter.id)}
                        subtotalValue={chapter.isSubtotal ? chapterSubtotalValue(cat.id, chapter.id) : undefined}
                        autoFocus={chapter.id === justAddedId}
                        selected={selectedChapterIds.has(chapter.id)}
                        onCommit={(code, description) => handleCommitChapter(chapter, code, description)}
                        onCommitTextLine={(patch) => handleCommitTextChapter(chapter, patch)}
                        onHandleMouseDown={chapterDrag.onHandleMouseDown(chapter.id)}
                        onDelete={() => setDeleteTarget(deleteTargetsFor(chapter, catChapters))}
                        onCreateTextAfter={() => handleInsertChapter(chapter.id, cat.id, "text")}
                        onCreateSubtotalAfter={() => handleInsertChapter(chapter.id, cat.id, "subtotal")}
                        onContextMenu={(e) => openChapterMenu(chapter, cat.id, catChapters, e)}
                        onRowMouseDown={(e) => handleChapterMouseDown(chapter, cat.id, catChapters, e)}
                      />
                    ))}
                    {catChapters.length === 0 && (
                      q ? (
                        <div className="px-3 py-3 text-[10px] text-slate-300 italic select-none">Sin resultados</div>
                      ) : (
                        <BudgetingPhantomRow
                          cols={cols}
                          fmt={fmt}
                          onCreate={(code, description) => handleCreateChapterFromPhantom(cat.id, code, description)}
                          onCreateText={() => handleInsertChapter(null, cat.id, "text")}
                          onCreateSubtotal={() => handleInsertChapter(null, cat.id, "subtotal")}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setChapterMenuCategory(cat.id);
                            setChapterMenu({ x: e.clientX, y: e.clientY, rowId: null, onPaste: getBudgetingClipboard<ChapterClipboardData[]>("chapter") ? () => handlePasteChapters(null, cat.id) : undefined });
                          }}
                        />
                      )
                    )}
                  </div>
                </div>
              );
            })}

            {fringeVisibility.topSheet && topFringeBreakdown.length > 0 && (
              <div className="border-t border-slate-200">
                <p className="text-[10px] font-medium text-slate-400 uppercase tracking-wide px-4 pt-2 pb-1">Cargas sociales de todo el presupuesto</p>
                <div className="divide-y divide-slate-100">
                  {topFringeBreakdown.map((row) => (
                    <BudgetingFringeLineRow
                      key={row.target.type === "folder" ? `folder:${row.target.folderId}` : `fringe:${row.target.fringeId}`}
                      code={row.code}
                      label={row.label}
                      amount={row.amount}
                      target={row.target}
                      fmt={fmt}
                      draftId={draftId}
                      cols={cols}
                      tooltip="Carga social de todo el presupuesto"
                      onCommit={handleCommitFringeGroup}
                    />
                  ))}
                </div>
              </div>
            )}
            {budgetFooter}
          </>
        ) : (
          <>
            <div className="divide-y divide-slate-100">
              {(() => {
                const flatSorted = sortByOrder(chapters.filter(matchesSearch));
                if (flatSorted.length === 0) {
                  return q ? (
                    <div className="px-3 py-3 text-[10px] text-slate-300 italic select-none">Sin resultados</div>
                  ) : (
                    <BudgetingPhantomRow
                      cols={cols}
                      fmt={fmt}
                      onCreate={(code, description) => handleCreateChapterFromPhantom(null, code, description)}
                      onCreateText={() => handleInsertChapter(null, null, "text")}
                      onCreateSubtotal={() => handleInsertChapter(null, null, "subtotal")}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setChapterMenuCategory(null);
                        setChapterMenu({ x: e.clientX, y: e.clientY, rowId: null, onPaste: getBudgetingClipboard<ChapterClipboardData[]>("chapter") ? () => handlePasteChapters(null, null) : undefined });
                      }}
                    />
                  );
                }
                return flatSorted.map((chapter) => (
                  <ChapterRow
                    key={chapter.id}
                    chapter={chapter}
                    draftId={draftId}
                    fmt={fmt}
                    total={chapterTotal(chapter.id)}
                    cols={cols}
                    meta={metaFor(chapter.id)}
                    subtotalValue={chapter.isSubtotal ? chapterSubtotalValue(null, chapter.id) : undefined}
                    autoFocus={chapter.id === justAddedId}
                    selected={selectedChapterIds.has(chapter.id)}
                    onCommit={(code, description) => handleCommitChapter(chapter, code, description)}
                    onCommitTextLine={(patch) => handleCommitTextChapter(chapter, patch)}
                    onHandleMouseDown={chapterDrag.onHandleMouseDown(chapter.id)}
                    onDelete={() => setDeleteTarget(deleteTargetsFor(chapter, flatSorted))}
                    onCreateTextAfter={() => handleInsertChapter(chapter.id, null, "text")}
                    onCreateSubtotalAfter={() => handleInsertChapter(chapter.id, null, "subtotal")}
                    onContextMenu={(e) => openChapterMenu(chapter, null, flatSorted, e)}
                    onRowMouseDown={(e) => handleChapterMouseDown(chapter, null, flatSorted, e)}
                  />
                ));
              })()}
            </div>
            {fringeVisibility.topSheet && topFringeBreakdown.length > 0 && (
              <div className="border-t border-slate-200">
                <p className="text-[10px] font-medium text-slate-400 uppercase tracking-wide px-4 pt-2 pb-1">Cargas sociales de todo el presupuesto</p>
                <div className="divide-y divide-slate-100">
                  {topFringeBreakdown.map((row) => (
                    <BudgetingFringeLineRow
                      key={row.target.type === "folder" ? `folder:${row.target.folderId}` : `fringe:${row.target.fringeId}`}
                      code={row.code}
                      label={row.label}
                      amount={row.amount}
                      target={row.target}
                      fmt={fmt}
                      draftId={draftId}
                      cols={cols}
                      tooltip="Carga social de todo el presupuesto"
                      onCommit={handleCommitFringeGroup}
                    />
                  ))}
                </div>
              </div>
            )}
            {budgetFooter}
          </>
        )}
      </div>

      {chapterMenu && (
        <BudgetingRowContextMenu
          state={chapterMenu}
          onClose={() => setChapterMenu(null)}
          onInsertLine={() => handleInsertChapter(chapterMenu.rowId, chapterMenuCategory, "item")}
          onInsertText={() => handleInsertChapter(chapterMenu.rowId, chapterMenuCategory, "text")}
          onInsertSubtotal={() => handleInsertChapter(chapterMenu.rowId, chapterMenuCategory, "subtotal")}
        />
      )}

      <SlateModal open={!!deleteTarget} onClose={() => setDeleteTarget(null)}
        title={deleteTarget && deleteTarget.length === 1 ? `Borrar capítulo «${deleteTarget[0].label}»` : `Borrar ${deleteTarget?.length || 0} capítulos`}
        footer={<>
          <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancelar</Button>
          <Button variant="danger" onClick={handleConfirmDelete} loading={saving}>Borrar</Button>
        </>}>
        <p className="text-[13px] text-slate-600">Se borran también sus subcapítulos y líneas de detalle. No se puede deshacer.</p>
      </SlateModal>

      <SlateModal open={showSnapshotModal} onClose={() => setShowSnapshotModal(false)} title="Guardar versión"
        footer={<>
          <Button variant="ghost" onClick={() => setShowSnapshotModal(false)}>Cancelar</Button>
          <ModalPrimary onClick={handleSaveSnapshot} disabled={!snapshotLabel.trim()} loading={savingSnapshot}>Guardar</ModalPrimary>
        </>}>
        <ModalLabel>Nombre de esta versión</ModalLabel>
        <input autoFocus value={snapshotLabel} onChange={(e) => setSnapshotLabel(e.target.value)} placeholder="Primera versión, Tras reunión con TVE..."
          onKeyDown={(e) => { if (e.key === "Enter" && snapshotLabel.trim()) handleSaveSnapshot(); }}
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-[13.5px] text-slate-900 outline-none placeholder:text-slate-300 focus:border-[#E2762D] focus:ring-2 focus:ring-[#E2762D]/15" />
      </SlateModal>

      <SlateModal open={showTemplateModal} onClose={() => setShowTemplateModal(false)} title="Guardar como plantilla"
        footer={<>
          <Button variant="ghost" onClick={() => setShowTemplateModal(false)}>Cancelar</Button>
          <ModalPrimary onClick={handleSaveTemplate} disabled={!templateName.trim()} loading={savingTemplate}>Guardar</ModalPrimary>
        </>}>
        <ModalLabel>Nombre de la plantilla</ModalLabel>
        <input autoFocus value={templateName} onChange={(e) => setTemplateName(e.target.value)} placeholder={draft.name}
          onKeyDown={(e) => { if (e.key === "Enter" && templateName.trim()) handleSaveTemplate(); }}
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-[13.5px] text-slate-900 outline-none placeholder:text-slate-300 focus:border-[#E2762D] focus:ring-2 focus:ring-[#E2762D]/15" />
        <p className="mt-2 text-[12px] text-slate-500">Guarda categorías, capítulos, subcapítulos y detalle para empezar otro presupuesto desde aquí.</p>
        {templateError && (
          <div className="mt-2.5 flex items-center gap-1.5 text-[12px] text-red-600"><AlertCircle size={12} />{templateError}</div>
        )}
      </SlateModal>

      {fwbImport && (() => {
        const sum = fwbSummary(fwbImport.fwb);
        return (
          <SlateModal open onClose={() => !fwbBusy && setFwbImport(null)} title="Importar .fwb"
            footer={<>
              <button onClick={() => setFwbImport(null)} disabled={fwbBusy} className={HDR_BTN}>Cancelar</button>
              <ModalPrimary onClick={handleImportFwb} loading={fwbBusy}>{fwbMode === "replace" ? "Reemplazar" : "Importar"}</ModalPrimary>
            </>}>
            <p className="text-[12.5px] text-slate-600">
              <span className="font-medium text-slate-900">{fwbImport.fileName}</span> · {sum.chapters} capítulos · {sum.subs} partidas · {sum.lines} líneas · {fmt(sum.total)}
            </p>
            <div className="mt-4 space-y-2">
              {([
                ["append", "Añadir al presupuesto", "Se funde por código: capítulos y partidas que ya existen reciben las líneas al final."],
                ["replace", "Reemplazar presupuesto", "Se borran los capítulos, partidas y líneas actuales y queda solo lo del archivo."],
              ] as const).map(([v, t, d]) => (
                <label key={v} className={`flex cursor-pointer gap-2.5 border px-3 py-2.5 ${fwbMode === v ? "border-slate-900" : "border-slate-200 hover:border-slate-300"}`}>
                  <input type="radio" checked={fwbMode === v} onChange={() => setFwbMode(v)} className="mt-0.5 accent-slate-900" />
                  <span>
                    <span className="block text-[12.5px] font-medium text-slate-900">{t}</span>
                    <span className="block text-[11.5px] text-slate-500">{d}</span>
                  </span>
                </label>
              ))}
            </div>
            {fwbError && <p className="mt-3 text-[12px] text-red-600">{fwbError}</p>}
          </SlateModal>
        );
      })()}
      <BudgetShareModal draftId={draftId} open={showShareModal} onClose={() => setShowShareModal(false)} />
      <BudgetingReportsModal
        open={showReportsModal}
        onClose={() => setShowReportsModal(false)}
        draftName={draft.name}
        currency={currency}
        exportConfig={exportConfig}
        onUpdateExportConfig={updateExportConfig}
        projectInfo={projectInfo}
        onSaveProjectInfo={handleSaveProjectInfo}
        onDownloadPdf={handleExportPdf}
        onDownloadExcel={handleExportExcel}
        onDownloadFwb={handleExportFwb}
      />

    </div>
  );
}
