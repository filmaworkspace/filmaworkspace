import { db } from "@/lib/firebase";
import { collection, doc, getDocs, Timestamp, updateDoc, writeBatch, type WriteBatch } from "firebase/firestore";
import type { FwbFile } from "@/lib/budgetingExport";

export type FwbImportMode = "append" | "replace";

interface ExistingChapter { id: string; code: string }
interface ExistingSub { id: string; code: string }

/** Escribe en lotes de 400 para no pasar del límite de Firestore. */
class Batcher {
  private batch: WriteBatch = writeBatch(db);
  private n = 0;
  private pending: Promise<void>[] = [];
  set(ref: ReturnType<typeof doc>, data: Record<string, unknown>) { this.batch.set(ref, data); this.bump(); }
  del(ref: ReturnType<typeof doc>) { this.batch.delete(ref); this.bump(); }
  private bump() {
    this.n++;
    if (this.n >= 400) { this.pending.push(this.batch.commit()); this.batch = writeBatch(db); this.n = 0; }
  }
  async done() { if (this.n) this.pending.push(this.batch.commit()); await Promise.all(this.pending); }
}

/** Resumen de lo que trae un .fwb, para enseñarlo antes de importar. */
export function fwbSummary(fwb: FwbFile) {
  let chapters = 0, subs = 0, lines = 0, total = 0;
  for (const b of fwb.categories) for (const c of b.chapters) {
    chapters++;
    for (const s of c.subchapters || []) { subs++; for (const l of s.detailLines || []) { lines++; total += Number(l.total) || 0; } }
  }
  return { chapters, subs, lines, total };
}

/**
 * Vuelca un .fwb en un borrador que ya existe.
 * - replace: borra capítulos, partidas y líneas y deja solo lo del archivo.
 * - append: funde por código; si el capítulo o la partida ya existe, las
 *   líneas se añaden al final de la que hay.
 */
export async function importFwbIntoDraft(
  draftId: string,
  fwb: FwbFile,
  mode: FwbImportMode,
  existing: { chapters: ExistingChapter[]; subsByChapter: Record<string, ExistingSub[]>; categoryIds: string[] },
) {
  // Al reemplazar, las categorías pasan a ser las del archivo; al añadir, solo
  // se conserva la categoría si el borrador ya la tiene.
  const keepCategory = (id: string) => fwb.categoriesEnabled && (mode === "replace" || existing.categoryIds.includes(id));
  const base = `budgetingDrafts/${draftId}/accounts`;
  const w = new Batcher();
  const chapterByCode = new Map<string, string>();
  const subByCode = new Map<string, string>();

  if (mode === "replace") {
    for (const c of existing.chapters) {
      const subs = await getDocs(collection(db, `${base}/${c.id}/subchapters`));
      for (const s of subs.docs) {
        const lines = await getDocs(collection(db, `${base}/${c.id}/subchapters/${s.id}/detailLines`));
        lines.docs.forEach((l) => w.del(l.ref));
        w.del(s.ref);
      }
      w.del(doc(db, base, c.id));
    }
  } else {
    for (const c of existing.chapters) {
      if (c.code) chapterByCode.set(c.code, c.id);
      for (const s of existing.subsByChapter[c.id] || []) if (s.code) subByCode.set(`${c.id}|${s.code}`, s.id);
    }
  }

  let order = Date.now();
  const createdAt = Timestamp.now();
  for (const block of fwb.categories) {
    for (const chapter of block.chapters) {
      let chapterId = chapterByCode.get(chapter.code);
      if (!chapterId) {
        const ref = doc(collection(db, base));
        chapterId = ref.id;
        chapterByCode.set(chapter.code, chapterId);
        w.set(ref, {
          code: chapter.code, description: chapter.description,
          category: keepCategory(block.id) ? block.id : null,
          createdAt, order: order++,
        });
      }
      for (const sub of chapter.subchapters || []) {
        const key = `${chapterId}|${sub.code}`;
        let subId = subByCode.get(key);
        if (!subId) {
          const ref = doc(collection(db, `${base}/${chapterId}/subchapters`));
          subId = ref.id;
          subByCode.set(key, subId);
          w.set(ref, { code: sub.code, description: sub.description, createdAt, order: order++ });
        }
        for (const line of sub.detailLines || []) {
          w.set(doc(collection(db, `${base}/${chapterId}/subchapters/${subId}/detailLines`)), {
            code: line.code, description: line.description, units: line.units, unit: line.unit || "",
            multiplier: line.multiplier, rate: line.rate, total: line.total,
            notes: line.notes || "", tags: line.tags || [],
            createdAt, order: order++,
          });
        }
      }
    }
  }
  await w.done();
  if (mode === "replace") {
    await updateDoc(doc(db, "budgetingDrafts", draftId), {
      categoriesEnabled: fwb.categoriesEnabled,
      categories: fwb.categories.map((c) => ({ id: c.id, code: c.code || "", label: c.label })),
    });
  }
}
