/**
 * Mesa de personal › reglas de destino.
 *
 * Cada importe que sale de la mesa (salario, Seguridad Social, horas extra,
 * SS de horas extra y cada complemento del proyecto, por fase) se manda a una
 * línea del presupuesto con la primera regla que lo cumple, de arriba abajo.
 * Una regla dice:
 *   - qué conceptos recoge,
 *   - cuándo aplica (cuentas por prefijo, con «!» para excluir; texto del
 *     grupo; régimen; fase),
 *   - a dónde va: la línea de la propia fila, un código fijo, una línea al
 *     final del capítulo o de la cuenta de la fila, o como fringe sobre la
 *     línea del salario,
 *   - y cómo se agrupa: separada por fase y/o una línea por persona.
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

/** Conceptos base; los complementos son x:<id>. «extras» recoge todos los complementos. */
export const BASE_CONCEPTS = ["salary", "ss", "overtime", "ss_overtime"] as const;
export const ROUTE_CONCEPT_LABEL: Record<string, string> = {
  salary: "Salario", ss: "Seguridad Social", overtime: "Horas extra", ss_overtime: "SS horas extra", extras: "Todos los complementos",
};

export interface RouteRule {
  id: string;
  enabled: boolean;
  /** salary, ss, overtime, ss_overtime, extras o x:<complemento>. */
  concepts: string[];
  /** Prefijos de cuenta separados por coma; «!03.11» excluye. Vacío = todas. */
  account: string;
  /** Texto que contiene el grupo de la fila. Vacío = todos. */
  group: string;
  regime: "" | Regime;
  phase: "" | Phase;
  target: RouteTarget;
  /** code: código de línea completo. chapter: sufijo tras el capítulo (99.01). account: sufijo tras la cuenta (99). */
  code: string;
  splitPhase: boolean;
  perRow: boolean;
  /** Plantilla: {concepto} {fase} {puesto} {nombre} {cuenta} {capitulo} {regimen}. Vacío = automática. */
  description: string;
}

export const newRule = (id: string, patch: Partial<RouteRule> = {}): RouteRule => ({
  id, enabled: true, concepts: [], account: "", group: "", regime: "", phase: "",
  target: "code", code: "", splitPhase: false, perRow: false, description: "", ...patch,
});

/** Reglas que reproducen el Excel de presupuesto. */
export function defaultRoutes(): RouteRule[] {
  return [
    newRule("r_salary", { concepts: ["salary"], target: "row", perRow: true }),
    newRule("r_ss_art", { concepts: ["ss"], regime: "artista", code: "10.01.09", splitPhase: true, description: "Seguridad Social Artistas · {fase}" }),
    newRule("r_ss_gen", { concepts: ["ss"], regime: "general", code: "10.01.08", splitPhase: true, description: "Seguridad Social Régimen General · {fase}" }),
    newRule("r_ssot_art", { concepts: ["ss_overtime"], regime: "artista", code: "10.01.09", description: "Seguridad Social horas extra Artistas" }),
    newRule("r_ssot_gen", { concepts: ["ss_overtime"], regime: "general", code: "10.01.08", description: "Seguridad Social horas extra Régimen General" }),
    newRule("r_ot_elec", { concepts: ["overtime"], account: "03.11", code: "03.14.01", description: "Horas extra eléctricos y maquinistas" }),
    newRule("r_ot", { concepts: ["overtime"], code: "03.14.02", description: "Horas extra" }),
    newRule("r_dietas", { concepts: ["x:dieta", "x:media"], code: "07.03.08", description: "Dietas" }),
    newRule("r_com_prep", { concepts: ["x:comida"], phase: "prep", code: "07.03.07", description: "Comidas en preparación" }),
    newRule("r_com", { concepts: ["x:comida"], code: "07.03.08", description: "Comidas" }),
    newRule("r_km", { concepts: ["x:km", "x:coche"], code: "06.02.03", description: "Kilometraje y coche" }),
  ];
}

export type RoutePreset = "excel" | "fringes" | "chapter";
export const PRESET_LABEL: Record<RoutePreset, string> = {
  excel: "SS en una cuenta por fases",
  fringes: "SS como fringe en cada línea",
  chapter: "SS al final de cada capítulo",
};

/** Juegos de reglas de partida. Solo cambia dónde va la Seguridad Social. */
export function presetRoutes(preset: RoutePreset): RouteRule[] {
  const base = defaultRoutes();
  if (preset === "excel") return base;
  const noSs = base.filter((r) => !r.concepts.includes("ss"));
  const ss = preset === "fringes"
    ? newRule("r_ss", { concepts: ["ss"], target: "fringe" })
    : newRule("r_ss", { concepts: ["ss"], target: "chapter", code: "99.01", description: "Seguridad Social cap. {capitulo}" });
  return [noSs[0], ss, ...noSs.slice(1)];
}

// ─── Plan de envío ───────────────────────────────────────────────────────────

/** Una línea que la mesa quiere tener en el presupuesto. */
export interface PlannedLine {
  /** Clave estable para reconocer la línea ya enviada. */
  key: string;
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
}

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

