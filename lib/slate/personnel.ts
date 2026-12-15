/**
 * Mesa de personal (Slate › Presupuesto): tablero de trabajo opcional para
 * calcular salarios, Seguridad Social, horas extra y complementos del
 * equipo, con los mismos cálculos que la hoja «Personal» y «Parámetros» del
 * Excel de presupuesto. Lo que sale de aquí luego se envía a las cuentas que
 * use cada presupuesto con reglas de destino (ver personnelRoutes).
 *
 * Todo es puro: no toca Firestore. Los campos numéricos son texto para
 * admitir Globales y fórmulas (SEMANAS_RODAJE * 5).
 */
import { evaluateFieldExpr } from "@/lib/budgeting";

export type Phase = "prep" | "prod" | "post";
export const PHASES: Phase[] = ["prep", "prod", "post"];
export const PHASE_LABEL: Record<Phase, string> = { prep: "Preparación", prod: "Rodaje", post: "Postproducción" };
export const PHASE_SHORT: Record<Phase, string> = { prep: "PREP", prod: "PROD", post: "POST" };

export type RateType = "dia" | "semana" | "mes" | "ta";
export const RATE_LABEL: Record<RateType, string> = { dia: "Día", semana: "Semana", mes: "Mes", ta: "T/A" };
export type RowMode = "units" | "relative" | "dates" | "daily";
export const MODE_LABEL: Record<RowMode, string> = { units: "Sin fechas", relative: "Relativo a la fase", dates: "Fechas exactas", daily: "Daily" };
export type Regime = "general" | "artista";

// ─── Parámetros ──────────────────────────────────────────────────────────────

export interface ArtistBand { from: number; max: number }

export interface PersonnelParams {
  id: string;
  label: string;
  /** YYYY-MM-DD: desde cuándo valen (normalmente 1 de enero). */
  validFrom: string;
  /** Si aún no se ha publicado la orden de cotización del año. */
  provisional?: boolean;
  source?: string;
  ssCc: number;
  ssMei: number;
  ssDesempleo: number;
  ssFogasa: number;
  ssFp: number;
  ssAtep: number;
  /** Cotización adicional por horas extra (se suma a desempleo, FOGASA, FP y AT/EP). */
  ssHeAdicional: number;
  /** € por contrato de menos de 30 días. */
  shortContract: number;
  baseMaxMonthly: number;
  /** Base mínima diaria por grupo de cotización 1..11. */
  baseMinDaily: number[];
  /** Artistas: base máxima diaria según la retribución diaria. */
  artistMax: ArtistBand[];
}

export const PARAMS_2026: PersonnelParams = {
  id: "p2026",
  label: "2026",
  validFrom: "2026-01-01",
  source: "Orden PJC/297/2026",
  ssCc: 0.236,
  ssMei: 0.0075,
  ssDesempleo: 0.067,
  ssFogasa: 0.002,
  ssFp: 0.006,
  ssAtep: 0.015,
  ssHeAdicional: 0.236,
  shortContract: 33.62,
  baseMaxMonthly: 5101.2,
  baseMinDaily: [66.31, 54.99, 47.84, 47.48, 47.48, 47.48, 47.48, 47.48, 47.48, 47.48, 47.48],
  artistMax: [{ from: 0, max: 340 }, { from: 577.01, max: 428 }, { from: 1038.01, max: 511 }, { from: 1737.01, max: 678.6 }],
};

// ─── Complementos del proyecto ──────────────────────────────────────────────
// Cada proyecto define los suyos (dietas, comidas, kilometraje, coche,
// alojamiento...): precio, si cotizan y si se cuentan por fase.

/** si: cotiza todo · no: nada · exceso: solo lo que pasa del importe exento. */
export type Cotiza = "si" | "no" | "exceso";
export const COTIZA_LABEL: Record<Cotiza, string> = { si: "Cotiza", no: "No cotiza", exceso: "Cotiza el exceso" };

export interface ExtraConcept {
  id: string;
  label: string;
  /** Unidad de la cantidad: día, km, semana, ud. */
  unit: string;
  /** Precio por unidad (admite Globales). */
  price: string;
  /** Importe exento por unidad, solo con cotiza = exceso. */
  exempt: string;
  cotiza: Cotiza;
  /** La cantidad se pide por fase (PREP, PROD, POST). */
  byPhase: boolean;
}

export const DEFAULT_CONCEPTS: ExtraConcept[] = [
  { id: "dieta", label: "Dieta completa", unit: "día", price: "53,34", exempt: "53,34", cotiza: "exceso", byPhase: false },
  { id: "media", label: "Media dieta", unit: "día", price: "26,67", exempt: "26,67", cotiza: "exceso", byPhase: false },
  { id: "comida", label: "Comida", unit: "ud", price: "15", exempt: "", cotiza: "si", byPhase: true },
  { id: "km", label: "Kilometraje", unit: "km", price: "0,26", exempt: "0,26", cotiza: "exceso", byPhase: false },
  { id: "coche", label: "Coche", unit: "semana", price: "150", exempt: "", cotiza: "si", byPhase: false },
];

/** Clave del campo de cantidad de un complemento en la fila. */
export const extraKey = (id: string, phase?: Phase | null) => (phase ? `${id}:${phase}` : id);

// ─── Grupo de cotización automático ─────────────────────────────────────────
// El convenio no asigna grupos: son categorías de la Seguridad Social y solo
// cambian el importe cuando la retribución diaria queda por debajo de la base
// mínima. Al presupuestar se deduce del puesto con esta tabla orientativa.

export interface GrupoRule { id: string; match: string; grupo: number }

export const DEFAULT_GRUPO_RULES: GrupoRule[] = [
  { id: "g10", match: "meritorio, runner, prácticas", grupo: 10 },
  { id: "g7", match: "auxiliar, secretari", grupo: 7 },
  { id: "g4", match: "ayudante, asistente", grupo: 4 },
  { id: "g8", match: "conductor, chófer, eléctrico, maquinista, carpinter, pintor, peluquer, maquillador, sastr", grupo: 8 },
  { id: "g3", match: "jefe, jefa, coordinador, supervisor, diseñador, montador, script, regidor", grupo: 3 },
  { id: "g1", match: "director, directora, productor, productora, guionista, realizador", grupo: 1 },
];
/** Grupo si ningún puesto coincide (del 4 al 11 la base mínima es la misma). */
export const GRUPO_FALLBACK = 4;

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Grupo deducido del puesto con la tabla (la primera regla que coincide). */
export function guessGrupo(description: string, rules: GrupoRule[] = DEFAULT_GRUPO_RULES): number {
  const d = plain(description || "");
  if (d) for (const r of rules) {
    const words = r.match.split(",").map((w) => plain(w.trim())).filter(Boolean);
    if (words.some((w) => d.includes(w))) return r.grupo;
  }
  return GRUPO_FALLBACK;
}

