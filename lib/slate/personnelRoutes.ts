/**
 * Mesa de personal › conceptos de envío y reglas.
 *
 * El salario no se configura: va siempre a la cuenta de la ficha de cada
 * persona, una línea por persona. El resto se reparte con dos piezas, como en
 * una plataforma de presupuesto:
 *   - Conceptos de envío: las partidas que el presupuesto espera (p. ej.
 *     «SS ATL», «SS BTL», «Horas extra eléctricos»). Cada uno dice dónde se
 *     escribe (la línea de la propia fila, un código fijo, una línea al final
 *     del capítulo o de la cuenta de la fila, o como fringe sobre el salario)
 *     y cómo se agrupa (por fase, una línea por persona, descripción).
 *   - Reglas: qué importes de la mesa (Seguridad Social, horas extra,
 *     SS de horas extra, complementos) van a cada concepto y cuándo (categoría
 *     del presupuesto, cuentas por prefijo con «!» para excluir, grupo,
 *     régimen, fase). De arriba abajo: la primera que cumple se queda el
 *     importe.
 *
 * Todo es puro: no toca Firestore.
 */
import {
  accountOf, chapterOf, PHASE_LABEL, PHASES, RATE_LABEL,
  type ExtraConcept, type Phase, type PersonnelRow, type Regime, type RowResult,
} from "@/lib/slate/personnel";

export type RouteTarget = "row" | "code" | "chapter" | "account" | "fringe";
export const TARGET_LABEL: Record<RouteTarget, string> = {
  row: "Línea de la fila",
  code: "Código fijo",
  chapter: "Final del capítulo",
  account: "Final de la cuenta",
  fringe: "Fringe sobre el salario",
};

/** Importes base de la mesa; los complementos son x:<id>. «extras» recoge todos los complementos. */
/** Lo que se reparte con reglas. El salario no: va siempre a la cuenta de la persona. */
export const BASE_CONCEPTS = ["ss", "overtime", "ss_overtime"] as const;
export const ROUTE_CONCEPT_LABEL: Record<string, string> = {
  salary: "Salario", ss: "Seguridad Social", overtime: "Horas extra", ss_overtime: "SS horas extra", extras: "Todos los complementos",
};

/** Concepto de envío: una partida del presupuesto y cómo se escribe. */
export interface RouteBucket {
  id: string;
  label: string;
  target: RouteTarget;
  /** code: código de línea completo. chapter: sufijo tras el capítulo (99.01). account: sufijo tras la cuenta (99). */
  code: string;
  splitPhase: boolean;
  perRow: boolean;
  /** Plantilla: {concepto} {fase} {puesto} {nombre} {cuenta} {capitulo} {regimen}. Vacío = el nombre del concepto. */
  description: string;
}

export interface RouteRule {
  id: string;
  enabled: boolean;
  /** ss, overtime, ss_overtime, extras o x:<complemento>. */
  concepts: string[];
  /** Categorías del presupuesto (ATL, BTL...) del capítulo de la fila. Vacío = todas. */
  categories: string[];
  /** Prefijos de cuenta separados por coma; «!03.11» excluye. Vacío = todas. */
  account: string;
  /** Texto que contiene el grupo de la fila. Vacío = todos. */
  group: string;
  regime: "" | Regime;
  phase: "" | Phase;
  /** Concepto de envío al que va. */
  bucketId: string;
}

export interface Routing { buckets: RouteBucket[]; rules: RouteRule[] }

export const newBucket = (id: string, patch: Partial<RouteBucket> = {}): RouteBucket => ({
  id, label: "", target: "code", code: "", splitPhase: false, perRow: false, description: "", ...patch,
});
export const newRule = (id: string, patch: Partial<RouteRule> = {}): RouteRule => ({
  id, enabled: true, concepts: [], categories: [], account: "", group: "", regime: "", phase: "", bucketId: "", ...patch,
});

