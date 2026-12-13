// ─── Enlace de solo lectura del presupuesto ──────────────────────────────────
// Quien tiene el enlace ve el presupuesto (Top Sheet y, si se permite, el
// desglose por líneas) sin cuenta y sin poder tocar nada. El servidor lee el
// borrador y arma esta vista con las mismas cuentas que el Top Sheet: totales
// de subcapítulo con lo redirigido, cargas sociales por alcance y recargos.
// Con una versión guardada, se enseña esa foto congelada (solo totales).

import {
  applyMarkups, categoriesEnabled, computeFringeAmountForLine, computeLineTotalForScenario, effectiveLineUnits,
  groupFringeSumsByFolder, resolveCategories, resolveGlobals, sortByOrder, subchapterTotal,
  type BudgetingAccount, type BudgetingDetailLine, type BudgetingDraft, type BudgetingFringe, type BudgetingSnapshot, type BudgetingSubchapter,
} from "@/lib/budgeting";

export type ShareMode = "live" | "version";

/** Documento budgetShares/{sha256(token)}. */
export interface BudgetShareLink {
  draftId: string;
  draftName: string;
  mode: ShareMode;
  versionId?: string | null;
  versionLabel?: string | null;
  showDetail: boolean;
  label?: string;
  expiresAt?: { toMillis(): number } | null;
  revoked: boolean;
  createdBy: string;
  createdByName: string;
  createdAt?: unknown;
  opens?: number;
}

export interface ShareLine {
  code: string; description: string;
  units?: number; unit?: string; multiplier?: number; rate?: number; currency?: string | null;
  total: number; text?: boolean; separator?: boolean; routed?: boolean; bold?: boolean; highlight?: string | null;
}
export interface ShareSub { code: string; description: string; total: number; lines: ShareLine[] }
export interface ShareChapter { code: string; description: string; total: number; category: string | null; text?: boolean; subchapters: ShareSub[] }

export interface BudgetShareView {
  title: string;
  currency: string;
  source: ShareMode;
  versionLabel?: string | null;
  showDetail: boolean;
  label?: string;
  createdByName: string;
  generatedAt: number;
  categories: { id: string; label: string }[];
  chapters: ShareChapter[];
  fringeRows: { code: string; label: string; amount: number }[];
  subtotal: number;
  markups: { label: string; pct: number; amount: number }[];
  total: number;
}

type Header = Pick<BudgetShareView, "showDetail" | "label" | "createdByName">;