export const ssRate = (p: PersonnelParams) => p.ssCc + p.ssMei + p.ssDesempleo + p.ssFogasa + p.ssFp + p.ssAtep;
export const ssOvertimeRate = (p: PersonnelParams) => p.ssHeAdicional + p.ssDesempleo + p.ssFogasa + p.ssFp + p.ssAtep;
export const baseMaxDaily = (p: PersonnelParams) => p.baseMaxMonthly / 30;
export const minDaily = (p: PersonnelParams, grupo: number) => p.baseMinDaily[Math.min(Math.max(Math.round(grupo || 1), 1), p.baseMinDaily.length) - 1] ?? 0;
export function artistMaxDaily(p: PersonnelParams, daily: number): number {
  // Igual que MATCH(...;1): la última franja cuyo «desde» es <= la retribución diaria.
  let max = p.artistMax[0]?.max ?? 0;
  for (const b of [...p.artistMax].sort((a, z) => a.from - z.from)) if (daily >= b.from) max = b.max;
  return max;
}

/** Versión vigente en una fecha (la última cuyo validFrom es <= fecha); si ninguna, la más antigua. */
export function paramsAt(versions: PersonnelParams[], date: string): PersonnelParams {
  const sorted = [...versions].sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  let found = sorted[0] || PARAMS_2026;
  for (const v of sorted) if (v.validFrom <= date) found = v;
  return found;
}

// ─── Filas y cabecera ────────────────────────────────────────────────────────

export interface YearShare { year: number; pct: string }
export interface Tramo { id: string; start: string; end: string; phase: Phase }
export interface RelSeg { id: string; phase: Phase; fromWeek: string; weeks: string }

export interface PersonnelRow {
  id: string;
  /** Capítulo o cuenta para agrupar ("02.01 Protagonistas"). */
  group: string;
  /** Cuenta de destino del salario ("02.01.01"). */
  account: string;
  description: string;
  name: string;
  regime: Regime;
  grupo: number;
  /** Grupo deducido del puesto (tabla del proyecto); si no, `grupo`. */
  grupoAuto?: boolean;
  rateType: RateType;
  rate: string;
  mode: RowMode;
  /** Sin fechas: unidades de la tarifa por fase. En T/A, parte del importe por fase (normalmente 1 en una). */
  units: Record<Phase, string>;
  /** Solo T/A sin fechas: meses de alta. */
  taMonths: string;
  /** Año (sin fechas y daily); vacío = el de la cabecera. */
  year?: number | null;
  /** Reparto entre años (sin fechas y daily). */
  split?: YearShare[] | null;
  rel?: RelSeg[];
  tramos?: Tramo[];
  jornadas?: string;
  /** Daily: por defecto cada jornada es un contrato; agrupadas = un único contrato. */
  dailyGrouped?: boolean;
  dailyPhase?: Phase;
  overtimeHours: string;
  overtimeRate: string;
  /** Cantidad de cada complemento, por extraKey (id o id:fase). */
  extras: Record<string, string>;
  /** Precio propio de un complemento para esta persona (vacío = el del proyecto). */
  extraPrices?: Record<string, string>;
  order: number;
}

export interface PhaseHeader { start?: string | null; weeks: string }
export interface Raise { id: string; from: string; pct: string }

export interface PersonnelHeader {
  year: number;
  phases: Record<Phase, PhaseHeader>;
  /** Jornadas por semana para tarifas por día cuando hay fechas o semanas. */
  daysPerWeek: number;
  /** Subidas de convenio sobre la tarifa desde una fecha (porcentaje, p.ej. "3"). */
  raises: Raise[];
}

export function emptyRow(id: string, order: number, patch: Partial<PersonnelRow> = {}): PersonnelRow {
  return {
    id, group: "", account: "", description: "", name: "", regime: "artista", grupo: GRUPO_FALLBACK, grupoAuto: true,
    rateType: "semana", rate: "", mode: "units", units: { prep: "", prod: "", post: "" }, taMonths: "",
    year: null, split: null, rel: [], tramos: [], jornadas: "", dailyGrouped: false, dailyPhase: "prod",
    overtimeHours: "", overtimeRate: "", extras: {}, extraPrices: {}, order, ...patch,
  };
}

/** Pasa una fila guardada con los complementos fijos de antes (dietas, comidas, km, coche) a los del proyecto. */
export function migrateRow(raw: any): PersonnelRow {
  if (raw && raw.extras && typeof raw.extras === "object") return raw as PersonnelRow;
  const { dietas, mediasDietas, comidasPrep, comidasPost, km, cocheWeeks, cocheRate, ...rest } = raw || {};
  const extras: Record<string, string> = {};
  const put = (k: string, v: unknown) => { if (v != null && String(v).trim()) extras[k] = String(v); };
  put("dieta", dietas); put("media", mediasDietas); put("comida:prep", comidasPrep); put("comida:post", comidasPost);
  put("km", km); put("coche", cocheWeeks);
  const extraPrices: Record<string, string> = {};
  if (cocheRate != null && String(cocheRate).trim()) extraPrices.coche = String(cocheRate);
  return { ...rest, extras, extraPrices } as PersonnelRow;
}

/** Complementos del proyecto a partir de unos parámetros antiguos que aún los llevaban. */
export function conceptsFromLegacyParams(p: any): ExtraConcept[] {
  if (!p) return DEFAULT_CONCEPTS.map((c) => ({ ...c }));
  const t = (n: unknown, fb: string) => (typeof n === "number" ? String(n).replace(".", ",") : fb);
  return DEFAULT_CONCEPTS.map((c) => {
    switch (c.id) {
      case "dieta": return { ...c, price: t(p.dietaCompleta, c.price), exempt: t(p.exentoDieta, c.exempt) };
      case "media": return { ...c, price: t(p.mediaDieta, c.price), exempt: t(p.exentoMediaDieta, c.exempt) };
      case "comida": return { ...c, price: t(p.comida, c.price), cotiza: p.comidasCotizan === false ? "no" : "si" };
      case "km": return { ...c, price: t(p.km, c.price), exempt: t(p.exentoKm, c.exempt) };
      case "coche": return { ...c, price: t(p.cocheSemana, c.price), cotiza: p.cocheCotiza === false ? "no" : "si" };
      default: return { ...c };
    }
  });
}