/** Conceptos y reglas que reproducen el Excel de presupuesto. */
export function defaultRoutes(): Routing {
  const b = (id: string, label: string, patch: Partial<RouteBucket>) => newBucket(id, { label, ...patch });
  return {
    buckets: [
      b("b_ss_art", "SS Artistas", { code: "10.01.09", splitPhase: true, description: "Seguridad Social Artistas · {fase}" }),
      b("b_ss_gen", "SS Régimen General", { code: "10.01.08", splitPhase: true, description: "Seguridad Social Régimen General · {fase}" }),
      b("b_ssot_art", "SS horas extra Artistas", { code: "10.01.09", description: "Seguridad Social horas extra Artistas" }),
      b("b_ssot_gen", "SS horas extra General", { code: "10.01.08", description: "Seguridad Social horas extra Régimen General" }),
      b("b_ot_elec", "Horas extra eléctricos", { code: "03.14.01", description: "Horas extra eléctricos y maquinistas" }),
      b("b_ot", "Horas extra", { code: "03.14.02" }),
      b("b_dietas", "Dietas", { code: "07.03.08" }),
      b("b_com_prep", "Comidas preparación", { code: "07.03.07", description: "Comidas en preparación" }),
      b("b_com", "Comidas", { code: "07.03.08" }),
      b("b_km", "Kilometraje y coche", { code: "06.02.03" }),
    ],
    rules: [
      newRule("r_ss_art", { concepts: ["ss"], regime: "artista", bucketId: "b_ss_art" }),
      newRule("r_ss_gen", { concepts: ["ss"], regime: "general", bucketId: "b_ss_gen" }),
      newRule("r_ssot_art", { concepts: ["ss_overtime"], regime: "artista", bucketId: "b_ssot_art" }),
      newRule("r_ssot_gen", { concepts: ["ss_overtime"], regime: "general", bucketId: "b_ssot_gen" }),
      newRule("r_ot_elec", { concepts: ["overtime"], account: "03.11", bucketId: "b_ot_elec" }),
      newRule("r_ot", { concepts: ["overtime"], bucketId: "b_ot" }),
      newRule("r_dietas", { concepts: ["x:dieta", "x:media"], bucketId: "b_dietas" }),
      newRule("r_com_prep", { concepts: ["x:comida"], phase: "prep", bucketId: "b_com_prep" }),
      newRule("r_com", { concepts: ["x:comida"], bucketId: "b_com" }),
      newRule("r_km", { concepts: ["x:km", "x:coche"], bucketId: "b_km" }),
    ],
  };
}

export type RoutePreset = "excel" | "fringes" | "chapter" | "atl_btl";
export const PRESET_LABEL: Record<RoutePreset, string> = {
  excel: "SS en una cuenta por fases",
  fringes: "SS como fringe en cada línea",
  chapter: "SS al final de cada capítulo",
  atl_btl: "SS separada en ATL y BTL",
};

export interface RouteCategory { id: string; code?: string; label: string }
const isAtl = (c: RouteCategory) => /\b(atl|above)\b/i.test(`${c.code || ""} ${c.label}`) || c.id === "atl";

/** Juegos de partida. Solo cambia dónde va la Seguridad Social. */
export function presetRoutes(preset: RoutePreset, categories: RouteCategory[] = []): Routing {
  const base = defaultRoutes();
  if (preset === "excel") return base;
  // ATL/BTL separa toda la SS (también la de horas extra); fringe y capítulo
  // solo mueven la del salario y dejan la de horas extra en su cuenta.
  const drop = preset === "atl_btl" ? ["ss", "ss_overtime"] : ["ss"];
  const keepR = base.rules.filter((r) => !r.concepts.some((c) => drop.includes(c)));
  const keepB = base.buckets.filter((b) => keepR.some((r) => r.bucketId === b.id));
  let ssB: RouteBucket[]; let ssR: RouteRule[];
  if (preset === "fringes") {
    ssB = [newBucket("b_ss", { label: "SS como fringe", target: "fringe" })];
    ssR = [newRule("r_ss", { concepts: ["ss"], bucketId: "b_ss" })];
  } else if (preset === "chapter") {
    ssB = [newBucket("b_ss", { label: "SS del capítulo", target: "chapter", code: "99.01", description: "Seguridad Social cap. {capitulo}" })];
    ssR = [newRule("r_ss", { concepts: ["ss"], bucketId: "b_ss" })];
  } else {
    const atl = categories.filter(isAtl).map((c) => c.id);
    ssB = [
      newBucket("b_ss_atl", { label: "SS ATL", splitPhase: true, description: "Seguridad Social ATL · {fase}" }),
      newBucket("b_ss_btl", { label: "SS BTL", splitPhase: true, description: "Seguridad Social BTL · {fase}" }),
    ];
    ssR = [
      newRule("r_ss_atl", { concepts: ["ss", "ss_overtime"], categories: atl.length ? atl : ["atl"], bucketId: "b_ss_atl" }),
      newRule("r_ss_btl", { concepts: ["ss", "ss_overtime"], bucketId: "b_ss_btl" }),
    ];
  }
  return { buckets: [...ssB, ...keepB], rules: [...ssR, ...keepR] };
}

