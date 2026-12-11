"use client";

// ─── Framework ────────────────────────────────────────────────────────────────
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

// ─── Firebase ────────────────────────────────────────────────────────────────
import { db } from "@/lib/firebase";
import {
  addDoc, collection, deleteDoc, doc, getDoc, onSnapshot,
  orderBy, query, serverTimestamp, setDoc, Timestamp, updateDoc,
} from "firebase/firestore";

// ─── Icons ───────────────────────────────────────────────────────────────────
import { FileUp, LayoutTemplate, Plus, Search, Trash2, X } from "lucide-react";

// ─── Internal ────────────────────────────────────────────────────────────────
import { useUser } from "@/contexts/UserContext";
import { BTN_LIGHT, BTN_LIGHT_ACTIVE, BudgetingDraftIndex, BudgetingTemplate, CURRENCIES, DEFAULT_CATEGORIES } from "@/lib/budgeting";
import { FwbFile } from "@/lib/budgetingExport";
import { parseProjectFile, writeProjectItems } from "@/lib/slate/file";
import BudgetingDropdown from "@/components/BudgetingDropdown";
import { FORMAT_LABEL, SLATE_ACCENT, STAGE_LABEL, emptySlateInfo, indexFields, slateArt, type SlateFormat, type SlateInfo, type SlateStage } from "@/lib/slate";

// ─────────────────────────────────────────────────────────────────────────────