export function defaultHeader(year: number): PersonnelHeader {
  return {
    year,
    phases: { prep: { start: null, weeks: "" }, prod: { start: null, weeks: "" }, post: { start: null, weeks: "" } },
    daysPerWeek: 5,
    raises: [],
  };
}

// ─── Fórmulas ────────────────────────────────────────────────────────────────

/** Evalúa un campo admitiendo coma decimal ("1,5") además de Globales. */
export function num(text: string | number | undefined | null, values: Record<string, number>): { value: number; error?: string } {
  if (typeof text === "number") return { value: text };
  const t = (text || "").trim();
  if (!t) return { value: 0 };
  const normalized = /^-?\d+,\d+$/.test(t) ? t.replace(",", ".") : t;
  return evaluateFieldExpr(normalized, values);
}

/** Códigos de Global que aparecen en un texto y no existen. */
export function unknownCodes(text: string, values: Record<string, number>): string[] {
  const out: string[] = [];
  for (const m of (text || "").matchAll(/[A-Za-z_][A-Za-z0-9_]*/g)) if (!(m[0] in values) && !out.includes(m[0])) out.push(m[0]);
  return out;
}

// ─── Fechas ──────────────────────────────────────────────────────────────────

const DAY = 86400000;
export const parseDate = (s: string) => new Date(`${s}T00:00:00Z`);
export const fmtDate = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => fmtDate(new Date(parseDate(s).getTime() + n * DAY));
export const daysBetween = (a: string, b: string) => Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / DAY) + 1;

function isWorkday(d: Date, perWeek: number): boolean {
  const wd = (d.getUTCDay() + 6) % 7; // 0 = lunes
  return wd < Math.min(Math.max(perWeek, 1), 7);
}

/** Fracción del año que queda a partir de una fecha (para subidas en filas sin fechas). */
function fracAfter(from: string, year: number): number {
  const y0 = `${year}-01-01`, y1 = `${year}-12-31`;
  if (from <= y0) return 1;
  if (from > y1) return 0;
  return daysBetween(from, y1) / daysBetween(y0, y1);
}

// ─── Cálculo ─────────────────────────────────────────────────────────────────

/** Trozo de trabajo: un mes (con fechas) o un año (sin fechas). */
interface Slice {
  phase: Phase;
  /** "2026-03" o "2026". */
  key: string;
  year: number;
  paramDate: string;
  /** Días de alta. */
  days: number;
  /** Unidades de tarifa (con T/A, fracción del importe). */
  units: number;
  raise: number;
  contract: number;
}

export interface YearBreak { year: number; days: number; salary: number; ss: number; paramsLabel: string; provisional?: boolean }

export type WarningKind = "short" | "capped" | "minimum" | "dieta";
export interface RowWarning { kind: WarningKind; text: string; amount?: number }

export interface ExtraAmount { conceptId: string; phase: Phase | null; qty: number; price: number; amount: number }

export interface RowResult {
  id: string;
  salaryByPhase: Record<Phase, number>;
  salary: number;
  units: Record<Phase, number>;
  overtime: number;
  /** Complementos con cantidad, por concepto y fase. */
  extras: ExtraAmount[];
  extrasTotal: number;
  /** Grupo de cotización usado (deducido o fijado). */
  grupo: number;
  days: number;
  contracts: number;
  shortContracts: number;
  cotizable: number;
  base: number;
  ss: number;
  ssOvertime: number;
  ssByPhase: Record<Phase, number>;
  total: number;
  years: YearBreak[];
  warnings: RowWarning[];
  /** Explicación de cada celda calculada. */
  explain: Record<string, string[]>;
  errors: string[];
  /** Tramos con fecha (para la línea de tiempo), ya resueltos. */
  spans: { phase: Phase; start: string; end: string; source: "tramo" | "rel"; index: number }[];
}

export interface ComputeContext {
  header: PersonnelHeader;
  params: PersonnelParams[];
  values: Record<string, number>;
  /** Complementos del proyecto (por defecto, los del Excel). */
  concepts?: ExtraConcept[];
  /** Tabla de grupo automático del proyecto. */
  grupoRules?: GrupoRule[];
}

export const effectiveGrupo = (row: PersonnelRow, rules?: GrupoRule[]) => (row.grupoAuto ? guessGrupo(row.description, rules) : row.grupo || GRUPO_FALLBACK);

const r2 = (n: number) => Math.round(n * 100) / 100;
export const eur = (n: number) => {
  const [int, dec] = Math.abs(n).toFixed(2).split(".");
  return `${n < -0.004 ? "−" : ""}${int.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${dec} €`;
};
const n2 = (n: number) => (Math.round(n * 100) / 100).toLocaleString("es-ES", { maximumFractionDigits: 2 });

const unitDays: Record<RateType, number> = { dia: 1, semana: 7, mes: 30, ta: 0 };

/** Fechas de inicio y fin de un segmento relativo, si la fase tiene fecha de inicio. */
export function relSpan(seg: RelSeg, header: PersonnelHeader, values: Record<string, number>): { start: string; end: string } | null {
  const ph = header.phases[seg.phase];
  if (!ph?.start) return null;
  const from = Math.max(1, num(seg.fromWeek || "1", values).value || 1);
  const weeks = seg.weeks.trim() ? num(seg.weeks, values).value : num(ph.weeks, values).value;
  if (!(weeks > 0)) return null;
  const start = addDays(ph.start, Math.round((from - 1) * 7));
  return { start, end: addDays(start, Math.round(weeks * 7) - 1) };
}

/** Fecha de inicio y fin de cada fase de la cabecera (si tiene fecha y semanas). */
export function phaseSpan(header: PersonnelHeader, phase: Phase, values: Record<string, number>): { start: string; end: string } | null {
  const ph = header.phases[phase];
  if (!ph?.start) return null;
  const weeks = num(ph.weeks, values).value;
  if (!(weeks > 0)) return { start: ph.start, end: ph.start };
  return { start: ph.start, end: addDays(ph.start, Math.round(weeks * 7) - 1) };
}

function yearShares(row: PersonnelRow, header: PersonnelHeader, values: Record<string, number>): { year: number; share: number }[] {
  const base = row.year || header.year;
  const split = (row.split || []).filter((s) => s.year);
  if (!split.length) return [{ year: base, share: 1 }];
  const parts = split.map((s) => ({ year: s.year, share: Math.max(0, num(s.pct, values).value) / 100 }));
  const used = parts.reduce((a, p) => a + p.share, 0);
  if (used < 1 && !parts.some((p) => p.year === base)) parts.unshift({ year: base, share: 1 - used });
  const tot = parts.reduce((a, p) => a + p.share, 0) || 1;
  return parts.map((p) => ({ year: p.year, share: p.share / tot }));
}

