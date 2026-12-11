// ─── Archivo .slate ──────────────────────────────────────────────────────────
// El proyecto entero en un archivo: la ficha (creativa y técnica) y el
// presupuesto con la misma estructura que un .fwb. Sirve para mover un
// proyecto entre cuentas o guardarlo fuera. Para volcar el presupuesto en
// Accounting se sigue descargando el .fwb desde Presupuesto > Reportes.

import { collection, setDoc, doc, getDocs, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { sortByOrder, type BudgetingDraft } from "@/lib/budgeting";
import { buildFwbFromDraft, isFwbFile, type FwbFile } from "@/lib/budgetingExport";
import { slateInfoOf, type SlateInfo } from "@/lib/slate";

export const SLATE_FILE_VERSION = 1;
export const SLATE_EXTENSION = ".slate";

export interface SlateFile {
  slateVersion: number;
  exportedAt: string;
  name: string;
  currency: string;
  slate: SlateInfo;
  budget: FwbFile;
  /** Secuencias, personajes, localizaciones, equipo y días de rodaje (con sus ids, que se conservan al cargar). */
  items?: Record<string, unknown>[];
  /** Guiones importados, por clave ("main" o código de capítulo). */
  scripts?: Record<string, unknown>;
}

/** Lo que sale de leer un archivo cargado en el tablero: un .slate completo o un .fwb suelto (solo presupuesto). */
export interface LoadedProject { name: string; budget: FwbFile; slate: SlateInfo | null; items: Record<string, unknown>[]; scripts: Record<string, unknown> }

export function parseProjectFile(text: string, fileName: string): LoadedProject {
  let data: any;
  try { data = JSON.parse(text); } catch { throw new Error("El archivo no se puede leer"); }
  if (data && typeof data.slateVersion === "number" && isFwbFile(data.budget)) {
    return { name: data.name || data.budget.name || "", budget: data.budget, slate: slateInfoOf(data.slate), items: Array.isArray(data.items) ? data.items : [],
      scripts: data.scripts && typeof data.scripts === "object" && !Array.isArray(data.scripts) ? data.scripts : {} };
  }
  if (isFwbFile(data)) return { name: data.name || "", budget: data, slate: null, items: [], scripts: {} };
  throw new Error(/\.fwb$/i.test(fileName) ? "El archivo no tiene el formato .fwb esperado" : "El archivo no tiene el formato .slate esperado");
}

/** Lee el presupuesto de un borrador desde Firestore y lo devuelve como árbol .fwb (sin líneas de texto ni subtotales). */
export async function loadDraftBudget(draftId: string, draft: BudgetingDraft): Promise<FwbFile> {
  const base = `budgetingDrafts/${draftId}/accounts`;
  const chapters = sortByOrder((await getDocs(collection(db, base))).docs.map((d) => ({ id: d.id, ...(d.data() as any) })))
    .filter((c: any) => !c.isTextLine && !c.isSubtotal);
  const subchaptersByChapter: Record<string, any[]> = {};
  const linesBySubchapter: Record<string, any[]> = {};
  await Promise.all(chapters.map(async (c: any) => {
    const subs = sortByOrder((await getDocs(collection(db, `${base}/${c.id}/subchapters`))).docs.map((d) => ({ id: d.id, ...(d.data() as any) })))
      .filter((s: any) => !s.isTextLine && !s.isSubtotal);
    subchaptersByChapter[c.id] = subs;
    await Promise.all(subs.map(async (s: any) => {
      linesBySubchapter[s.id] = sortByOrder((await getDocs(collection(db, `${base}/${c.id}/subchapters/${s.id}/detailLines`))).docs.map((d) => ({ id: d.id, ...(d.data() as any) })))
        .filter((l: any) => !l.isTextLine && !l.isSubtotal);
    }));
  }));
  const categoriesEnabled = draft.categoriesEnabled !== false;
  return buildFwbFromDraft({
    name: draft.name,
    currency: draft.currency || "EUR",
    categoriesEnabled,
    categories: draft.categories || [],
    chaptersByCategory: (categoryId) => chapters.filter((c: any) => (categoryId === null ? true : c.category === categoryId)),
    subchaptersByChapter,
    linesBySubchapter,
  });
}

export async function downloadSlateFile(draftId: string, draft: BudgetingDraft, info: SlateInfo) {
  const file: SlateFile = {
    slateVersion: SLATE_FILE_VERSION,
    exportedAt: new Date().toISOString(),
    name: draft.name,
    currency: draft.currency || "EUR",
    slate: info,
    budget: await loadDraftBudget(draftId, draft),
    items: (await getDocs(collection(db, `budgetingDrafts/${draftId}/slateItems`))).docs.map((d) => ({ id: d.id, ...d.data() })),
    scripts: Object.fromEntries((await getDocs(collection(db, `budgetingDrafts/${draftId}/slateScript`))).docs.map((d) => [d.id, d.data()])),
  };
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${draft.name.replace(/[^\wÀ-ÿ\- ]+/g, "_").trim() || "proyecto"}${SLATE_EXTENSION}`;
  a.click();
  URL.revokeObjectURL(url);
}

const KINDS = new Set(["scene", "character", "location", "crew", "day", "schedule"]);

/** Vuelca los elementos de un .slate en un borrador nuevo, con los mismos ids para no romper las referencias entre ellos. */
export async function writeProjectItems(draftId: string, items: Record<string, unknown>[]) {
  const valid = items.filter((it) => typeof it.id === "string" && /^[\w-]{1,64}$/.test(it.id as string) && KINDS.has(it.kind as string));
  for (let i = 0; i < valid.length; i += 400) {
    const b = writeBatch(db);
    for (const { id, ...data } of valid.slice(i, i + 400)) b.set(doc(db, `budgetingDrafts/${draftId}/slateItems`, id as string), data);
    await b.commit();
  }
}

/** Guiones de un .slate: solo los que tienen la forma esperada. */
export async function writeProjectScripts(draftId: string, scripts: Record<string, unknown>) {
  for (const [key, sc] of Object.entries(scripts)) {
    const v = sc as { elements?: unknown; title?: unknown };
    if (!/^[\w-]{1,32}$/.test(key) || !Array.isArray(v?.elements)) continue;
    await setDoc(doc(db, `budgetingDrafts/${draftId}/slateScript`, key), v as Record<string, unknown>);
  }
}