/**
 * Lo guardado, en el formato de ahora: reglas antiguas (cada una con su
 * destino) pasan a un concepto de envío cada una, juntando las que escribían
 * en el mismo sitio de la misma forma; y los destinos fijos de la primera
 * versión pasan por routesFromDestinations.
 */
export function normalizeRouting(d: { routes?: unknown; buckets?: unknown; destinations?: unknown }): Routing {
  if (Array.isArray(d.buckets) && Array.isArray(d.routes)) {
    return withoutSalary({
      buckets: (d.buckets as RouteBucket[]).map((b) => newBucket(b.id, b)),
      rules: (d.routes as RouteRule[]).map((r) => newRule(r.id, { ...r, categories: Array.isArray(r.categories) ? r.categories : [] })),
    });
  }
  if (Array.isArray(d.routes)) return withoutSalary(fromLegacyRules(d.routes as LegacyRule[]));
  if (d.destinations) return routesFromDestinations(d.destinations);
  return defaultRoutes();
}

/** El salario ya no se reparte con reglas: se quita de las guardadas, con lo que solo servía para él. */
function withoutSalary(r: Routing): Routing {
  const rules = r.rules.map((x) => ({ ...x, concepts: x.concepts.filter((c) => c !== "salary") })).filter((x, i) => x.concepts.length || !r.rules[i].concepts.includes("salary"));
  const before = new Set(r.rules.map((x) => x.bucketId));
  const after = new Set(rules.map((x) => x.bucketId));
  return { rules, buckets: r.buckets.filter((b) => !before.has(b.id) || after.has(b.id)) };
}

interface LegacyRule {
  id: string; enabled?: boolean; concepts?: string[]; account?: string; group?: string; regime?: "" | Regime; phase?: "" | Phase;
  target?: RouteTarget; code?: string; splitPhase?: boolean; perRow?: boolean; description?: string;
}
function fromLegacyRules(old: LegacyRule[]): Routing {
  const buckets: RouteBucket[] = [];
  const rules: RouteRule[] = [];
  for (const o of old) {
    const target = o.target || "code";
    const same = buckets.find((b) => b.target === target && b.code === (o.code || "") && b.splitPhase === !!o.splitPhase && b.perRow === !!o.perRow && b.description === (o.description || ""));
    let bucket = same;
    if (!bucket) {
      const label = (o.description || "").replace(/\{\w+\}/g, "").replace(/[·\s]+$/g, "").trim()
        || (o.concepts || []).map((c) => ROUTE_CONCEPT_LABEL[c] || c.replace(/^x:/, "")).join(" y ") || "Concepto";
      bucket = newBucket(`b_${o.id.replace(/^r_/, "")}`, { label, target, code: o.code || "", splitPhase: !!o.splitPhase, perRow: !!o.perRow, description: o.description || "" });
      buckets.push(bucket);
    }
    rules.push(newRule(o.id, { enabled: o.enabled !== false, concepts: o.concepts || [], account: o.account || "", group: o.group || "", regime: o.regime || "", phase: o.phase || "", bucketId: bucket.id }));
  }
  return { buckets, rules };
}

// ─── Plan de envío ───────────────────────────────────────────────────────────