export function ruleMatches(rule: RouteRule, it: { row: PersonnelRow; concept: string; phase: Phase | null }): boolean {
  if (!rule.enabled) return false;
  const c = it.concept;
  if (!(rule.concepts.includes(c) || (c.startsWith("x:") && rule.concepts.includes("extras")))) return false;
  if (rule.regime && it.row.regime !== rule.regime) return false;
  if (rule.phase && it.phase !== rule.phase) return false;
  if (rule.group.trim() && !plain(it.row.group || "").includes(plain(rule.group.trim()))) return false;
  return matchAccount(rule.account, it.row.account || "");
}

/** Código de destino de una regla para una fila, o null si no se puede resolver. */
export function resolveCode(rule: RouteRule, row: PersonnelRow): string | null {
  const acc = (row.account || "").trim();
  switch (rule.target) {
    case "row": return acc || null;
    case "code": return rule.code.trim() || null;
    case "chapter": { const ch = chapterOf(acc || row.group || ""); return ch ? `${ch}.${rule.code.trim() || "99.01"}` : null; }
    case "account": return acc.split(".").length >= 2 ? `${accountOf(acc)}.${rule.code.trim() || "99"}` : null;
    case "fringe": return null;
  }
}

function describe(rule: RouteRule, it: Item, concepts: ExtraConcept[], code: string): string {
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
  const what = rule.concepts.length > 1 ? rule.concepts.map((c) => conceptLabel(c, concepts)).join(" y ") : tokens.concepto;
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

export function buildSendPlan(rows: PersonnelRow[], results: Record<string, RowResult>, rules: RouteRule[], concepts: ExtraConcept[]): SendPlan {
  type Acc = PlannedLine & { _unit: string | null; _qty: number };
  const lines: Acc[] = [];
  const byKey = new Map<string, Acc>();
  const unrouted: Unrouted[] = [];
  const byRule: Record<string, number> = {};
  const fringeByRow = new Map<string, number>();

  for (const row of [...rows].sort((a, b) => a.order - b.order)) {
    const r = results[row.id];
    if (!r) continue;
    for (const it of itemsOf(row, r, concepts)) {
      if (Math.abs(it.amount) < 0.005) continue;
      const rule = rules.find((x) => ruleMatches(x, it));
      if (!rule) { unrouted.push({ rowId: row.id, concept: it.concept, phase: it.phase, amount: it.amount, reason: "Ninguna regla lo recoge" }); continue; }
      byRule[rule.id] = r2((byRule[rule.id] || 0) + it.amount);
      if (rule.target === "fringe") {
        if (it.concept !== "ss" && it.concept !== "ss_overtime") { unrouted.push({ rowId: row.id, concept: it.concept, phase: it.phase, amount: it.amount, reason: "Solo la Seguridad Social puede ir como fringe" }); continue; }
        fringeByRow.set(row.id, (fringeByRow.get(row.id) || 0) + it.amount);
        continue;
      }
      const code = resolveCode(rule, row);
      if (!code) { unrouted.push({ rowId: row.id, concept: it.concept, phase: it.phase, amount: it.amount, reason: rule.target === "code" ? "La regla no tiene código" : "La fila no tiene cuenta" }); continue; }
      const key = `${rule.id}|${code}|${rule.splitPhase ? it.phase || "-" : "-"}|${rule.perRow ? row.id : "-"}`;
      const cur = byKey.get(key);
      if (cur) {
        cur.total = r2(cur.total + it.amount);
        if (!cur.rowIds.includes(row.id)) cur.rowIds.push(row.id);
        if (cur._unit !== null && it.unit === cur._unit && it.qty != null) cur._qty += it.qty; else cur._unit = null;
        continue;
      }
      const l: Acc = {
        key, ruleId: rule.id, concept: it.concept, code, description: describe(rule, it, concepts, code),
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

  return { lines: lines.map(({ _unit, _qty, ...l }) => { void _unit; void _qty; return l; }), unrouted, byRule };
}

/** Reglas a partir de los destinos fijos que se guardaban antes (plantilla de SS + códigos por concepto). */
export function routesFromDestinations(d: any): RouteRule[] {
  const preset: RoutePreset = d?.ssTemplate === "fringes" ? "fringes" : d?.ssTemplate === "chapter" ? "chapter" : "excel";
  const codes: Record<string, unknown> = {
    r_ss_art: d?.ssArtista, r_ss_gen: d?.ssGeneral, r_ssot_art: d?.ssArtista, r_ssot_gen: d?.ssGeneral,
    r_ot_elec: d?.overtimeSpecial, r_ot: d?.overtimeOther, r_dietas: d?.dietas, r_com_prep: d?.comidasPrep, r_com: d?.comidasPost, r_km: d?.kmCoche,
  };
  return presetRoutes(preset).map((r) => {
    const c = codes[r.id];
    const patch: Partial<RouteRule> = typeof c === "string" && c.trim() && r.target === "code" ? { code: c.trim() } : {};
    if (r.id === "r_ot_elec" && typeof d?.overtimeSpecialPrefix === "string") patch.account = d.overtimeSpecialPrefix;
    return { ...r, ...patch };
  });
}