function raiseForDate(header: PersonnelHeader, date: string, values: Record<string, number>): number {
  let f = 1;
  for (const r of header.raises || []) if (r.from && r.from <= date) f *= 1 + num(r.pct, values).value / 100;
  return f;
}
function raiseForYear(header: PersonnelHeader, year: number, values: Record<string, number>): number {
  let f = 1;
  for (const r of header.raises || []) if (r.from) f *= 1 + (num(r.pct, values).value / 100) * fracAfter(r.from, year);
  return f;
}

/** Días de tramos con fecha, cortados por día. */
function datedSlices(spans: { phase: Phase; start: string; end: string }[], row: PersonnelRow, ctx: ComputeContext, contractOf: (i: number) => number): Slice[] {
  const map = new Map<string, Slice>();
  const perWeek = ctx.header.daysPerWeek || 5;
  // T/A: el importe se reparte por días entre todos los tramos.
  const totalDays = spans.reduce((a, s) => a + Math.max(0, daysBetween(s.start, s.end)), 0) || 1;
  spans.forEach((s, i) => {
    const n = daysBetween(s.start, s.end);
    for (let k = 0; k < n; k++) {
      const d = new Date(parseDate(s.start).getTime() + k * DAY);
      const ds = fmtDate(d);
      const key = ds.slice(0, 7);
      const raise = raiseForDate(ctx.header, ds, ctx.values);
      const units = row.rateType === "dia" ? (isWorkday(d, perWeek) ? 1 : 0)
        : row.rateType === "semana" ? 1 / 7
        : row.rateType === "mes" ? 1 / 30
        : 1 / totalDays;
      const id = `${s.phase}|${key}|${raise}|${contractOf(i)}`;
      const cur = map.get(id);
      if (cur) { cur.days += 1; cur.units += units; }
      else map.set(id, { phase: s.phase, key, year: d.getUTCFullYear(), paramDate: `${key}-01`, days: 1, units, raise, contract: contractOf(i) });
    }
  });
  return [...map.values()];
}