export function buildLiveShareView(
  draft: BudgetingDraft,
  chapters: BudgetingAccount[],
  subsByChapter: Record<string, BudgetingSubchapter[]>,
  linesBySub: Record<string, BudgetingDetailLine[]>,
  head: Header,
): BudgetShareView {
  const fringes: BudgetingFringe[] = draft.fringes || [];
  const scenario = draft.activeScenarioId || null;
  const gv = resolveGlobals(draft.globals || [], scenario).values;
  const lines = (subId: string) => {
    const raw = linesBySub[subId] || [];
    return scenario ? raw.map((l) => ({ ...l, total: computeLineTotalForScenario(l, gv), units: effectiveLineUnits(l, gv) })) : raw;
  };
  const fr = (l: BudgetingDetailLine, scope: string) => (l.fringeIds || [])
    .map((id) => fringes.find((f) => f.id === id))
    .filter((f): f is BudgetingFringe => !!f && f.scope === scope)
    .reduce((s, f) => s + computeFringeAmountForLine(f, l), 0);

  const subTotal = (sub: BudgetingSubchapter) => {
    const ls = lines(sub.id);
    return Math.round((subchapterTotal(sub, ls) + ls.reduce((s, l) => s + fr(l, "subchapter"), 0)) * 100) / 100;
  };
  const chapterTotal = (c: BudgetingAccount) => {
    const subs = subsByChapter[c.id] || [];
    const own = subs.reduce((s, sub) => s + subTotal(sub), 0);
    const chFr = subs.reduce((s, sub) => s + lines(sub.id).reduce((s2, l) => s2 + fr(l, "chapter"), 0), 0);
    return Math.round((own + chFr) * 100) / 100;
  };

  const sums = new Map<string, number>();
  Object.values(subsByChapter).flat().forEach((sub) => lines(sub.id).forEach((l) => (l.fringeIds || []).forEach((id) => {
    const f = fringes.find((x) => x.id === id);
    if (f && f.scope === "total") sums.set(f.id, (sums.get(f.id) || 0) + computeFringeAmountForLine(f, l));
  })));
  const fringeRows = groupFringeSumsByFolder(sums, fringes, draft.fringeFolders || []).map(({ code, label, amount }) => ({ code, label, amount }));

  const catOn = categoriesEnabled(draft);
  const cats = catOn ? resolveCategories(draft) : [];
  const real = chapters.filter((c) => !c.isTextLine && !c.isSubtotal);
  const counted = catOn ? real.filter((c) => cats.some((k) => k.id === c.category)) : real;
  const subtotal = Math.round((counted.reduce((s, c) => s + chapterTotal(c), 0) + fringeRows.reduce((s, r) => s + r.amount, 0)) * 100) / 100;
  const mk = applyMarkups(subtotal, draft.markups);

  return {
    title: draft.name, currency: draft.currency || "EUR", source: "live", ...head, generatedAt: Date.now(),
    categories: cats.map((c) => ({ id: c.id, label: c.label })),
    chapters: sortByOrder(chapters).filter((c) => !c.isSubtotal).map((c) => ({
      code: c.code, description: c.description, category: c.category, text: !!c.isTextLine,
      total: c.isTextLine ? 0 : chapterTotal(c),
      subchapters: c.isTextLine ? [] : sortByOrder(subsByChapter[c.id] || []).filter((s) => !s.isTextLine && !s.isSubtotal).map((s) => ({
        code: s.code, description: s.description, total: subTotal(s),
        lines: head.showDetail ? sortByOrder(lines(s.id)).filter((l) => !l.isSubtotal && (l.isSeparator || l.code || l.description || l.total)).map((l) => l.isTextLine
          ? { code: "", description: l.description || "", total: 0, text: true, separator: !!l.isSeparator, bold: !!l.textBold, highlight: l.highlight || null }
          : { code: l.code, description: l.description, units: l.units, unit: l.unit, multiplier: l.multiplier, rate: l.rate, currency: l.currency || null,
              total: l.total || 0, routed: !!l.routedTo, highlight: l.highlight || null }) : [],
      })),
    })),
    fringeRows, subtotal, markups: mk.rows.map((r) => ({ label: r.label, pct: r.pct, amount: r.amount })), total: mk.total,
  };
}

/** Versión guardada: foto congelada con los totales de cada línea. */
export function buildVersionShareView(draft: BudgetingDraft, snap: BudgetingSnapshot & { chapterTotals?: Record<string, number> }, head: Header): BudgetShareView {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const catOn = categoriesEnabled(draft);
  const mk = applyMarkups(snap.grandTotal, draft.markups);
  return {
    title: draft.name, currency: draft.currency || "EUR", source: "version", versionLabel: snap.label, ...head, generatedAt: Date.now(),
    categories: catOn ? resolveCategories(draft).map((c) => ({ id: c.id, label: c.label })) : [],
    chapters: snap.chapters.map((c) => {
      const subs = c.subchapters.map((s) => ({
        code: s.code, description: s.description, total: r2(s.lines.reduce((t, l) => t + (l.total || 0), 0)),
        lines: head.showDetail ? s.lines.map((l) => ({ code: l.code, description: l.description, total: l.total || 0 })) : [],
      }));
      return { code: c.code, description: c.description, category: c.category, total: snap.chapterTotals?.[c.id] ?? r2(subs.reduce((t, s) => t + s.total, 0)), subchapters: subs };
    }),
    fringeRows: (() => {
      const rest = r2(snap.grandTotal - snap.chapters.reduce((t, c) => t + (snap.chapterTotals?.[c.id] ?? 0), 0));
      return snap.chapterTotals && Math.abs(rest) >= 0.01 ? [{ code: "", label: "Cargas sociales del total", amount: rest }] : [];
    })(),
    subtotal: snap.grandTotal, markups: mk.rows.map((r) => ({ label: r.label, pct: r.pct, amount: r.amount })), total: mk.total,
  };
}