/** Una línea que la mesa quiere tener en el presupuesto. */
export interface PlannedLine {
  /** Clave estable para reconocer la línea ya enviada. */
  key: string;
  /** Concepto de envío. */
  bucketId: string;
  /** Primera regla que alimentó la línea. */
  ruleId: string;
  /** Concepto principal (para nombrar cuentas nuevas). */
  concept: string;
  code: string;
  description: string;
  units: number;
  unit: string;
  rate: number;
  total: number;
  /** Porcentaje de SS efectiva sobre esta línea de salario (reglas «fringe»). */
  fringePct?: number;
  rowIds: string[];
}

/** Un importe sin regla que lo recoja. */
export interface Unrouted { rowId: string; concept: string; phase: Phase | null; amount: number; reason: string }

export interface SendPlan {
  lines: PlannedLine[];
  unrouted: Unrouted[];
  /** Importe recogido por cada regla. */
  byRule: Record<string, number>;
  /** Importe que recibe cada concepto de envío. */
  byBucket: Record<string, number>;
}

/** Categoría (id) del capítulo de un código de cuenta, o null. */
export type CategoryOf = (chapterCode: string) => string | null;

interface Item { row: PersonnelRow; concept: string; phase: Phase | null; amount: number; qty?: number; unit?: string }

const r2 = (n: number) => Math.round(n * 100) / 100;
const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function conceptLabel(concept: string, concepts: ExtraConcept[]): string {
  if (concept.startsWith("x:")) return concepts.find((c) => `x:${c.id}` === concept)?.label || concept.slice(2);
  return ROUTE_CONCEPT_LABEL[concept] || concept;
}

function matchAccount(spec: string, account: string): boolean {
  const parts = spec.split(",").map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return true;
  const neg = parts.filter((p) => p.startsWith("!")).map((p) => p.slice(1).trim());
  const pos = parts.filter((p) => !p.startsWith("!"));
  if (neg.some((p) => p && account.startsWith(p))) return false;
  return !pos.length || pos.some((p) => account.startsWith(p));
}

export function ruleMatches(rule: RouteRule, it: { row: PersonnelRow; concept: string; phase: Phase | null }, categoryOf?: CategoryOf): boolean {
  if (!rule.enabled) return false;
  const c = it.concept;
  if (!(rule.concepts.includes(c) || (c.startsWith("x:") && rule.concepts.includes("extras")))) return false;
  if (c === "salary") return false;
  if (rule.regime && it.row.regime !== rule.regime) return false;
  if (rule.phase && it.phase !== rule.phase) return false;
  if (rule.group.trim() && !plain(it.row.group || "").includes(plain(rule.group.trim()))) return false;
  if (rule.categories.length) {
    const cat = categoryOf?.(chapterOf(it.row.account || it.row.group || "")) ?? null;
    if (!cat || !rule.categories.includes(cat)) return false;
  }
  return matchAccount(rule.account, it.row.account || "");
}

/** Código de destino de un concepto de envío para una fila, o null si no se puede resolver. */
export function resolveCode(rule: RouteBucket, row: PersonnelRow): string | null {
  const acc = (row.account || "").trim();
  switch (rule.target) {
    case "row": return acc || null;
    case "code": return rule.code.trim() || null;
    case "chapter": { const ch = chapterOf(acc || row.group || ""); return ch ? `${ch}.${rule.code.trim() || "99.01"}` : null; }
    case "account": return acc.split(".").length >= 2 ? `${accountOf(acc)}.${rule.code.trim() || "99"}` : null;
    case "fringe": return null;
  }
}

function describe(rule: RouteBucket, it: Item, concepts: ExtraConcept[], code: string, ruleConcepts: string[]): string {
  const who = [it.row.description, it.row.name].filter(Boolean).join(" · ") || "Sin nombre";
  const tokens: Record<string, string> = {
    concepto: conceptLabel(it.concept, concepts),
    fase: rule.splitPhase && it.phase ? PHASE_LABEL[it.phase] : "",
    puesto: it.row.description || "", nombre: it.row.name || "", cuenta: it.row.account || "",
    capitulo: chapterOf(code), regimen: it.row.regime === "artista" ? "Artistas" : "Régimen General",
  };
  if (rule.description.trim()) {
    return rule.description.replace(/\{(\w+)\}/g, (_, k) => tokens[k] ?? "").replace(/\s*·\s*(·\s*)+/g, " · ").replace(/^\s*·\s*|\s*·\s*$/g, "").trim() || tokens.concepto;
  }
  if (it.concept === "salary" && rule.perRow) return who;
  const what = rule.label.trim() || (ruleConcepts.length > 1 ? ruleConcepts.map((c) => conceptLabel(c, concepts)).join(" y ") : tokens.concepto);
  return [what, tokens.fase, rule.perRow ? who : ""].filter(Boolean).join(" · ");
}