export function computeRow(row: PersonnelRow, ctx: ComputeContext): RowResult {
  const { header, values } = ctx;
  const errors: string[] = [];
  const ev = (label: string, t: string | undefined) => {
    const r = num(t, values);
    if (r.error) errors.push(`${label}: ${r.error}`);
    return r.value;
  };
  const rate = ev("Tarifa", row.rate);
  const grupo = effectiveGrupo(row, ctx.grupoRules);
  const explain: Record<string, string[]> = {};
  const spans: RowResult["spans"] = [];
  let slices: Slice[] = [];
  let contractCount = 1;
  let oneDayContracts = false;

  if (row.mode === "dates" || (row.mode === "relative" && (row.rel || []).some((s) => relSpan(s, header, values)))) {
    const list = row.mode === "dates"
      ? (row.tramos || []).filter((t) => t.start && t.end && t.end >= t.start).map((t, i) => ({ phase: t.phase, start: t.start, end: t.end, source: "tramo" as const, index: i }))
      : (row.rel || []).map((s, i) => ({ s, sp: relSpan(s, header, values), i })).filter((x) => x.sp).map(({ s, sp, i }) => ({ phase: s.phase, start: sp!.start, end: sp!.end, source: "rel" as const, index: i }));
    spans.push(...list);
    // Tramos seguidos (o solapados) son el mismo contrato; con hueco, contrato nuevo.
    const order = list.map((s, i) => ({ s, i })).sort((a, b) => a.s.start.localeCompare(b.s.start));
    const contractOfIdx: number[] = [];
    let c = -1, lastEnd = "";
    for (const { s, i } of order) {
      if (c < 0 || addDays(lastEnd, 1) < s.start) c++;
      contractOfIdx[i] = c;
      if (s.end > lastEnd) lastEnd = s.end;
    }
    contractCount = Math.max(c + 1, 0);
    slices = datedSlices(list, row, ctx, (i) => contractOfIdx[i]);
  } else if (row.mode === "daily") {
    const n = ev("Jornadas", row.jornadas);
    const phase = row.dailyPhase || "prod";
    for (const { year, share } of yearShares(row, header, values)) {
      slices.push({ phase, key: String(year), year, paramDate: `${year}-07-01`, days: n * share, units: n * share, raise: raiseForYear(header, year, values), contract: 0 });
    }
    if (row.dailyGrouped) contractCount = n > 0 ? 1 : 0;
    else { contractCount = Math.round(n); oneDayContracts = true; }
  } else {
    // Sin fechas, o relativo sin fecha de inicio de fase: semanas sobre el año.
    const units: Record<Phase, number> = { prep: 0, prod: 0, post: 0 };
    const days: Record<Phase, number> = { prep: 0, prod: 0, post: 0 };
    if (row.mode === "relative") {
      for (const s of row.rel || []) {
        const weeks = s.weeks.trim() ? ev("Semanas", s.weeks) : ev(`Semanas de ${PHASE_LABEL[s.phase]}`, header.phases[s.phase]?.weeks);
        days[s.phase] += weeks * 7;
        units[s.phase] += row.rateType === "dia" ? weeks * (header.daysPerWeek || 5) : row.rateType === "semana" ? weeks : row.rateType === "mes" ? (weeks * 7) / 30 : 0;
      }
      if (row.rateType === "ta") {
        const tot = PHASES.reduce((a, p) => a + days[p], 0) || 1;
        for (const p of PHASES) units[p] = days[p] / tot;
      }
    } else {
      for (const p of PHASES) units[p] = ev(`Unidades ${PHASE_SHORT[p]}`, row.units[p]);
      if (row.rateType === "ta") {
        const totalDays = ev("Meses de alta", row.taMonths) * 30;
        const totU = PHASES.reduce((a, p) => a + units[p], 0);
        for (const p of PHASES) days[p] = totU ? (totalDays * units[p]) / totU : 0;
        if (!totU && totalDays) days.prod = totalDays;
      } else for (const p of PHASES) days[p] = units[p] * unitDays[row.rateType];
    }
    for (const { year, share } of yearShares(row, header, values)) {
      for (const p of PHASES) {
        if (!units[p] && !days[p]) continue;
        slices.push({ phase: p, key: String(year), year, paramDate: `${year}-07-01`, days: days[p] * share, units: units[p] * share, raise: raiseForYear(header, year, values), contract: 0 });
      }
    }
    contractCount = slices.some((s) => s.days > 0) ? 1 : 0;
  }

  // Salario por trozo.
  const salaryOf = (s: Slice) => s.units * rate * s.raise;
  const salaryByPhase: Record<Phase, number> = { prep: 0, prod: 0, post: 0 };
  const unitsByPhase: Record<Phase, number> = { prep: 0, prod: 0, post: 0 };
  for (const s of slices) { salaryByPhase[s.phase] += salaryOf(s); unitsByPhase[s.phase] += s.units; }
  const salary = PHASES.reduce((a, p) => a + salaryByPhase[p], 0);
  const totalDays = slices.reduce((a, s) => a + s.days, 0);

  // Parámetros principales (los del trozo con más días) para complementos.
  const byVersion = new Map<string, { p: PersonnelParams; days: number }>();
  for (const s of slices) {
    const p = paramsAt(ctx.params, s.paramDate);
    const cur = byVersion.get(p.id);
    if (cur) cur.days += s.days; else byVersion.set(p.id, { p, days: s.days });
  }
  const main = [...byVersion.values()].sort((a, b) => b.days - a.days)[0]?.p || paramsAt(ctx.params, `${header.year}-07-01`);

  const otHours = ev("Horas extra", row.overtimeHours);
  const otRate = ev("€/hora extra", row.overtimeRate);
  const overtime = otHours * otRate;

  // Complementos del proyecto.
  const extras: ExtraAmount[] = [];
  let excessExtras = 0, extrasCotizan = 0;
  const extraExplain: string[] = [];
  for (const c of ctx.concepts || DEFAULT_CONCEPTS) {
    const own = row.extraPrices?.[c.id];
    let price: number | null = null;
    for (const ph of c.byPhase ? PHASES : [null]) {
      const qty = ev(c.byPhase ? `${c.label} ${PHASE_SHORT[ph!]}` : c.label, row.extras?.[extraKey(c.id, ph)]);
      if (!qty) continue;
      if (price === null) price = ev(`Precio de ${c.label}`, own && own.trim() ? own : c.price);
      const amount = qty * price;
      extras.push({ conceptId: c.id, phase: ph, qty, price, amount: r2(amount) });
      if (c.cotiza === "si") extrasCotizan += amount;
      else if (c.cotiza === "exceso") {
        const ex = qty * Math.max(0, price - num(c.exempt, values).value);
        excessExtras += ex; extrasCotizan += ex;
      }
      extraExplain.push(`${c.label}${ph ? ` ${PHASE_SHORT[ph]}` : ""}: ${n2(qty)} ${c.unit} × ${eur(price)} = ${eur(amount)}${c.cotiza === "no" ? " (no cotiza)" : ""}`);
    }
  }
  const extrasTotal = extras.reduce((a, e) => a + e.amount, 0);
  const cotizable = salary + extrasCotizan;

  // Base de cotización por contrato y mes/año, con los parámetros de cada momento.
  const contracts = new Map<number, Slice[]>();
  for (const s of slices) { const l = contracts.get(s.contract) || []; l.push(s); contracts.set(s.contract, l); }
  let base = 0, uncappedTotal = 0, ssBase = 0;
  const yearMap = new Map<number, YearBreak>();
  const yb = (year: number, p: PersonnelParams) => {
    let y = yearMap.get(year);
    if (!y) { y = { year, days: 0, salary: 0, ss: 0, paramsLabel: p.label, provisional: p.provisional }; yearMap.set(year, y); }
    return y;
  };
  let minimumApplied = false;
  for (const [, list] of contracts) {
    const cDays = list.reduce((a, s) => a + s.days, 0);
    if (!cDays) continue;
    const cSalary = list.reduce((a, s) => a + salaryOf(s), 0);
    // Los complementos que cotizan se reparten por días.
    const cAF = cSalary + extrasCotizan * (cDays / (totalDays || 1));
    const afOf = (s: Slice) => salaryOf(s) + extrasCotizan * (s.days / (totalDays || 1));
    // Daily por jornadas: cada jornada es un contrato de 1 día.
    const effDays = oneDayContracts ? 1 : cDays;
    const buckets = new Map<string, { p: PersonnelParams; days: number; af: number; year: number }>();
    for (const s of list) {
      const p = paramsAt(ctx.params, s.paramDate);
      const id = `${s.key}|${p.id}`;
      const b = buckets.get(id) || { p, days: 0, af: 0, year: s.year };
      b.days += s.days; b.af += afOf(s);
      buckets.set(id, b);
    }
    let cBase = 0;
    const bBases: { b: { p: PersonnelParams; days: number; af: number; year: number }; base: number }[] = [];
    if (row.regime === "artista") {
      const daily = cAF / cDays;
      let unc = 0, cap = 0;
      const parts = [...buckets.values()].map((b) => {
        const u = b.days * Math.max(minDaily(b.p, grupo), Math.min(daily, artistMaxDaily(b.p, daily)));
        unc += u; cap += (b.p.baseMaxMonthly * b.days) / 30;
        if (minDaily(b.p, grupo) > Math.min(daily, artistMaxDaily(b.p, daily))) minimumApplied = true;
        return { b, u };
      });
      // MAX(1; días/30): un contrato corto puede llegar a la base máxima de un mes.
      if (effDays < 30) {
        const first = parts[0]?.b.p;
        if (first) cap = Math.max(cap, first.baseMaxMonthly * (oneDayContracts ? cDays : 1));
      }
      cBase = Math.min(unc, cap);
      const f = unc ? cBase / unc : 0;
      for (const { b, u } of parts) bBases.push({ b, base: u * f });
    } else {
      for (const b of buckets.values()) {
        const min = minDaily(b.p, grupo) * b.days;
        const bb = Math.min(Math.max(b.af, min), baseMaxDaily(b.p) * b.days);
        if (min > b.af) minimumApplied = true;
        cBase += bb;
        bBases.push({ b, base: bb });
      }
    }
    base += cBase;
    uncappedTotal += cAF;
    for (const { b, base: bb } of bBases) {
      const ss = bb * ssRate(b.p);
      ssBase += ss;
      const y = yb(b.year, b.p);
      y.days += b.days; y.ss += ss;
    }
    for (const s of list) yb(s.year, paramsAt(ctx.params, s.paramDate)).salary += salaryOf(s);
  }

  // Contratos de menos de 30 días.
  let shortContracts = 0;
  let shortAmount = 0;
  if (oneDayContracts) {
    shortContracts = contractCount;
    for (const s of slices) {
      const p = paramsAt(ctx.params, s.paramDate);
      shortAmount += Math.round(s.days) * p.shortContract;
      yb(s.year, p).ss += Math.round(s.days) * p.shortContract;
    }
  } else {
    for (const [, list] of contracts) {
      const d = list.reduce((a, s) => a + s.days, 0);
      if (d > 0 && d < 30) {
        const first = [...list].sort((a, b) => a.paramDate.localeCompare(b.paramDate))[0];
        const p = paramsAt(ctx.params, first.paramDate);
        shortContracts++; shortAmount += p.shortContract;
        yb(first.year, p).ss += p.shortContract;
      }
    }
  }

  const ssOvertime = overtime * ssOvertimeRate(main);
  if (ssOvertime) yb(slices.find((s) => s.phase === "prod")?.year ?? header.year, main).ss += ssOvertime;
  const ss = ssBase + ssOvertime + shortAmount;
  const ssNoOt = ss - ssOvertime;
  const ssByPhase: Record<Phase, number> = { prep: 0, prod: 0, post: 0 };
  if (salary === 0) ssByPhase.prod = ss;
  else {
    for (const p of PHASES) ssByPhase[p] = (ssNoOt * salaryByPhase[p]) / salary;
    ssByPhase.prod += ssOvertime;
  }
  const total = salary + overtime + ss + extrasTotal;

  // Avisos: solo si cambian el importe.
  const warnings: RowWarning[] = [];
  if (shortContracts) warnings.push({ kind: "short", amount: shortAmount, text: shortContracts === 1 ? `Contrato de menos de 30 días: +${eur(shortAmount)}` : `${shortContracts} contratos de menos de 30 días: +${eur(shortAmount)}` });
  if (uncappedTotal - base > 0.5 && !minimumApplied) warnings.push({ kind: "capped", amount: (uncappedTotal - base) * ssRate(main), text: `Base topada: cotiza ${eur(base)} de ${eur(uncappedTotal)}` });
  if (minimumApplied && base - uncappedTotal > 0.5) warnings.push({ kind: "minimum", amount: (base - uncappedTotal) * ssRate(main), text: `Base mínima del grupo ${grupo}: cotiza ${eur(base)} aunque cobra ${eur(uncappedTotal)}` });
  if (excessExtras > 0.005) warnings.push({ kind: "dieta", amount: excessExtras, text: `Complementos por encima de lo exento: cotizan ${eur(excessExtras)}` });

  // Explicaciones.
  const rl = RATE_LABEL[row.rateType];
  explain.salary = PHASES.filter((p) => salaryByPhase[p]).map((p) => row.rateType === "ta"
    ? `${PHASE_SHORT[p]}: ${n2(unitsByPhase[p] * 100)} % de ${eur(rate)} = ${eur(salaryByPhase[p])}`
    : `${PHASE_SHORT[p]}: ${n2(unitsByPhase[p])} × ${rl.toLowerCase()} ${eur(rate)} = ${eur(salaryByPhase[p])}`);
  if (slices.some((s) => s.raise !== 1)) explain.salary.push("Incluye la subida de convenio desde su fecha");
  explain.days = [
    row.mode === "daily" ? `${n2(totalDays)} jornadas` : row.rateType === "ta" && row.mode === "units" ? `${n2(num(row.taMonths, values).value)} meses × 30 días` : row.mode === "dates" || spans.length ? `Días naturales entre alta y baja` : `Unidades × ${unitDays[row.rateType]} días por ${rl.toLowerCase()}`,
    contractCount > 1 ? `${contractCount} contratos` : "",
  ].filter(Boolean);
  explain.base = [
    `Remuneración cotizable ${eur(cotizable)}${extrasCotizan ? ` (salario + ${eur(extrasCotizan)} de complementos que cotizan)` : ""}`,
    row.regime === "artista"
      ? `Artista: por día, entre la mínima del grupo ${grupo} (${eur(minDaily(main, grupo))}) y la máxima según retribución; tope ${eur(main.baseMaxMonthly)} al mes`
      : `General: entre la mínima del grupo ${grupo} (${eur(minDaily(main, grupo))}/día) y la máxima (${eur(baseMaxDaily(main))}/día)`,
    `Base ${eur(base)}`,
  ];
  explain.ss = [
    ...[...yearMap.values()].map((y) => `${y.year} (parámetros ${y.paramsLabel}${y.provisional ? ", provisionales" : ""}): ${eur(y.ss)}`),
    `Base × ${n2(ssRate(main) * 100)} %${shortAmount ? ` + ${eur(shortAmount)} por contrato corto` : ""}${ssOvertime ? ` + horas extra × ${n2(ssOvertimeRate(main) * 100)} %` : ""}`,
  ];
  explain.overtime = overtime ? [`${n2(otHours)} h × ${eur(otRate)}`] : [];
  explain.extras = extraExplain;
  explain.total = ["Salario + horas extra + Seguridad Social + complementos"];

  return {
    id: row.id,
    salaryByPhase: { prep: r2(salaryByPhase.prep), prod: r2(salaryByPhase.prod), post: r2(salaryByPhase.post) },
    salary: r2(salary),
    units: unitsByPhase,
    overtime: r2(overtime),
    extras,
    extrasTotal: r2(extrasTotal),
    grupo,
    days: totalDays,
    contracts: contractCount,
    shortContracts,
    cotizable: r2(cotizable),
    base: r2(base),
    ss: r2(ss),
    ssOvertime: r2(ssOvertime),
    ssByPhase: { prep: r2(ssByPhase.prep), prod: r2(ssByPhase.prod), post: r2(ssByPhase.post) },
    total: r2(total),
    years: [...yearMap.values()].filter((y) => y.days > 0 || y.ss > 0).sort((a, b) => a.year - b.year).map((y) => ({ ...y, salary: r2(y.salary), ss: r2(y.ss) })),
    warnings,
    explain,
    errors,
    spans,
  };
}