function relativeTime(ts: Timestamp | null): string {
  if (!ts) return "";
  const diffMs = Date.now() - ts.toDate().getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return "justo ahora";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h}h`;
  const d = Math.floor(h / 24);
  if (d < 30) return `hace ${d}d`;
  return new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short" }).format(ts.toDate());
}

/** Fase: lo enviado a un proyecto ya tiene luz verde; los presupuestos de antes de Slate, en Desarrollo. */
const stageOf = (d: BudgetingDraftIndex): SlateStage => (d.status === "sent" ? "greenlight" : d.stage || "development");

export default function BudgetingHomePage() {
  const { user } = useUser();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [drafts, setDrafts] = useState<BudgetingDraftIndex[]>([]);
  const [search, setSearch] = useState("");
  // "Compartido conmigo": copias que otros usuarios te han enviado (ver
  // BudgetingShareModal) — mismo índice userBudgetingDrafts, filtrado por el
  // flag `shared` que pone app/api/budgeting/share/route.ts al crearlas.
  const [view, setView] = useState<"mine" | "shared">("mine");
  const [showNewDraft, setShowNewDraft] = useState(false);
  const [newDraftName, setNewDraftName] = useState("");
  const [newDraftCurrency, setNewDraftCurrency] = useState("EUR");
  const [newDraftFormat, setNewDraftFormat] = useState<SlateFormat>("feature");
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<BudgetingDraftIndex | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Plantillas guardadas: estructuras reutilizables para arrancar un borrador ya montado
  const [templates, setTemplates] = useState<BudgetingTemplate[]>([]);
  const [templatesPanelOpen, setTemplatesPanelOpen] = useState(false);
  const templatesPanelRef = useRef<HTMLDivElement>(null);
  const [applyingTemplateId, setApplyingTemplateId] = useState<string | null>(null);
  const [deleteTemplateTarget, setDeleteTemplateTarget] = useState<BudgetingTemplate | null>(null);
  const [templateError, setTemplateError] = useState("");

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, `userBudgetingDrafts/${user.uid}/drafts`), orderBy("updatedAt", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      setDrafts(snap.docs.map((d) => ({ id: d.id, ...d.data() } as BudgetingDraftIndex)));
    });
    return () => unsub();
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, `userBudgetingTemplates/${user.uid}/templates`), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      setTemplates(snap.docs.map((d) => ({ id: d.id, ...d.data() } as BudgetingTemplate)));
    });
    return () => unsub();
  }, [user]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => { if (templatesPanelRef.current && !templatesPanelRef.current.contains(e.target as Node)) setTemplatesPanelOpen(false); };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  // Los índices de antes de Slate no guardaban la fecha de creación: se copia
  // una vez desde el borrador para poder ordenar el tablero por creación.
  const backfilled = useRef(new Set<string>());
  useEffect(() => {
    if (!user) return;
    for (const d of drafts) {
      if (d.createdAt !== undefined || backfilled.current.has(d.id)) continue;
      backfilled.current.add(d.id);
      getDoc(doc(db, "budgetingDrafts", d.id))
        .then((snap) => updateDoc(doc(db, `userBudgetingDrafts/${user.uid}/drafts`, d.id), { createdAt: (snap.data()?.createdAt as Timestamp) || d.updatedAt || null }))
        .catch(() => {});
    }
  }, [drafts, user]);

  // Orden de creación, lo más nuevo primero (lo recién creado aún sin hora del servidor, arriba del todo)
  const createdMs = (d: BudgetingDraftIndex) => (d.createdAt === null ? Infinity : (d.createdAt || d.updatedAt)?.toMillis?.() ?? 0);
  const sorted = [...drafts].sort((a, b) => createdMs(b) - createdMs(a));
  const myDrafts = sorted.filter((d) => !d.shared);
  const sharedDrafts = sorted.filter((d) => d.shared);
  const visibleDrafts = view === "mine" ? myDrafts : sharedDrafts;
  const filteredDrafts = visibleDrafts.filter((d) => d.name.toLowerCase().includes(search.trim().toLowerCase()));

  const handleCreateDraft = async () => {
    if (!newDraftName.trim() || !user) return;
    setCreating(true);
    try {
      const ref = doc(collection(db, "budgetingDrafts"));
      const now = serverTimestamp();
      const info = emptySlateInfo(newDraftFormat);
      await setDoc(ref, {
        name: newDraftName.trim(),
        ownerUid: user.uid,
        ownerName: user.name,
        currency: newDraftCurrency,
        createdAt: now,
        updatedAt: now,
        sentToProjectId: null,
        sentToProjectName: null,
        sentAt: null,
        categoriesEnabled: true,
        categories: DEFAULT_CATEGORIES,
        globals: [],
        fringes: [],
        phases: [],
        slate: info,
      });
      await setDoc(doc(db, `userBudgetingDrafts/${user.uid}/drafts`, ref.id), {
        name: newDraftName.trim(),
        createdAt: now,
        updatedAt: now,
        status: "draft",
        sentToProjectName: null,
        ...indexFields(info),
      });
      setShowNewDraft(false);
      setNewDraftName("");
      router.push(`/slate/${ref.id}/ficha`);
    } catch (e) {
      console.error("[Slate] Error creando borrador:", e);
    } finally {
      setCreating(false);
    }
  };

  /** Crea un borrador nuevo a partir de un árbol .fwb, venga de un archivo cargado o de una plantilla guardada. */
  const createDraftFromFwb = async (fwb: FwbFile, fallbackName: string, slateInfo?: SlateInfo | null): Promise<string> => {
    if (!user) throw new Error("Sin sesión");
    const name = fwb.name?.trim() || fallbackName;
    // Un .slate trae su ficha; un .fwb suelto o una plantilla arrancan en Desarrollo
    const info: SlateInfo = slateInfo ? { ...slateInfo, stage: slateInfo.stage === "greenlight" ? "prep" : slateInfo.stage } : { ...emptySlateInfo(), stage: "development" };
    const ref = doc(collection(db, "budgetingDrafts"));
    const now = serverTimestamp();
    // `code` es opcional en el .fwb (los .fwb con categorías desactivadas
    // vienen sin él): sin este fallback, Firestore rechaza el setDoc entero
    // por "Unsupported field value: undefined" en cuanto una categoría no
    // trae código.
    const categories = fwb.categories.map((c) => ({ id: c.id, code: c.code || "", label: c.label }));
    await setDoc(ref, {
      name,
      ownerUid: user.uid,
      ownerName: user.name,
      currency: fwb.currency || "EUR",
      createdAt: now,
      updatedAt: now,
      sentToProjectId: null,
      sentToProjectName: null,
      sentAt: null,
      categoriesEnabled: fwb.categoriesEnabled,
      categories,
      globals: [],
      fringes: [],
      phases: [],
      slate: info,
    });
    await setDoc(doc(db, `userBudgetingDrafts/${user.uid}/drafts`, ref.id), {
      name, createdAt: now, updatedAt: now, status: "draft", sentToProjectName: null, ...indexFields(info),
    });
    for (const block of fwb.categories) {
      for (const chapter of block.chapters) {
        const chapterRef = await addDoc(collection(db, `budgetingDrafts/${ref.id}/accounts`), {
          code: chapter.code,
          description: chapter.description,
          category: fwb.categoriesEnabled ? block.id : null,
          createdAt: Timestamp.now(),
        });
        for (const sub of chapter.subchapters || []) {
          const subRef = await addDoc(collection(db, `budgetingDrafts/${ref.id}/accounts/${chapterRef.id}/subchapters`), {
            code: sub.code, description: sub.description, createdAt: Timestamp.now(),
          });
          for (const line of sub.detailLines || []) {
            await addDoc(collection(db, `budgetingDrafts/${ref.id}/accounts/${chapterRef.id}/subchapters/${subRef.id}/detailLines`), {
              code: line.code, description: line.description, units: line.units, unit: line.unit || "",
              multiplier: line.multiplier, rate: line.rate, total: line.total,
              notes: line.notes || "", tags: line.tags || [],
              createdAt: Timestamp.now(),
            });
          }
        }
      }
    }
    return ref.id;
  };

  const handleImportFile = async (file: File) => {
    if (!user) return;
    setImporting(true);
    setImportError("");
    try {
      const loaded = parseProjectFile(await file.text(), file.name);
      const fallback = file.name.replace(/\.(slate|fwb)$/i, "");
      const draftId = await createDraftFromFwb({ ...loaded.budget, name: loaded.name || loaded.budget.name }, fallback, loaded.slate);
      if (loaded.items.length) await writeProjectItems(draftId, loaded.items);
      router.push(loaded.slate ? `/slate/${draftId}/ficha` : `/slate/${draftId}`);
    } catch (e: any) {
      setImportError(e?.message || "No se pudo cargar el archivo");
    } finally {
      setImporting(false);
    }
  };

  const handleUseTemplate = async (template: BudgetingTemplate) => {
    if (!user || !template.structure) return;
    setApplyingTemplateId(template.id);
    setTemplateError("");
    try {
      const draftId = await createDraftFromFwb(template.structure, template.name);
      router.push(`/slate/${draftId}`);
      setTemplatesPanelOpen(false);
    } catch (e: any) {
      console.error("[Slate] Error creando borrador desde plantilla:", e);
      setTemplateError(e?.message || "No se pudo crear el borrador desde la plantilla");
    } finally {
      setApplyingTemplateId(null);
    }
  };

  const handleDeleteTemplate = async () => {
    if (!deleteTemplateTarget || !user) return;
    await deleteDoc(doc(db, `userBudgetingTemplates/${user.uid}/templates`, deleteTemplateTarget.id));
    setDeleteTemplateTarget(null);
  };

  const handleDeleteDraft = async () => {
    if (!deleteTarget || !user) return;
    setDeleting(true);
    try {
      await Promise.all([
        deleteDoc(doc(db, "budgetingDrafts", deleteTarget.id)),
        deleteDoc(doc(db, `userBudgetingDrafts/${user.uid}/drafts`, deleteTarget.id)),
      ]);
      setDeleteTarget(null);
    } catch (e) {
      console.error("[Slate] Error borrando borrador:", e);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white px-10 pb-16 pt-9">
      <div className="mx-auto max-w-[1400px]">
        <div className="mb-7 flex flex-wrap items-end gap-x-6 gap-y-4">
          <div className="min-w-0">
            <h1 className="text-[28px] font-semibold tracking-tight" style={{ color: "#1D201F" }}>Tablero</h1>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar"
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-sm text-slate-700 focus:outline-none focus:ring-1 focus:ring-slate-300"
              />
            </div>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={importing}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${BTN_LIGHT}`}
            >
              <FileUp size={12} />
              {importing ? "Cargando..." : "Cargar .slate"}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".slate,.fwb"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImportFile(f); e.target.value = ""; }}
            />
            {templates.length > 0 && (
              <div ref={templatesPanelRef} className="relative">
                <button
                  onClick={() => setTemplatesPanelOpen((o) => !o)}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${BTN_LIGHT}`}
                >
                  <LayoutTemplate size={12} />
                  Plantillas
                </button>
                {templatesPanelOpen && (
                  <div className="absolute right-0 top-full z-30 mt-1 max-h-80 w-72 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg">
                    {templates.map((t) => (
                      <div key={t.id} className="group flex items-center gap-2 px-3 py-2 hover:bg-slate-50">
                        <button
                          onClick={() => handleUseTemplate(t)}
                          disabled={applyingTemplateId === t.id}
                          className="min-w-0 flex-1 text-left disabled:opacity-50"
                        >
                          <p className="truncate text-xs font-medium text-slate-800">{t.name}</p>
                          <p className="text-[10px] text-slate-400">{t.chapterCount} capítulos · {t.lineCount} líneas</p>
                        </button>
                        {applyingTemplateId === t.id ? (
                          <span className="flex-shrink-0 text-[10px] text-slate-400">Creando...</span>
                        ) : (
                          <button
                            onClick={() => setDeleteTemplateTarget(t)}
                            className="flex-shrink-0 rounded p-1 text-slate-300 opacity-0 transition-opacity hover:text-red-500 group-hover:opacity-100"
                            title="Borrar plantilla"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                    {templateError && <p className="px-3 pt-1.5 text-[11px] text-red-600">{templateError}</p>}
                  </div>
                )}
              </div>
            )}
            <button
              onClick={() => setShowNewDraft(true)}
              className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-[filter] hover:brightness-110"
              style={{ background: `linear-gradient(135deg, #EE9A5E, ${SLATE_ACCENT})` }}
            >
              <Plus size={13} />
              Nuevo proyecto
            </button>
          </div>
        </div>

        {sharedDrafts.length > 0 && (
          <div className="mb-6 flex w-fit items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button onClick={() => setView("mine")} className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${view === "mine" ? BTN_LIGHT_ACTIVE : "text-slate-500 hover:text-slate-700"}`}>
              Mis proyectos {myDrafts.length > 0 && `(${myDrafts.length})`}
            </button>
            <button onClick={() => setView("shared")} className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${view === "shared" ? BTN_LIGHT_ACTIVE : "text-slate-500 hover:text-slate-700"}`}>
              Compartido conmigo ({sharedDrafts.length})
            </button>
          </div>
        )}

        {importError && <p className="mb-4 text-xs text-red-600">{importError}</p>}

        <div className="grid gap-x-6 gap-y-9" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(196px, 1fr))" }}>
          {view === "mine" && !search.trim() && (
            <button onClick={() => setShowNewDraft(true)}
              className="group flex aspect-[2/3] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-300 text-slate-400 transition-colors hover:border-[#E2762D] hover:bg-[#E2762D]/[0.04] hover:text-[#E2762D]">
              <span className="flex h-11 w-11 items-center justify-center rounded-full border border-current transition-transform group-hover:scale-105"><Plus size={18} /></span>
              <span className="text-[13px] font-medium">Nuevo proyecto</span>
            </button>
          )}
          {filteredDrafts.map((d) => <PosterCard key={d.id} d={d} onDelete={() => setDeleteTarget(d)} />)}
        </div>

        {visibleDrafts.length === 0 && view === "shared" && <p className="text-sm text-slate-400">Nadie te ha compartido proyectos todavía.</p>}
        {search.trim() && filteredDrafts.length === 0 && visibleDrafts.length > 0 && <p className="mt-4 text-sm text-slate-400">Sin resultados.</p>}
      </div>

      {/* ── New draft modal ─────────────────────────────────────────────── */}
      {showNewDraft && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setShowNewDraft(false); }}
        >
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm">
            <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">Nuevo proyecto</h3>
              <button aria-label="Cerrar" onClick={() => setShowNewDraft(false)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg">
                <X size={15} />
              </button>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1.5">Nombre</label>
                <input
                  type="text"
                  value={newDraftName}
                  onChange={(e) => setNewDraftName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") handleCreateDraft(); }}
                  autoFocus
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1.5">Formato</label>
                <BudgetingDropdown
                  value={newDraftFormat}
                  options={(Object.keys(FORMAT_LABEL) as SlateFormat[]).map((f) => ({ value: f, label: FORMAT_LABEL[f] }))}
                  onChange={(v) => setNewDraftFormat(v as SlateFormat)}
                  buttonClassName="flex items-center justify-between gap-2 w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm bg-white hover:border-slate-300 transition-colors"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1.5">Moneda</label>
                <BudgetingDropdown
                  value={newDraftCurrency}
                  options={CURRENCIES.map((c) => ({ value: c.code, label: c.label }))}
                  onChange={setNewDraftCurrency}
                  buttonClassName="flex items-center justify-between gap-2 w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm bg-white hover:border-slate-300 transition-colors"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-100 flex gap-2">
              <button onClick={() => setShowNewDraft(false)} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50">
                Cancelar
              </button>
              <button
                onClick={handleCreateDraft}
                disabled={!newDraftName.trim() || creating}
                className={`flex-1 py-2.5 rounded-xl text-sm font-medium disabled:opacity-40 ${BTN_LIGHT}`}
              >
                {creating ? "Creando..." : "Crear"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete confirm modal ────────────────────────────────────────── */}
      {deleteTarget && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setDeleteTarget(null); }}
        >
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-1.5">Borrar "{deleteTarget.name}"</h3>
            <p className="text-xs text-slate-500 mb-4">Esta acción no se puede deshacer.</p>
            <div className="flex gap-2">
              <button onClick={() => setDeleteTarget(null)} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50">
                Cancelar
              </button>
              <button
                onClick={handleDeleteDraft}
                disabled={deleting}
                className="flex-1 py-2.5 rounded-xl text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? "Borrando..." : "Borrar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete template confirm modal ───────────────────────────────── */}
      {deleteTemplateTarget && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setDeleteTemplateTarget(null); }}
        >
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-1.5">Borrar plantilla "{deleteTemplateTarget.name}"</h3>
            <p className="text-xs text-slate-500 mb-4">Esta acción no se puede deshacer. Los proyectos ya creados desde ella no se ven afectados.</p>
            <div className="flex gap-2">
              <button onClick={() => setDeleteTemplateTarget(null)} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50">
                Cancelar
              </button>
              <button
                onClick={handleDeleteTemplate}
                className="flex-1 py-2.5 rounded-xl text-sm font-medium text-white bg-red-600 hover:bg-red-700"
              >
                Borrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Tarjeta de proyecto: póster con fase, formato y cifras ───────────────────
function PosterCard({ d, onDelete }: { d: BudgetingDraftIndex; onDelete: () => void }) {
  const stage = stageOf(d);
  const meta = [d.format ? FORMAT_LABEL[d.format] : "Presupuesto", d.genre, d.episodes ? `${d.episodes} capítulos` : ""].filter(Boolean).join(" · ");
  const foot = d.shared && d.sharedByName
    ? `Recibido de ${d.sharedByName}`
    : d.status === "sent" && d.sentToProjectName
      ? `En producción: ${d.sentToProjectName}`
      : `Editado ${relativeTime(d.updatedAt)}`;
  return (
    <div className="group relative">
      <Link href={`/slate/${d.id}/ficha`} className="block focus-visible:outline-none">
        <div
          className="relative aspect-[2/3] overflow-hidden rounded-xl shadow-[0_1px_2px_rgba(0,0,0,0.06),0_8px_24px_-12px_rgba(58,29,16,0.45)] ring-1 ring-black/5 transition-all duration-300 group-hover:-translate-y-1 group-hover:shadow-[0_2px_4px_rgba(0,0,0,0.08),0_22px_40px_-16px_rgba(58,29,16,0.55)] group-focus-visible:ring-2 group-focus-visible:ring-[#E2762D]"
          style={{ background: slateArt(d.id) }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {d.posterUrl && <img src={d.posterUrl} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />}
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-black/20" />
          <div className="absolute inset-x-3.5 top-3 flex items-center justify-between gap-2">
            <span className="truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-white/80">{d.format ? FORMAT_LABEL[d.format] : "Presupuesto"}</span>
            <span className={`flex-shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md ${stage === "greenlight" ? "bg-white text-[#8A3C17]" : "bg-white/15 text-white"}`}>
              {STAGE_LABEL[stage]}
            </span>
          </div>
          <div className="absolute inset-x-3.5 bottom-3.5">
            <p className="line-clamp-3 text-[19px] font-semibold leading-[1.15] tracking-tight text-white">{d.name}</p>
            {d.logline && (
              <p className="mt-0 max-h-0 overflow-hidden text-[12px] leading-snug text-white/85 opacity-0 transition-all duration-300 group-hover:mt-2 group-hover:max-h-24 group-hover:opacity-100">
                <span className="line-clamp-4">{d.logline}</span>
              </p>
            )}
          </div>
        </div>
        <div className="mt-3 px-0.5">
          <p className="truncate text-[12px] text-slate-500">{meta}</p>
          <p className="mt-0.5 truncate text-[11px] text-slate-400">{foot}</p>
        </div>
      </Link>
      <button
        onClick={onDelete}
        aria-label="Borrar proyecto"
        title="Borrar proyecto"
        className="absolute right-2 top-9 rounded-md bg-black/30 p-1.5 text-white/80 opacity-0 backdrop-blur-md transition-opacity hover:bg-red-600 hover:text-white group-hover:opacity-100"
      >
        <Trash2 size={12} />
      </button>
    </div>
  );
}