/** Importes de una fila, por concepto y fase. */
function itemsOf(row: PersonnelRow, r: RowResult, concepts: ExtraConcept[]): Item[] {
  const out: Item[] = [];
  const isTa = row.rateType === "ta";
  for (const p of PHASES) {
    if (r.salaryByPhase[p]) out.push({ row, concept: "salary", phase: p, amount: r.salaryByPhase[p], ...(isTa ? {} : { qty: r.units[p], unit: RATE_LABEL[row.rateType] }) });
    const ss = r.ssByPhase[p] - (p === "prod" ? r.ssOvertime : 0);
    if (Math.abs(ss) >= 0.005) out.push({ row, concept: "ss", phase: p, amount: ss });
  }
  if (r.overtime) out.push({ row, concept: "overtime", phase: "prod", amount: r.overtime });
  if (r.ssOvertime) out.push({ row, concept: "ss_overtime", phase: "prod", amount: r.ssOvertime });
  for (const e of r.extras) {
    const c = concepts.find((x) => x.id === e.conceptId);
    out.push({ row, concept: `x:${e.conceptId}`, phase: e.phase, amount: e.amount, qty: e.qty, unit: c?.unit });
  }
  return out;
}

/** Salario: una línea por persona en la cuenta de su ficha. Fijo, no configurable. */
export const SALARY_BUCKET: RouteBucket = newBucket("b_salary", { label: "Salario", target: "row", perRow: true });
const SALARY_RULE: RouteRule = newRule("salary", { concepts: ["salary"], bucketId: "b_salary" });