export interface Totals {
  salary: number; overtime: number; ss: number; ssGeneral: number; ssArtista: number;
  extras: number; total: number;
  /** Complementos por concepto. */
  byExtra: Record<string, number>;
}
export function totalsOf(rows: PersonnelRow[], results: Record<string, RowResult>): Totals {
  const t: Totals = { salary: 0, overtime: 0, ss: 0, ssGeneral: 0, ssArtista: 0, extras: 0, total: 0, byExtra: {} };
  for (const row of rows) {
    const r = results[row.id];
    if (!r) continue;
    t.salary += r.salary; t.overtime += r.overtime; t.ss += r.ss;
    if (row.regime === "artista") t.ssArtista += r.ss; else t.ssGeneral += r.ss;
    t.extras += r.extrasTotal; t.total += r.total;
    for (const e of r.extras) t.byExtra[e.conceptId] = (t.byExtra[e.conceptId] || 0) + e.amount;
  }
  for (const k of ["salary", "overtime", "ss", "ssGeneral", "ssArtista", "extras", "total"] as const) t[k] = r2(t[k]);
  for (const k of Object.keys(t.byExtra)) t.byExtra[k] = r2(t.byExtra[k]);
  return t;
}

export function computeAll(rows: PersonnelRow[], ctx: ComputeContext): Record<string, RowResult> {
  const out: Record<string, RowResult> = {};
  for (const r of rows) out[r.id] = computeRow(r, ctx);
  return out;
}

// ─── Códigos ─────────────────────────────────────────────────────────────────

export const accountOf = (lineCode: string) => lineCode.split(".").slice(0, 2).join(".");
export const chapterOf = (code: string) => code.split(".")[0];

// ─── Importar desde el Excel (hoja «Personal») ───────────────────────────────

type Cell = string | number;
const cellStr = (c: Cell | undefined) => (c === undefined || c === null ? "" : typeof c === "number" ? String(c) : c.trim());
const cellNum = (c: Cell | undefined) => {
  if (typeof c === "number") return c;
  const s = cellStr(c).replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};
const numText = (c: Cell | undefined) => {
  const s = cellStr(c);
  if (!s) return "";
  if (typeof c === "number") return String(Math.round(c * 10000) / 10000);
  return s;
};

export interface ImportResult { rows: PersonnelRow[]; params?: Partial<PersonnelParams>; concepts?: ExtraConcept[]; skipped: number }

/**
 * Lee las hojas «Personal» y (si está) «Parámetros» del Excel. Se importan
 * las filas con tarifa, nombre o unidades; las cabeceras («02.01
 * Protagonistas») pasan a ser el grupo de las filas siguientes.
 */
export function importPersonnelSheets(sheets: { name: string; rows: Cell[][] }[], newId: () => string, includeEmpty = false): ImportResult {
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const personal = sheets.find((s) => norm(s.name).includes("personal")) || sheets[0];
  const out: PersonnelRow[] = [];
  let skipped = 0;
  let group = "";
  const rows = personal?.rows || [];
  const header = rows.findIndex((r) => r && norm(cellStr(r[0])) === "cuenta");
  for (let i = header >= 0 ? header + 1 : 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const a = cellStr(r[0]), b = cellStr(r[1]);
    if (!a && b) { if (!/^cap[ií]tulo/i.test(b)) group = b; else if (!group) group = b; continue; }
    if (!a) continue;
    const typeRaw = norm(cellStr(r[5]));
    const rateType: RateType = typeRaw.startsWith("t") ? "ta" : typeRaw.startsWith("s") ? "semana" : typeRaw.startsWith("m") ? "mes" : typeRaw.startsWith("d") ? "dia" : "semana";
    const has = cellStr(r[2]) || cellNum(r[6]) || cellNum(r[7]) || cellNum(r[8]) || cellNum(r[9]);
    if (!has && !includeEmpty) { skipped++; continue; }
    out.push(emptyRow(newId(), out.length, {
      group, account: a, description: b === "0" ? "" : b, name: cellStr(r[2]) === "0" ? "" : cellStr(r[2]),
      // Casi todo el equipo de un rodaje cotiza como artista: general solo si lo pone.
      regime: norm(cellStr(r[3])).startsWith("gen") ? "general" : "artista",
      grupo: Math.round(cellNum(r[4])) || GRUPO_FALLBACK, grupoAuto: !Math.round(cellNum(r[4])),
      rateType, rate: numText(r[6]), mode: "units",
      units: { prep: numText(r[7]), prod: numText(r[8]), post: numText(r[9]) },
      taMonths: numText(r[10]), overtimeHours: numText(r[11]), overtimeRate: numText(r[12]),
      extras: Object.fromEntries(([["dieta", 13], ["media", 14], ["comida:prep", 15], ["comida:post", 16], ["km", 17], ["coche", 18]] as const)
        .map(([k, i]) => [k, numText(r[i])]).filter(([, v]) => v)),
      extraPrices: numText(r[19]) ? { coche: numText(r[19]) } : {},
    }));
  }
  // Parámetros: por texto de la etiqueta, para no depender de la fila exacta.
  const ps = sheets.find((s) => norm(s.name).startsWith("parametro"));
  let params: Partial<PersonnelParams> | undefined;
  let concepts: ExtraConcept[] | undefined;
  if (ps) {
    params = {};
    const legacy: Record<string, unknown> = {};
    const find = (re: RegExp) => { const row = ps.rows.find((r) => r && re.test(norm(cellStr(r[0])))); return row ? row[1] : undefined; };
    const set = <K extends keyof PersonnelParams>(k: K, re: RegExp) => { const v = find(re); if (typeof v === "number") (params as any)[k] = v; };
    set("ssCc", /^contingencias comunes/); set("ssMei", /^mei/); set("ssDesempleo", /^desempleo/); set("ssFogasa", /^fogasa/);
    set("ssFp", /^formacion/); set("ssAtep", /^at\/ep/); set("ssHeAdicional", /^horas extra \(/); set("shortContract", /menos de 30/);
    set("baseMaxMonthly", /^base maxima mensual/);
    // Precios de complementos: pasan a los del proyecto.
    const lg = (k: string, re: RegExp) => { const v = find(re); if (typeof v === "number") legacy[k] = v; };
    lg("dietaCompleta", /^dieta completa/); lg("mediaDieta", /^media dieta/); lg("comida", /^comida/); lg("km", /^kilometraje/);
    lg("cocheSemana", /^coche/); lg("exentoDieta", /^exento: dieta con/); lg("exentoMediaDieta", /^exento: dieta sin/); lg("exentoKm", /^exento: kilom/);
    const yn = (re: RegExp) => { const v = find(re); return typeof v === "string" ? norm(v).startsWith("s") : undefined; };
    const cc = yn(/cotizan las comidas/); if (cc !== undefined) legacy.comidasCotizan = cc;
    const co = yn(/cotiza el coche/); if (co !== undefined) legacy.cocheCotiza = co;
    if (Object.keys(legacy).length) concepts = conceptsFromLegacyParams(legacy);
    const gi = ps.rows.findIndex((r) => r && norm(cellStr(r[0])) === "grupo");
    if (gi >= 0) {
      const mins: number[] = [];
      for (let k = gi + 1; k < gi + 12; k++) { const r = ps.rows[k]; if (r && typeof r[1] === "number") mins.push(r[1]); }
      if (mins.length === 11) params.baseMinDaily = mins;
    }
    const ai = ps.rows.findIndex((r) => r && /retribucion diaria desde/.test(norm(cellStr(r[0]))));
    if (ai >= 0) {
      const bands: ArtistBand[] = [];
      for (let k = ai + 1; k < ps.rows.length; k++) { const r = ps.rows[k]; if (!r || typeof r[0] !== "number" || typeof r[1] !== "number") break; bands.push({ from: r[0], max: r[1] }); }
      if (bands.length) params.artistMax = bands;
    }
    const title = ps.rows.find((r) => r && /cotizacion a cargo/.test(norm(cellStr(r[0]))));
    const y = title && cellStr(title[0]).match(/(20\d\d)/);
    if (y) { params.label = y[1]; params.validFrom = `${y[1]}-01-01`; }
    const src = title && cellStr(title[0]).match(/\(([^)]+)\)/);
    if (src) params.source = src[1];
  }
  return { rows: out, params, concepts, skipped };
}