export function buildSendPlan(rows: PersonnelRow[], results: Record<string, RowResult>, routing: Routing, concepts: ExtraConcept[], categoryOf?: CategoryOf): SendPlan {
  const { rules, buckets } = routing;
  type Acc = PlannedLine & { _unit: string | null; _qty: number };
  const lines: Acc[] = [];
  const byKey = new Map<string, Acc>();
  const unrouted: Unrouted[] = [];
  const byRule: Record<string, number> = {};
  const byBucket: Record<string, number> = {};
  const fringeByRow = new Map<string, number>();

  for (const row of [...rows].sort((a, b) => a.order - b.order)) {
    const r = results[row.id];
    if (!r) continue;
    for (const it of itemsOf(row, r, concepts)) {
      if (Math.abs(it.amount) < 0.005) continue;
      // El salario no pasa por reglas: siempre a la cuenta de la ficha de la persona.
      const isSalary = it.concept === "salary";
      if (isSalary && !(row.account || "").trim()) { unrouted.push({ rowId: row.id, concept: it.concept, phase: it.phase, amount: it.amount, reason: "La persona no tiene cuenta" }); continue; }
      const rule = isSalary ? SALARY_RULE : rules.find((x) => ruleMatches(x, it, categoryOf));
      if (!rule) { unrouted.push({ rowId: row.id, concept: it.concept, phase: it.phase, amount: it.amount, reason: "Ninguna regla lo recoge" }); continue; }
      const bucket = isSalary ? SALARY_BUCKET : buckets.find((b) => b.id === rule.bucketId);
      if (!bucket) { unrouted.push({ rowId: row.id, concept: it.concept, phase: it.phase, amount: it.amount, reason: "La regla no tiene concepto de envío" }); continue; }
      byRule[rule.id] = r2((byRule[rule.id] || 0) + it.amount);
      byBucket[bucket.id] = r2((byBucket[bucket.id] || 0) + it.amount);
      if (bucket.target === "fringe") {
        if (it.concept !== "ss" && it.concept !== "ss_overtime") { unrouted.push({ rowId: row.id, concept: it.concept, phase: it.phase, amount: it.amount, reason: "Solo la Seguridad Social puede ir como fringe" }); continue; }
        fringeByRow.set(row.id, (fringeByRow.get(row.id) || 0) + it.amount);
        continue;
      }
      const code = resolveCode(bucket, row);
      if (!code) { unrouted.push({ rowId: row.id, concept: it.concept, phase: it.phase, amount: it.amount, reason: bucket.target === "code" ? `«${bucket.label || "Concepto"}» no tiene código` : "La fila no tiene cuenta" }); continue; }
      const key = `${bucket.id}|${code}|${bucket.splitPhase ? it.phase || "-" : "-"}|${bucket.perRow ? row.id : "-"}`;
      const cur = byKey.get(key);
      if (cur) {
        cur.total = r2(cur.total + it.amount);
        if (!cur.rowIds.includes(row.id)) cur.rowIds.push(row.id);
        if (cur._unit !== null && it.unit === cur._unit && it.qty != null) cur._qty += it.qty; else cur._unit = null;
        continue;
      }
      const l: Acc = {
        key, bucketId: bucket.id, ruleId: rule.id, concept: it.concept, code, description: describe(bucket, it, concepts, code, rule.concepts),
        units: 1, unit: "Fijo", rate: 0, total: r2(it.amount), rowIds: [row.id],
        _unit: it.unit && it.qty != null ? it.unit : null, _qty: it.qty || 0,
      };
      byKey.set(key, l);
      lines.push(l);
    }
  }

  // Unidades: si todo lo de la línea se cuenta igual (semanas, días, km...), se envía como cantidad × precio.
  for (const l of byKey.values()) {
    const q = r2(l._qty);
    if (l._unit && q > 0) { l.units = q; l.unit = l._unit; l.rate = Math.round((l.total / q) * 10000) / 10000; }
    else { l.units = 1; l.unit = "Fijo"; l.rate = l.total; }
  }

  // Fringes: SS efectiva sobre las líneas de salario de cada fila.
  if (fringeByRow.size) {
    const salaryLines = lines.filter((l) => l.concept === "salary");
    const covered = new Set<string>();
    for (const l of salaryLines) {
      const ss = l.rowIds.reduce((a, id) => a + (fringeByRow.get(id) || 0), 0);
      if (!ss) continue;
      const salaryOfRows = l.rowIds.reduce((a, id) => a + (results[id]?.salary || 0), 0);
      if (salaryOfRows) { l.fringePct = Math.round((ss / salaryOfRows) * 10000) / 100; l.rowIds.forEach((id) => covered.add(id)); }
    }
    for (const [rowId, amount] of fringeByRow) if (!covered.has(rowId)) unrouted.push({ rowId, concept: "ss", phase: null, amount, reason: "No hay línea de salario donde poner el fringe" });
  }

  return { lines: lines.map(({ _unit, _qty, ...l }) => { void _unit; void _qty; return l; }), unrouted, byRule, byBucket };
}

/** Conceptos y reglas a partir de los destinos fijos que se guardaban antes (plantilla de SS + códigos por concepto). */
export function routesFromDestinations(d: any): Routing {
  const preset: RoutePreset = d?.ssTemplate === "fringes" ? "fringes" : d?.ssTemplate === "chapter" ? "chapter" : "excel";
  const codes: Record<string, unknown> = {
    b_ss_art: d?.ssArtista, b_ss_gen: d?.ssGeneral, b_ssot_art: d?.ssArtista, b_ssot_gen: d?.ssGeneral,
    b_ot_elec: d?.overtimeSpecial, b_ot: d?.overtimeOther, b_dietas: d?.dietas, b_com_prep: d?.comidasPrep, b_com: d?.comidasPost, b_km: d?.kmCoche,
  };
  const base = presetRoutes(preset);
  return {
    buckets: base.buckets.map((b) => { const c = codes[b.id]; return typeof c === "string" && c.trim() && b.target === "code" ? { ...b, code: c.trim() } : b; }),
    rules: base.rules.map((r) => (r.id === "r_ot_elec" && typeof d?.overtimeSpecialPrefix === "string" ? { ...r, account: d.overtimeSpecialPrefix } : r)),
  };
}