// ─── Comparar con lo aprobado ────────────────────────────────────────────────

export interface ApprovedSnapshot {
  scenarioId: string;
  at: string;
  by: string;
  byName: string;
  header: PersonnelHeader;
  rows: PersonnelRow[];
  params: PersonnelParams[];
  values: Record<string, number>;
  results: Record<string, SlimResult>;
  totals: Totals;
  concepts?: ExtraConcept[];
}

/** Lo que se guarda por persona en una foto aprobada. */
export interface SlimResult { salary: number; overtime: number; ss: number; total: number; extras?: Record<string, number>;
  /** Fotos anteriores a los complementos del proyecto. */
  dietas?: number; comidasPrep?: number; comidasPost?: number; kmCoche?: number }

export interface CompareRow { id: string; label: string; a: number; b: number; diff: number; concepts: { key: string; label: string; a: number; b: number }[] }

export const CONCEPT_LABEL: Record<string, string> = { salary: "Salario", overtime: "Horas extra", ss: "Seguridad Social" };

/** Importes por concepto de un resultado (completo o reducido): salary, overtime, ss y x:<complemento>. */
function conceptAmounts(r: SlimResult | RowResult | undefined): Record<string, number> {
  if (!r) return {};
  const out: Record<string, number> = { salary: r.salary || 0, overtime: r.overtime || 0, ss: r.ss || 0 };
  if ("extrasTotal" in r) for (const e of r.extras) out[`x:${e.conceptId}`] = (out[`x:${e.conceptId}`] || 0) + e.amount;
  else if (r.extras) for (const [k, v] of Object.entries(r.extras)) out[`x:${k}`] = v;
  else {
    const legacy: [string, number | undefined][] = [["x:dieta", r.dietas], ["x:comida", (r.comidasPrep || 0) + (r.comidasPost || 0)], ["x:km", r.kmCoche]];
    for (const [k, v] of legacy) if (v) out[k] = v;
  }
  return out;
}

/** Diferencias por persona y concepto entre lo aprobado (a) y lo actual (b). */
export function compareWithApproved(approved: ApprovedSnapshot, rows: PersonnelRow[], results: Record<string, RowResult>, conceptList?: ExtraConcept[]): CompareRow[] {
  const ids = new Set([...approved.rows.map((r) => r.id), ...rows.map((r) => r.id)]);
  const out: CompareRow[] = [];
  for (const id of ids) {
    const ra = approved.results[id];
    const rb = results[id];
    const row = rows.find((r) => r.id === id) || approved.rows.find((r) => r.id === id);
    const label = row ? [row.description, row.name].filter(Boolean).join(" · ") || "Sin nombre" : id;
    const ca = conceptAmounts(ra), cb = conceptAmounts(rb);
    const labels = new Map([...(approved.concepts || []), ...(conceptList || [])].map((c) => [`x:${c.id}`, c.label]));
    const concepts = [...new Set([...Object.keys(ca), ...Object.keys(cb)])]
      .map((k) => ({ key: k, label: CONCEPT_LABEL[k] || labels.get(k) || k.replace(/^x:/, ""), a: ca[k] || 0, b: cb[k] || 0 }))
      .filter((c) => Math.abs(c.a - c.b) >= 0.005);
    const a = ra?.total || 0, b = rb?.total || 0;
    if (Math.abs(a - b) >= 0.005 || concepts.length) out.push({ id, label, a, b, diff: r2(b - a), concepts });
  }
  return out.sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
}

/** Resultados reducidos para guardar en una foto aprobada. */
export function slimResults(results: Record<string, RowResult>): ApprovedSnapshot["results"] {
  const out: ApprovedSnapshot["results"] = {};
  for (const [id, r] of Object.entries(results)) {
    const extras: Record<string, number> = {};
    for (const e of r.extras) extras[e.conceptId] = r2((extras[e.conceptId] || 0) + e.amount);
    out[id] = { salary: r.salary, overtime: r.overtime, ss: r.ss, total: r.total, extras };
  }
  return out;
}

/** Diferencias entre dos versiones de parámetros (para «ver diferencia»). */
export function paramsDiff(a: PersonnelParams, b: PersonnelParams): { label: string; a: string; b: string }[] {
  const pct = (n: number) => `${n2(n * 100)} %`;
  const fields: [string, (p: PersonnelParams) => string][] = [
    ["Contingencias comunes", (p) => pct(p.ssCc)], ["MEI", (p) => pct(p.ssMei)], ["Desempleo", (p) => pct(p.ssDesempleo)],
    ["FOGASA", (p) => pct(p.ssFogasa)], ["Formación profesional", (p) => pct(p.ssFp)], ["AT/EP", (p) => pct(p.ssAtep)],
    ["Total sobre base", (p) => pct(ssRate(p))], ["Horas extra adicional", (p) => pct(p.ssHeAdicional)],
    ["Contrato < 30 días", (p) => eur(p.shortContract)], ["Base máxima mensual", (p) => eur(p.baseMaxMonthly)],
    ...Array.from({ length: 11 }, (_, i) => [`Base mínima grupo ${i + 1}`, (p: PersonnelParams) => eur(p.baseMinDaily[i] || 0)] as [string, (p: PersonnelParams) => string]),
    ["Franjas de artistas", (p) => p.artistMax.map((b) => `${n2(b.from)}→${n2(b.max)}`).join(" · ")],
  ];
  return fields.map(([label, f]) => ({ label, a: f(a), b: f(b) })).filter((x) => x.a !== x.b);
}
