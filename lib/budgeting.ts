// ─────────────────────────────────────────────────────────────────────────────
// Budgeting: entorno independiente de proyecto para presupuestar una
// película/serie de cero (inspirado en Movie Magic Budgeting / Saturation).
// No cuelga de ningún proyecto: vive en `budgetingDrafts/{draftId}`, con un
// índice por usuario en `userBudgetingDrafts/{uid}/drafts/{draftId}` para
// listar rápido en el sidebar. Un borrador terminado se "envía" a un
// proyecto, que rellena su Accounting > Budget (ver accounting/budget/page.tsx
// para el modelo Account → SubAccount que se replica ahí).
//
// Jerarquía (de fuera a dentro): Categoría (apartado, opcional) → Capítulo →
// Cuenta (BudgetingSubchapter en el código) → Detalle. Al enviar a un
// proyecto, Capítulo pasa a ser la Account de Accounting y Cuenta su
// SubAccount, con el importe presupuestado sumado de sus líneas de detalle;
// el Detalle no se envía como entidad propia, solo cuenta para esa suma.
// ─────────────────────────────────────────────────────────────────────────────

import { Timestamp } from "firebase/firestore";
import type { FwbFile } from "./budgetingExport";
import type { SlateFormat, SlateInfo, SlateStage } from "./slate";

export const BUDGETING_ACCENT = "#E2762D";
export const BUDGETING_TEXT = "#1D201F";
/** Fondo tenue del acento, para chips/tints; nada de rellenos sólidos por defecto. */
export const BUDGETING_TINT = `${BUDGETING_ACCENT}1a`;

// ─── Categorías (apartado) ──────────────────────────────────────────────────
// Clásicas de presupuesto de estudio (Above/Below the line) por defecto, pero
// configurables por borrador: se pueden renombrar, añadir, quitar, o
// desactivar del todo (draft.categoriesEnabled = false → lista plana).

export interface BudgetingCategoryDef {
  id: string;
  code?: string;
  label: string;
}

export const DEFAULT_CATEGORIES: BudgetingCategoryDef[] = [
  { id: "atl", code: "ATL", label: "Above The Line" },
  { id: "btl_production", code: "BTL-P", label: "Below The Line · Producción" },
  { id: "btl_post", code: "BTL-Q", label: "Below The Line · Postproducción" },
  { id: "other", code: "OVH", label: "Otros / Overhead" },
];

/**
 * Carpeta simple (sin anidar) para organizar Globales o Seguridad Social en
 * su página de ajustes. `code` solo lo usan las carpetas de Fringes: cuando
 * varios fringes comparten carpeta, se funden en una sola línea de
 * presupuesto (ver groupFringeSumsByFolder) y es esa carpeta, no cada fringe
 * suelto, la que lleva el código de esa línea.
 */
export interface BudgetingFolder {
  id: string;
  label: string;
  code?: string;
}

/**
 * Global: valor reutilizable en todo el borrador, identificado por `code`.
 * `value` es un número o una fórmula que puede referenciar el código de
 * otros globales (p.ej. "120 * DIAS_RODAJE + DIETA"), resuelta con
 * `resolveGlobals()`. `scenarioOverrides` permite que, bajo un escenario
 * concreto, este Global tome un valor/fórmula distinto: si no hay override
 * para el escenario activo, se usa `value` normal.
 */
export interface BudgetingGlobal {
  id: string;
  code: string;
  label: string;
  value: string;
  folderId?: string | null;
  scenarioOverrides?: Record<string, string>;
}

/** Escenario ("qué pasaría si..."): un juego alternativo de valores para ciertos Globales, sin duplicar el borrador. */
export interface BudgetingScenario {
  id: string;
  label: string;
}

export type FringeType = "percent" | "fixed_period";
export type FringePeriod = "day" | "week" | "month" | "year";
export type FringeScope = "total" | "chapter" | "subchapter";

export const FRINGE_PERIOD_LABELS: Record<FringePeriod, string> = {
  day: "Día",
  week: "Semana",
  month: "Mes",
  year: "Año",
};

/** Duración en días de cada periodo de fringe, para convertir entre la Unidad de una línea y el periodo configurado en un fringe (ver `computeFringeAmountForLine`). Mes y año en su duración media, no la de un mes/año concreto. */
const FRINGE_PERIOD_DAYS: Record<FringePeriod, number> = { day: 1, week: 7, month: 30.4375, year: 365.25 };

/**
 * Reconoce si el nombre de una Unidad de línea (p.ej. "Día", "semanas",
 * "Month") corresponde a uno de los periodos de fringe (día/semana/mes/año),
 * para poder convertir entre la Unidad de la línea y el periodo del fringe.
 * Devuelve null si no es un periodo de tiempo reconocible (p.ej. "Persona",
 * "Fijo", "%"): en ese caso no hay conversión posible.
 */
function matchFringePeriod(unit: string | undefined | null): FringePeriod | null {
  const u = (unit || "").trim().toLowerCase();
  if (["día", "dia", "días", "dias", "day", "days"].includes(u)) return "day";
  if (["semana", "semanas", "week", "weeks"].includes(u)) return "week";
  if (["mes", "meses", "month", "months"].includes(u)) return "month";
  if (["año", "ano", "años", "anos", "year", "years"].includes(u)) return "year";
  return null;
}

export const FRINGE_SCOPE_LABELS: Record<FringeScope, string> = {
  subchapter: "Cuenta",
  chapter: "Capítulo",
  total: "Total del presupuesto",
};

/**
 * Concepto de Seguridad Social / fringe. Dos modos:
 *  - "percent": porcentaje sobre el total de la línea a la que se aplica.
 *  - "fixed_period": importe fijo por periodo (día/semana/mes/año), con tope
 *    opcional — modela una cotización topada, p.ej. la Seguridad Social
 *    española: por debajo del tope se cotiza como porcentaje (otro fringe de
 *    tipo "percent"), pero a partir del tope la cotización se congela en un
 *    importe fijo por periodo, por mucho que se cobre por encima. Por eso el
 *    tope no limita el propio importe fijo (sería absurdo, siempre sería
 *    igual al importe): compara la Tarifa de la línea (lo que cobra esa
 *    persona por periodo) contra el tope — si la iguala o supera, se aplica
 *    el importe fijo por cada periodo que dure la línea; si no lo alcanza,
 *    este fringe no genera nada (lo cubre el fringe porcentual). La Tarifa y
 *    el tope se comparan en los mismos términos de tiempo que el periodo del
 *    fringe, convirtiendo la Unidad de la línea si es un periodo de tiempo
 *    reconocible (Día/Semana/Mes/Año) distinto — ver `computeFringeAmountForLine`.
 *    El tope se aplica por línea: no hay todavía un modelo de "misma
 *    persona" entre líneas distintas para acumularlo entre ellas (eso
 *    requeriría un sistema de contactos, fuera de alcance por ahora).
 * `scope` decide dónde computa el importe generado: en el propio subcapítulo
 * de la línea, en el capítulo (como partida aparte), o en el total del
 * presupuesto, igual que un "excl." que se puede rastrear hasta su destino.
 */
export interface BudgetingFringe {
  id: string;
  code: string;
  label: string;
  folderId?: string | null;
  type: FringeType;
  percent?: number;
  amount?: number;
  period?: FringePeriod;
  capAmount?: number | null;
  scope: FringeScope;
  /** Creado por la Mesa de personal (SS efectiva de cada línea). */
  fromPersonnel?: boolean;
}

export interface BudgetingPhase {
  id: string;
  label: string;
}

/** Tamaño de letra del PDF exportado: escala cabeceras, tabla y totales juntos. */
export type PdfFontSize = "small" | "normal" | "large";
export const PDF_FONT_SIZE_LABELS: Record<PdfFontSize, string> = { small: "Pequeño", normal: "Normal", large: "Grande" };
export const PDF_FONT_SIZES: Record<PdfFontSize, { title: number; heading: number; label: number; body: number; total: number }> = {
  small: { title: 15, heading: 10.5, label: 7, body: 7.5, total: 10 },
  normal: { title: 18, heading: 12, label: 7.5, body: 8.5, total: 12 },
  large: { title: 21, heading: 13.5, label: 8, body: 10, total: 14 },
};

/** Idioma de los textos fijos del PDF exportado (etiquetas, encabezados de columna, "Total"...); lo que se haya escrito en el presupuesto (nombres, descripciones, notas...) sale siempre tal cual, sin traducir. */
export type PdfLanguage = "es" | "en";
export const PDF_LANGUAGE_LABELS: Record<PdfLanguage, string> = { es: "Español", en: "English" };

export interface BudgetingExportConfig {
  /** Los reportes del PDF, cada uno se puede incluir o no por separado (ver componente Reportes). */
  includeCoverSheet: boolean;
  includeTopSheet: boolean;
  includeDetail: boolean;
  /** Reporte aparte, siempre el último del PDF si está activo: mismo formato Capítulo→Cuenta que el Top Sheet, pero con lo que genera cada uno en Cargas Sociales (sea cual sea el alcance de cada fringe), no con el presupuesto normal. */
  includeFringesReport: boolean;
  pageBreakPerChapter: boolean;
  pdfFontSize: PdfFontSize;
  /** Si es true, las Cuentas cuyo total sale en 0€ no se dibujan en el PDF (solo afecta a Cuentas, no a Capítulos ni a líneas sueltas). */
  hideZeroTotalSubchapters: boolean;
  /** Si es true, las Cuentas que no tengan ninguna línea añadida (de texto, normal o subtotal) no se dibujan en el Detalle del PDF, tengan o no total (a diferencia de `hideZeroTotalSubchapters`, que mira el importe, esto mira si hay algo añadido). El Capítulo en sí nunca se oculta por esto: sigue apareciendo con su nombre y su total (0€ si ninguna de sus Cuentas tiene líneas), solo se ocultan las Cuentas vacías de dentro. */
  hideEmptySubchapters: boolean;
  /** Idioma de los textos fijos del PDF (ver PdfLanguage): lo escrito en el presupuesto no se traduce. */
  pdfLanguage: PdfLanguage;
  /** Columnas de línea que se pueden mostrar/ocultar en el PDF (tabla de Detalle) y el Excel: `qty`/`mult`/`rate`/`subtotal`/`total` son las que ya salían siempre, fijas — ahora también se pueden quitar, igual que `unit` (que ya era opcional). Todas empiezan en `true`, para que el comportamiento por defecto sea exactamente el de siempre. `notes`/`tags` siguen empezando en `false`, como hasta ahora. `total` solo afecta al PDF (la columna de las filas de cierre — TOTAL de Cuenta/Capítulo/presupuesto): el Excel no tiene esa distinción, es una lista plana de líneas, así que su única columna de importe se rige por `subtotal`. */
  fields: {
    qty: boolean;
    unit: boolean;
    mult: boolean;
    rate: boolean;
    subtotal: boolean;
    total: boolean;
    notes: boolean;
    tags: boolean;
  };
}

export const DEFAULT_EXPORT_CONFIG: BudgetingExportConfig = {
  includeCoverSheet: true,
  includeTopSheet: true,
  includeDetail: true,
  includeFringesReport: false,
  pageBreakPerChapter: false,
  pdfFontSize: "normal",
  hideZeroTotalSubchapters: false,
  hideEmptySubchapters: false,
  pdfLanguage: "es",
  fields: { qty: true, unit: true, mult: true, rate: true, subtotal: true, total: true, notes: false, tags: false },
};

/**
 * Normaliza `draft.exportConfig` tal cual viene de Firestore: rellena los
 * campos que falten con su valor por defecto, y migra el `coverSheet`
 * antiguo (un único interruptor que mezclaba Portada y Top Sheet a la vez)
 * a los dos nuevos `includeCoverSheet`/`includeTopSheet` independientes, sin
 * que un borrador ya exportado antes cambie de comportamiento.
 */
export function normalizeExportConfig(raw: (Partial<BudgetingExportConfig> & { coverSheet?: boolean }) | null | undefined): BudgetingExportConfig {
  if (!raw) return DEFAULT_EXPORT_CONFIG;
  const legacyCover = raw.coverSheet;
  return {
    includeCoverSheet: raw.includeCoverSheet ?? legacyCover ?? DEFAULT_EXPORT_CONFIG.includeCoverSheet,
    includeTopSheet: raw.includeTopSheet ?? legacyCover ?? DEFAULT_EXPORT_CONFIG.includeTopSheet,
    includeDetail: raw.includeDetail ?? DEFAULT_EXPORT_CONFIG.includeDetail,
    includeFringesReport: raw.includeFringesReport ?? DEFAULT_EXPORT_CONFIG.includeFringesReport,
    pageBreakPerChapter: raw.pageBreakPerChapter ?? DEFAULT_EXPORT_CONFIG.pageBreakPerChapter,
    pdfFontSize: raw.pdfFontSize ?? DEFAULT_EXPORT_CONFIG.pdfFontSize,
    hideZeroTotalSubchapters: raw.hideZeroTotalSubchapters ?? DEFAULT_EXPORT_CONFIG.hideZeroTotalSubchapters,
    hideEmptySubchapters: raw.hideEmptySubchapters ?? DEFAULT_EXPORT_CONFIG.hideEmptySubchapters,
    pdfLanguage: raw.pdfLanguage ?? DEFAULT_EXPORT_CONFIG.pdfLanguage,
    fields: { ...DEFAULT_EXPORT_CONFIG.fields, ...(raw.fields || {}) },
  };
}

/**
 * Datos de producción para la portada del PDF exportado (estilo Top Sheet de
 * Movie Magic Budgeting): quedan guardados en el borrador y se editan desde
 * el menú de exportación, no hace falta rellenarlos cada vez que se exporta.
 */
export interface BudgetingProjectInfo {
  title?: string;
  /** "Película" | "Serie": según cuál, la portada muestra duración de la película o nº de capítulos + duración de cada uno. */
  format?: string;
  /** Solo si format === "Serie". */
  episodeCount?: string;
  episodeDuration?: string;
  /** Solo si format === "Película". */
  filmDuration?: string;
  director?: string;
  producer?: string;
  executiveProducer?: string;
  /** Empresa productora (distinta del/de la Producer: aquí va la razón social, no una persona). */
  productionCompany?: string;
  /** Guionista / escrito por. */
  writer?: string;
  /** Director de producción (Line Producer / UPM). */
  lineProducer?: string;
  preparedBy?: string;
  /** "Fecha presupuesto" en la portada: editable siempre, se usa la de hoy si se deja en blanco. */
  dateLabel?: string;
  /** Versión del presupuesto que se muestra en la portada, editable a mano (p.ej. "v1", "Borrador 3"). */
  version?: string;
  /** Fecha del guión sobre el que se ha presupuestado (texto libre, no un date picker: en producción rara vez es una fecha exacta sola, p.ej. "3ª versión, 12/03"). */
  scriptDate?: string;
  /** Fechas de rodaje (texto libre, por el mismo motivo que scriptDate). */
  startDate?: string;
  endDate?: string;
  /** Nº de días de rodaje (texto libre: a veces se anota "24 + 3 viaje", no siempre un número solo); es el único de los tres que es un recuento de días, no una fecha. */
  shootDays?: string;
  /** Fecha de inicio de preproducción y de postproducción, por separado (antes un único campo "Postproducción" en días). */
  prepStartDate?: string;
  postStartDate?: string;
  notes?: string;
}

/** Ancho de las columnas numéricas (Cant./Unidad/X/Tarifa) del nivel de Detalle, en px, elegido por el usuario. */
export type DetailStatColumnWidth = "compact" | "normal" | "wide";
export const DETAIL_STAT_COLUMN_PX: Record<DetailStatColumnWidth, number> = {
  compact: 56,
  normal: 72,
  wide: 96,
};

/** Qué columnas opcionales se ven en la tabla de Detalle y con qué ancho las columnas numéricas — configurable desde el menú de la cabecera. */
export interface BudgetingDetailColumnsConfig {
  showComment: boolean;
  showTags: boolean;
  statColumnWidth: DetailStatColumnWidth;
  /** Alto de fila: compacta, normal o amplia. */
  density?: RowDensity;
  /** Filas alternas sombreadas. */
  zebra?: boolean;
}

export type RowDensity = "compact" | "normal" | "comfortable";
export const ROW_DENSITY_LABELS: Record<RowDensity, string> = { compact: "Compacta", normal: "Normal", comfortable: "Amplia" };

export const DEFAULT_DETAIL_COLUMNS_CONFIG: BudgetingDetailColumnsConfig = {
  showComment: true,
  showTags: false,
  statColumnWidth: "normal",
};

/**
 * Si se ven las cargas sociales como líneas propias (con su código) en cada
 * nivel, una por alcance: "total" en el Top Sheet, "chapter" en la página de
 * Capítulo, "subchapter" en la de Detalle. Configurable desde el menú de
 * columnas de cada nivel (mismo kebab que activa/desactiva columnas), para
 * poder verlas independientemente de dónde estén asignadas.
 */
export interface BudgetingFringeVisibility {
  topSheet: boolean;
  chapter: boolean;
  detail: boolean;
}

export const DEFAULT_FRINGE_VISIBILITY: BudgetingFringeVisibility = {
  topSheet: true,
  chapter: true,
  detail: true,
};

export type BudgetWidthLevel = "top" | "chapter" | "detail";
export type BudgetColumnWidths = Partial<Record<BudgetWidthLevel, Record<string, number>>>;
/** Límites del ancho manual de una columna, en px. */
export const COLUMN_WIDTH_MIN = 40;
export const COLUMN_WIDTH_MAX = 900;
/** Ancho automático para un texto de `chars` caracteres en text-xs, con el relleno de la celda. */
export const autoColumnPx = (chars: number, min = 56) => Math.max(min, Math.ceil(chars * 7.4) + 20);

export interface BudgetingDraft {
  id: string;
  name: string;
  ownerUid: string;
  ownerName: string;
  /** Slate: colaboradores invitados (uids). Solo el servidor cambia esta lista. */
  members?: string[];
  memberInfo?: Record<string, { name: string; email: string; owner?: boolean; joinedAt?: string }>;
  currency: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  sentToProjectId: string | null;
  sentToProjectName: string | null;
  sentAt: Timestamp | null;
  /** Si es false, los capítulos no se agrupan por categoría: lista plana en el Budget. */
  categoriesEnabled?: boolean;
  categories?: BudgetingCategoryDef[];
  globals?: BudgetingGlobal[];
  globalFolders?: BudgetingFolder[];
  fringes?: BudgetingFringe[];
  fringeFolders?: BudgetingFolder[];
  units?: BudgetingUnit[];
  phases?: BudgetingPhase[];
  exportConfig?: BudgetingExportConfig;
  scenarios?: BudgetingScenario[];
  /** Escenario que se está previsualizando ahora mismo (null/undefined = valores reales, sin overrides). */
  activeScenarioId?: string | null;
  detailColumnsConfig?: BudgetingDetailColumnsConfig;
  /**
   * Anchos de columna elegidos a mano, en px, por nivel (Top Sheet, Capítulo,
   * Detalle). Valen para todas las tablas de ese nivel: cambiarlo en una
   * cuenta lo cambia en todas. Sin valor, la columna es automática.
   */
  columnWidths?: BudgetColumnWidths;
  fringeVisibility?: BudgetingFringeVisibility;
  projectInfo?: BudgetingProjectInfo;
  /** A quién se ha enviado una copia de este borrador (ver "Compartir"): solo informativo, no crea ningún vínculo en vivo con esas copias. */
  sharedWith?: BudgetingSharedWithEntry[];
  /** Si este borrador ES una copia recibida de otro usuario: de quién y cuándo. La copia es independiente desde que se crea, no se sincroniza con el original. */
  receivedFrom?: { uid: string; name: string } | null;
  receivedAt?: Timestamp | null;
  /** Ficha del título en Slate (fase, formato, logline, temporadas...). */
  slate?: Partial<SlateInfo>;
  /** Recargos sobre el total de costes (imprevistos, gastos generales, beneficio industrial...), en el orden en que se aplican. */
  markups?: BudgetMarkup[];
  /** Otras monedas que se usan en líneas del presupuesto, con su cambio a la moneda del presupuesto. */
  currencies?: BudgetingCurrency[];
}

/** Moneda extra del presupuesto: 1 `code` = `rate` unidades de la moneda del presupuesto. */
export interface BudgetingCurrency { code: string; rate: number }

export const COMMON_CURRENCIES = ["EUR", "USD", "GBP", "CHF", "MXN", "ARS", "COP", "CLP", "PEN", "BRL", "CAD", "MAD", "DKK", "SEK", "NOK", "PLN", "CZK", "HUF", "RON", "JPY"];

/** Cambio de una moneda a la del presupuesto (1 si es la del presupuesto o no está definida). */
export function fxFor(code: string | null | undefined, draft: Pick<BudgetingDraft, "currency" | "currencies"> | null | undefined): number {
  if (!code || !draft || code === draft.currency) return 1;
  const c = (draft.currencies || []).find((x) => x.code === code);
  return c && Number.isFinite(c.rate) && c.rate > 0 ? c.rate : 1;
}

/** Cambio guardado en la línea (1 si va en la moneda del presupuesto). */
export function lineFx(line: Pick<BudgetingDetailLine, "currency" | "fx">): number {
  return line.currency && line.fx && Number.isFinite(line.fx) ? line.fx : 1;
}

/** Recargo porcentual sobre el total de costes. Todos se calculan sobre la misma base (no en cascada), como en un presupuesto ICAA. */
export interface BudgetMarkup { id: string; label: string; pct: number }

export const MARKUP_PRESETS: { label: string; pct: number }[] = [
  { label: "Imprevistos", pct: 5 },
  { label: "Gastos generales", pct: 7 },
  { label: "Beneficio industrial", pct: 7 },
  { label: "Seguros", pct: 1.5 },
];

/** Importe de cada recargo y total final. */
export function applyMarkups(base: number, markups: BudgetMarkup[] | undefined) {
  const rows = (markups || []).map((m) => ({ ...m, amount: Math.round(base * (Number(m.pct) || 0)) / 100 }));
  const total = Math.round((base + rows.reduce((s, r) => s + r.amount, 0)) * 100) / 100;
  return { rows, total };
}

export interface BudgetingSharedWithEntry {
  uid: string;
  name: string;
  sharedAt: Timestamp | null;
}

/** Doc índice en userBudgetingDrafts/{uid}/drafts/{draftId}, para listar rápido en el sidebar sin leer cada borrador entero. */
export interface BudgetingDraftIndex {
  id: string;
  name: string;
  updatedAt: Timestamp | null;
  status: "draft" | "sent";
  sentToProjectName: string | null;
  /** true si este índice es una copia recibida vía "Compartir" (ver BudgetingLibraryModal/página de Presupuestos, pestaña "Compartido conmigo"), no un borrador propio creado por el usuario. */
  shared?: boolean;
  sharedByName?: string | null;
  /** Copia de la ficha para el tablero de Slate (ver lib/slate.ts indexFields). */
  stage?: SlateStage;
  format?: SlateFormat;
  posterUrl?: string | null;
  logline?: string;
  episodes?: number | null;
  genre?: string;
  createdAt?: Timestamp | null;
}

/**
 * Plantilla reutilizable en userBudgetingTemplates/{uid}/templates/{id}: la
 * estructura completa de un borrador (categorías, capítulos, subcapítulos y
 * detalle) guardada con el mismo formato que un .fwb, para arrancar un
 * borrador nuevo ya montado en vez de partir de cero cada vez.
 */
export interface BudgetingTemplate {
  id: string;
  name: string;
  createdAt: Timestamp | null;
  chapterCount: number;
  lineCount: number;
  structure: FwbFile;
}

/** budgetingDrafts/{draftId}/accounts/{chapterId} (Capítulo): dentro de Budgeting es organizativo (agrupa Cuentas), pero es el nivel que se envía a Accounting como Account. */
/**
 * Paleta de colores para líneas de solo texto (ver `isTextLine` más abajo):
 * un puñado de opciones fijas en vez de un selector de color libre, para no
 * complicar la UI. El primero es el color de texto por defecto del nivel.
 */
/** Colores de resaltado de fila (fondo suave), para cualquier línea. */
export const ROW_HIGHLIGHTS = ["#FEF3C7", "#FFEDD5", "#FCE7F3", "#EDE9FE", "#DBEAFE", "#DCFCE7", "#F1F5F9"];

export const TEXT_LINE_COLORS = ["#1D201F", "#E2762D", "#DC2626", "#059669", "#D97706", "#7C3AED"];
export const DEFAULT_TEXT_LINE_COLOR = TEXT_LINE_COLORS[0];

/** Descripción por defecto de la línea que representa `BudgetingSubchapter.receivedTotal` cuando aún no se le ha puesto una propia. */
export const DEFAULT_RECEIVED_LABEL = "Redirigido desde otras cuentas";

export interface BudgetingAccount {
  id: string;
  code: string;
  description: string;
  /** id de una BudgetingCategoryDef del borrador, o null si las categorías están desactivadas / sin asignar. */
  category: string | null;
  createdAt: Timestamp | null;
  /** Orden manual: por defecto el de creación, pero se puede reordenar libremente. */
  order?: number;
  /** Si es true, esta fila es solo una nota de texto (sin código ni importe): no suma, no se puede entrar dentro. */
  isTextLine?: boolean;
  /** Si es true, esta fila muestra la suma de las filas de arriba desde el subtotal anterior (o el principio): no editable, no cuenta como fila propia en el siguiente subtotal. */
  isSubtotal?: boolean;
  textBold?: boolean;
  textColor?: string;
}

/** budgetingDrafts/{draftId}/accounts/{chapterId}/subchapters/{subchapterId} (Cuenta, "Subcapítulo" en el código): el nivel que se envía a Accounting como SubAccount, con su importe presupuestado sumado de sus líneas de detalle. */
export interface BudgetingSubchapter {
  id: string;
  code: string;
  description: string;
  createdAt: Timestamp | null;
  order?: number;
  /** Suma denormalizada de líneas de otros subcapítulos redirigidas aquí (ver BudgetingLineRoute). Mantenida con increment() al guardar/duplicar/borrar líneas. */
  receivedTotal?: number;
  /** Código y descripción de la línea que representa `receivedTotal` en la tabla (editable ahí mismo, igual que una línea de cargas sociales fundida). */
  receivedCode?: string;
  receivedLabel?: string;
  /** Si es true, esta fila es solo una nota de texto (sin código ni importe): no suma, no se puede entrar dentro. */
  isTextLine?: boolean;
  /** Si es true, esta fila muestra la suma de las filas de arriba desde el subtotal anterior (o el principio): no editable, no cuenta como fila propia en el siguiente subtotal. */
  isSubtotal?: boolean;
  textBold?: boolean;
  textColor?: string;
}

/**
 * Destino de una línea "redirigida": su importe deja de sumar en su propio
 * subcapítulo/capítulo y pasa a sumar en otro, p.ej. una línea de Catering
 * escrita dentro de Ayudante de Producción que en realidad debe computar en
 * la partida de Catering. La línea se sigue viendo y editando donde se
 * escribió (marcada "excl."), con un enlace directo a su destino.
 */
export interface BudgetingLineRoute {
  chapterId: string;
  chapterCode: string;
  chapterDescription: string;
  subchapterId: string;
  subchapterCode: string;
  subchapterDescription: string;
}

/**
 * .../subchapters/{subchapterId}/detailLines/{lineId} (Detalle): su código
 * es solo referencial dentro de Budgeting, no se envía a Accounting como
 * entidad propia. El código elegible en una PO es el de su Cuenta contenedora
 * (BudgetingSubchapter, equivale al SubAccount de Accounting > Budget), cuyo
 * importe presupuestado sale de sumar el total de todas sus líneas.
 * Importe calculado, no escrito a mano.
 *
 * `units`/`multiplier`/`rate` son siempre el número resuelto (lo que se usa
 * para calcular `total`); si el usuario ha escrito una fórmula referenciando
 * Globales en vez de un número suelto, el texto original se guarda en el
 * campo `*Expr` correspondiente para poder volver a mostrarlo al editar.
 */
export interface BudgetingDetailLine {
  id: string;
  code: string;
  description: string;
  units: number;
  unitsExpr?: string;
  /** Tipo de unidad (Día, Semana, Fijo...): solo descriptivo, no afecta al cálculo. */
  unit: string;
  multiplier: number;
  multiplierExpr?: string;
  rate: number;
  rateExpr?: string;
  total: number;
  /** Comentario, integrado en la propia línea (columna opcional, no en un panel aparte). */
  notes?: string;
  tags?: string[];
  /** Fringes/SS aplicados a esta línea (ids de BudgetingFringe del borrador). */
  fringeIds?: string[];
  /** Si está puesto, el total de esta línea NO suma aquí: suma en el subcapítulo indicado (ver BudgetingLineRoute). */
  routedTo?: BudgetingLineRoute | null;
  createdAt: Timestamp | null;
  order?: number;
  /** Si es true, esta fila es solo una nota de texto (sin código ni importe): no suma, no lleva cantidad/tarifa. */
  isTextLine?: boolean;
  /** Si es true, esta fila muestra la suma de las filas de arriba desde el subtotal anterior (o el principio): no editable, no cuenta como fila propia en el siguiente subtotal. */
  isSubtotal?: boolean;
  textBold?: boolean;
  textColor?: string;
  /** Color de fondo de la fila (resaltado), en cualquier tipo de línea. */
  highlight?: string | null;
  /** Línea separadora: solo una raya para dividir bloques (es una línea de texto sin texto). */
  isSeparator?: boolean;
  /** Moneda de la Tarifa si no es la del presupuesto (ver BudgetingCurrency). */
  currency?: string | null;
  /** Cambio aplicado al calcular `total`: 1 unidad de `currency` = `fx` unidades de la moneda del presupuesto. */
  fx?: number;
  /** Línea enviada desde la Mesa de personal: su clave allí y el total enviado (si el total ya no coincide, se ha editado a mano). */
  personnelKey?: string | null;
  personnelSent?: number | null;
}

/**
 * Unidad personalizable del borrador (página "Unidades" del navbar): singular
 * y plural, para que el campo Unidad de una línea de Detalle se muestre en
 * una u otra forma según la Cantidad (1 = singular, más de 1 = plural).
 */
export interface BudgetingUnit {
  id: string;
  singular: string;
  plural: string;
}

/** Semilla con la que arranca un borrador que todavía no ha tocado "Unidades" (mismas unidades que antes, ahora editables). */
export const DEFAULT_UNITS: BudgetingUnit[] = [
  { id: "u_dia", singular: "Día", plural: "Días" },
  { id: "u_semana", singular: "Semana", plural: "Semanas" },
  { id: "u_mes", singular: "Mes", plural: "Meses" },
  { id: "u_fijo", singular: "Fijo", plural: "Fijo" },
  { id: "u_persona", singular: "Persona", plural: "Personas" },
  { id: "u_pct", singular: "%", plural: "%" },
  { id: "u_hora", singular: "Hora", plural: "Horas" },
];

/**
 * Forma singular o plural de un texto de unidad según la cantidad: si
 * coincide (sin distinguir mayúsculas) con el singular de alguna unidad del
 * borrador, se muestra su plural cuando `qty !== 1`; si no coincide con
 * ninguna (texto libre, no está en la lista), se deja tal cual.
 */
export function pluralizeUnit(unitText: string | undefined, qty: number, units: BudgetingUnit[]): string {
  const text = (unitText || "").trim();
  if (!text) return text;
  const match = units.find((u) => u.singular.trim().toLowerCase() === text.toLowerCase());
  if (!match) return text;
  return qty === 1 ? match.singular : (match.plural || match.singular);
}

export const CURRENCIES = [
  { code: "EUR", label: "€ Euro" },
  { code: "USD", label: "$ Dólar" },
  { code: "GBP", label: "£ Libra" },
  { code: "MXN", label: "$ Peso mexicano" },
  { code: "ARS", label: "$ Peso argentino" },
];

export function newBudgetingId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2, 10);
}

/** Valor de orden para un elemento recién creado: monótono creciente, así entra siempre al final. */
export function nextOrderValue(): number {
  return Date.now();
}

/**
 * Orden por defecto: el campo `order` si existe, si no la fecha de creación
 * (para que documentos antiguos sin `order` no queden descolocados), si no 0.
 * El orden se reordena libremente después con moveOrder().
 */
function effectiveOrder(item: { order?: number; createdAt?: { seconds: number } | Timestamp | null }): number {
  if (item.order != null) return item.order;
  const c = item.createdAt as any;
  if (c && typeof c.seconds === "number") return c.seconds * 1000;
  if (c && typeof c.toMillis === "function") return c.toMillis();
  return 0;
}

export function sortByOrder<T extends { order?: number; createdAt?: { seconds: number } | Timestamp | null }>(items: T[]): T[] {
  return [...items].sort((a, b) => effectiveOrder(a) - effectiveOrder(b));
}

/**
 * Valor de `order` para insertar una fila nueva justo después de `afterId`
 * (o al principio si `afterId` es null) en una lista ya ordenada con
 * `sortByOrder`, usado por el menú contextual de clic derecho ("Insertar
 * línea/línea de texto/subtotal aquí"). Punto medio entre los dos vecinos,
 * así no hace falta reescribir el `order` de nadie más.
 */
export function orderAfter<T extends { id: string; order?: number; createdAt?: { seconds: number } | Timestamp | null }>(
  sorted: T[], afterId: string | null
): number {
  if (sorted.length === 0) return nextOrderValue();
  if (afterId === null) return effectiveOrder(sorted[0]) - 1;
  const idx = sorted.findIndex((i) => i.id === afterId);
  if (idx < 0) return nextOrderValue();
  const curOrder = effectiveOrder(sorted[idx]);
  const next = sorted[idx + 1];
  if (!next) return curOrder + 1;
  return (curOrder + effectiveOrder(next)) / 2;
}

/** Calcula el intercambio de `order` necesario para mover un elemento un puesto arriba/abajo dentro de `items` (ya en su grupo, p.ej. capítulos de la misma categoría). Devuelve null si ya está en el extremo. */
export function computeReorder<T extends { id: string; order?: number }>(
  items: T[], id: string, direction: "up" | "down"
): { id: string; order: number }[] | null {
  const sorted = sortByOrder(items);
  const idx = sorted.findIndex((i) => i.id === id);
  if (idx < 0) return null;
  const swapIdx = direction === "up" ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= sorted.length) return null;
  const a = sorted[idx];
  const b = sorted[swapIdx];
  const orderA = a.order ?? idx;
  const orderB = b.order ?? swapIdx;
  return [{ id: a.id, order: orderB }, { id: b.id, order: orderA }];
}

export function computeLineTotal(units: number, multiplier: number, rate: number, fx = 1): number {
  const u = Number.isFinite(units) ? units : 0;
  const m = Number.isFinite(multiplier) ? multiplier : 0;
  const r = Number.isFinite(rate) ? rate : 0;
  const f = Number.isFinite(fx) && fx > 0 ? fx : 1;
  return Math.round(u * m * r * f * 100) / 100;
}

export function resolveCategories(draft: BudgetingDraft | null): BudgetingCategoryDef[] {
  return draft?.categories ?? DEFAULT_CATEGORIES;
}

export function categoriesEnabled(draft: BudgetingDraft | null): boolean {
  return draft?.categoriesEnabled ?? true;
}

const CURRENCY_SYMBOLS: Record<string, string> = { EUR: "€", USD: "$", GBP: "£", MXN: "$", ARS: "$" };

/**
 * `Intl.NumberFormat("es-ES")` no agrupa los miles para números de 4 cifras
 * (1000-9999): "6000,00" en vez de "6.000,00" (a partir de 10000 sí agrupa
 * bien). Es un comportamiento real del motor JS, no algo puntual de un
 * número raro, así que se agrupa a mano en vez de fiarse del locale.
 */
function groupThousands(intStr: string): string {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** Los importes en Budgeting van siempre con dos decimales, nunca menos (0 se ve "0,00", no "0"). */
export function fmtDecimal(n: number): string {
  const v = Math.round((n || 0) * 100) / 100;
  const neg = v < 0;
  const [intPart, decPart] = Math.abs(v).toFixed(2).split(".");
  return `${neg ? "-" : ""}${groupThousands(intPart)},${decPart}`;
}

export function fmtCurrency(n: number, currency: string): string {
  return `${fmtDecimal(n)} ${CURRENCY_SYMBOLS[currency] || currency || "€"}`;
}

// ─── Motor de fórmulas ──────────────────────────────────────────────────────
// Evaluador propio (sin eval/Function) para: valores de Global que referencian
// otros Globales por su `code`, y campos Cantidad/X/Tarifa de una línea de
// Detalle que referencian Globales. Soporta +, -, *, /, (), decimales y
// nombres de variable tipo CODE_123, con un "@" opcional delante (p.ej.
// "@DIAS_RODAJE * 120"): es la forma de mencionar un Global, un poco a lo
// Notion/Slack, y el sello propio de Budgeting frente a un buscador de
// fórmulas genérico. El "@" es puro azúcar sintáctico para quien lo escribe
// —BudgetingFormulaInput lo inserta al elegir una sugerencia— y se descarta
// al resolver el código, así que las fórmulas ya guardadas sin "@" siguen
// funcionando exactamente igual. Nada de funciones ni condicionales, a
// propósito, para que quede predecible.

function tokenizeExpr(expr: string): string[] {
  const re = /\s*(@?[A-Za-z_][A-Za-z0-9_]*|[0-9]+\.?[0-9]*|\.[0-9]+|[+\-*/()])\s*/g;
  const tokens: string[] = [];
  let m: RegExpExecArray | null;
  let lastIndex = 0;
  while ((m = re.exec(expr))) {
    if (m.index !== lastIndex) {
      throw new Error(`Carácter inesperado cerca de "${expr.slice(lastIndex, Math.min(expr.length, m.index + 4))}"`);
    }
    tokens.push(m[1]);
    lastIndex = re.lastIndex;
  }
  if (lastIndex !== expr.length) throw new Error("Carácter inesperado al final de la fórmula");
  return tokens;
}

/** Evalúa una expresión aritmética; `lookup` resuelve identificadores (códigos de Global). */
export function evaluateExpr(expr: string, lookup: (code: string) => number): number {
  const tokens = tokenizeExpr(expr.trim());
  if (tokens.length === 0) throw new Error("Fórmula vacía");
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function parseExpr(): number {
    let v = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = next();
      const rhs = parseTerm();
      v = op === "+" ? v + rhs : v - rhs;
    }
    return v;
  }
  function parseTerm(): number {
    let v = parseUnary();
    while (peek() === "*" || peek() === "/") {
      const op = next();
      const rhs = parseUnary();
      v = op === "*" ? v * rhs : v / rhs;
    }
    return v;
  }
  function parseUnary(): number {
    if (peek() === "-") { next(); return -parseUnary(); }
    if (peek() === "+") { next(); return parseUnary(); }
    return parseAtom();
  }
  function parseAtom(): number {
    const t = next();
    if (t === undefined) throw new Error("Fórmula incompleta");
    if (t === "(") {
      const v = parseExpr();
      if (next() !== ")") throw new Error("Falta un paréntesis de cierre");
      return v;
    }
    if (/^[0-9.]/.test(t)) {
      const n = parseFloat(t);
      if (Number.isNaN(n)) throw new Error(`Número inválido: "${t}"`);
      return n;
    }
    // El "@" delante de un código es solo notación (ver cabecera de esta
    // sección): se quita antes de buscarlo, "@DIAS_RODAJE" y "DIAS_RODAJE"
    // resuelven al mismo Global.
    return lookup(t.startsWith("@") ? t.slice(1) : t);
  }

  const result = parseExpr();
  if (pos !== tokens.length) throw new Error("Fórmula mal formada");
  if (!Number.isFinite(result)) throw new Error("El resultado no es un número válido");
  return result;
}

/** true si el texto es directamente un número (sin fórmula): el camino rápido más habitual. */
export function isPlainNumber(text: string): boolean {
  return /^-?[0-9]+(\.[0-9]+)?$/.test(text.trim());
}

export interface GlobalResolution {
  values: Record<string, number>;
  errors: Record<string, string>;
}

/** Resuelve todos los Globales de un borrador, permitiendo que unos referencien a otros por `code`. Detecta ciclos. */
export function resolveGlobals(globals: BudgetingGlobal[], activeScenarioId?: string | null): GlobalResolution {
  const byCode = new Map(globals.filter((g) => g.code).map((g) => [g.code, g]));
  const values: Record<string, number> = {};
  const errors: Record<string, string> = {};
  const resolving = new Set<string>();

  function resolve(code: string): number {
    if (code in values) return values[code];
    if (code in errors) return 0;
    const g = byCode.get(code);
    if (!g) { errors[code] = "Código no encontrado"; return 0; }
    if (resolving.has(code)) { errors[code] = "Referencia circular"; return 0; }
    resolving.add(code);
    try {
      const raw = (activeScenarioId && g.scenarioOverrides?.[activeScenarioId]?.trim()) || g.value;
      const val = isPlainNumber(raw) ? parseFloat(raw) : evaluateExpr(raw, resolve);
      values[code] = val;
      return val;
    } catch (e: any) {
      errors[code] = e?.message || "Error en la fórmula";
      values[code] = 0;
      return 0;
    } finally {
      resolving.delete(code);
    }
  }

  globals.forEach((g) => { if (g.code) resolve(g.code); });
  return { values, errors };
}

/** Evalúa el texto de un campo Cantidad/X/Tarifa: número puro o fórmula referenciando Globales. */
export function evaluateFieldExpr(text: string, globalValues: Record<string, number>): { value: number; error?: string } {
  const trimmed = text.trim();
  if (trimmed === "") return { value: 0 };
  if (isPlainNumber(trimmed)) return { value: parseFloat(trimmed) };
  try {
    const value = evaluateExpr(trimmed, (code) => {
      if (!(code in globalValues)) throw new Error(`Global "${code}" no existe`);
      return globalValues[code];
    });
    return { value };
  } catch (e: any) {
    return { value: 0, error: e?.message || "Fórmula inválida" };
  }
}

/**
 * Recalcula el total de una línea bajo otro juego de valores de Globales,
 * usado para previsualizar un Escenario sin tocar lo guardado. Si la línea no
 * usa ninguna fórmula, su total no depende de Globales y se devuelve tal cual.
 */
export function computeLineTotalForScenario(line: BudgetingDetailLine, globalValues: Record<string, number>): number {
  if (!line.unitsExpr && !line.multiplierExpr && !line.rateExpr) return line.total || 0;
  const u = line.unitsExpr ? evaluateFieldExpr(line.unitsExpr, globalValues).value : line.units;
  const m = line.multiplierExpr ? evaluateFieldExpr(line.multiplierExpr, globalValues).value : line.multiplier;
  const r = line.rateExpr ? evaluateFieldExpr(line.rateExpr, globalValues).value : line.rate;
  return computeLineTotal(u, m, r, lineFx(line));
}

export function effectiveLineUnits(line: BudgetingDetailLine, globalValues: Record<string, number>): number {
  return line.unitsExpr ? evaluateFieldExpr(line.unitsExpr, globalValues).value : (line.units || 0);
}

// ─── Fringes / Seguridad Social ─────────────────────────────────────────────

/** Importe que genera un fringe sobre una línea concreta (ver BudgetingFringe para la lógica del tope). */
export function computeFringeAmountForLine(fringe: BudgetingFringe, line: { total: number; units: number; rate?: number; unit?: string | null; currency?: string | null; fx?: number }): number {
  if (fringe.type === "percent") {
    return Math.round((line.total || 0) * ((fringe.percent || 0) / 100) * 100) / 100;
  }
  const amount = fringe.amount || 0;
  const fringePeriod = fringe.period || "month";
  const linePeriod = matchFringePeriod(line.unit);
  // Nº de periodos del fringe que representan las `units` de la línea (p.ej.
  // 4 semanas -> ~0,92 meses si el fringe es mensual); sin conversión
  // reconocible, se asume 1:1 (las `units` ya son periodos del fringe).
  const periods = linePeriod ? (line.units || 0) * (FRINGE_PERIOD_DAYS[linePeriod] / FRINGE_PERIOD_DAYS[fringePeriod]) : (line.units || 0);
  if (fringe.capAmount == null) {
    return Math.round(amount * periods * 100) / 100;
  }
  // Tarifa de la línea (por una Unidad de la línea) llevada a "por un periodo del fringe", para compararla contra el tope en los mismos términos.
  const baseRate = (line.rate || 0) * lineFx(line);
  const ratePerFringePeriod = linePeriod ? baseRate * (FRINGE_PERIOD_DAYS[fringePeriod] / FRINGE_PERIOD_DAYS[linePeriod]) : baseRate;
  if (ratePerFringePeriod < fringe.capAmount) return 0;
  return Math.round(amount * periods * 100) / 100;
}

export interface LineFringeAmount {
  fringe: BudgetingFringe;
  amount: number;
}

export function lineFringeBreakdown(line: BudgetingDetailLine, fringes: BudgetingFringe[]): LineFringeAmount[] {
  return (line.fringeIds || [])
    .map((id) => fringes.find((f) => f.id === id))
    .filter((f): f is BudgetingFringe => !!f)
    .map((fringe) => ({ fringe, amount: computeFringeAmountForLine(fringe, line) }));
}

export interface FringeExtras {
  /** Suma de fringes con scope "subchapter": se pliega directamente en el subtotal del propio subcapítulo. */
  subchapterScoped: number;
  /** Suma de fringes con scope "chapter": partida aparte a nivel de capítulo. */
  chapterScoped: number;
  /** Suma de fringes con scope "total": partida aparte a nivel de presupuesto entero. */
  totalScoped: number;
}

export function computeFringeExtras(lines: BudgetingDetailLine[], fringes: BudgetingFringe[]): FringeExtras {
  const extras: FringeExtras = { subchapterScoped: 0, chapterScoped: 0, totalScoped: 0 };
  for (const line of lines) {
    for (const { fringe, amount } of lineFringeBreakdown(line, fringes)) {
      if (fringe.scope === "subchapter") extras.subchapterScoped += amount;
      else if (fringe.scope === "chapter") extras.chapterScoped += amount;
      else extras.totalScoped += amount;
    }
  }
  extras.subchapterScoped = Math.round(extras.subchapterScoped * 100) / 100;
  extras.chapterScoped = Math.round(extras.chapterScoped * 100) / 100;
  extras.totalScoped = Math.round(extras.totalScoped * 100) / 100;
  return extras;
}

/** A qué documento escribir si se edita el código/nombre de una fila de desglose de fringes. */
export type FringeGroupTarget = { type: "folder"; folderId: string } | { type: "fringe"; fringeId: string };

export interface FringeGroupRow {
  code: string;
  label: string;
  amount: number;
  target: FringeGroupTarget;
}

/**
 * Agrupa las sumas por fringe (fringeId → importe, ya calculadas por scope)
 * en filas por carpeta: todos los fringes de una misma carpeta se funden en
 * una única línea de presupuesto, con el código y el nombre de la carpeta
 * (no los de cada fringe suelto) — así, aunque un capítulo solo tenga
 * aplicados unos u otros fringes de "Seg. Social", aparecen como una sola
 * línea. Los fringes sin carpeta siguen apareciendo cada uno con su propio
 * código, como antes.
 */
export function groupFringeSumsByFolder(
  sumsByFringeId: Map<string, number>,
  fringes: BudgetingFringe[],
  folders: BudgetingFolder[],
): FringeGroupRow[] {
  const amounts = new Map<string, number>();
  const meta = new Map<string, { code: string; label: string; target: FringeGroupTarget }>();
  for (const f of fringes) {
    if (!sumsByFringeId.has(f.id)) continue;
    const amt = sumsByFringeId.get(f.id) || 0;
    const key = f.folderId || `fringe:${f.id}`;
    amounts.set(key, (amounts.get(key) || 0) + amt);
    if (!meta.has(key)) {
      if (f.folderId) {
        const folder = folders.find((fo) => fo.id === f.folderId);
        meta.set(key, { code: folder?.code || "", label: folder?.label || f.label, target: { type: "folder", folderId: f.folderId } });
      } else {
        meta.set(key, { code: f.code, label: f.label, target: { type: "fringe", fringeId: f.id } });
      }
    }
  }
  return Array.from(amounts.entries()).map(([key, amount]) => {
    const m = meta.get(key)!;
    return { code: m.code, label: m.label, amount: Math.round(amount * 100) / 100, target: m.target };
  });
}

// ─── Redirección de líneas ("excl.") ────────────────────────────────────────
// Una línea con `routedTo` puesto se sigue viendo y editando en su
// subcapítulo físico, pero su total no cuenta ahí: cuenta en el subcapítulo
// destino (denormalizado en `receivedTotal`, ver BudgetingSubchapter). Estos
// helpers son puramente de lectura; quien escribe `routedTo` es responsable
// de mantener `receivedTotal` al día con increment()/writeBatch.

/** Suma directa de un conjunto de líneas, excluyendo las que están redirigidas a otro subcapítulo. */
export function sumOwnLineTotals(lines: BudgetingDetailLine[]): number {
  return Math.round(lines.filter((l) => !l.routedTo).reduce((s, l) => s + (l.total || 0), 0) * 100) / 100;
}

/** Total real de un subcapítulo: lo suyo propio (sin lo redirigido a otros) + lo que otros le han redirigido a él. */
export function subchapterTotal(sub: { receivedTotal?: number }, lines: BudgetingDetailLine[]): number {
  return Math.round((sumOwnLineTotals(lines) + (sub.receivedTotal || 0)) * 100) / 100;
}

// ─── Estilo: funcional, no "de color por todas partes". Fondo blanco/borde
// gris por defecto, se ilumina en el acento al hover o cuando está
// activo/seleccionado. Texto de énfasis en BUDGETING_TEXT, no slate-900. ────

export const BTN_LIGHT =
  "bg-white border border-slate-200 text-slate-700 hover:border-[#E2762D] hover:text-[#E2762D] hover:bg-[#E2762D]/[0.08] transition-colors";

export const BTN_LIGHT_ACTIVE = "border-[#E2762D] bg-[#E2762D]/[0.1] text-[#E2762D]";

export const ICON_BTN_LIGHT =
  "text-slate-400 hover:text-[#E2762D] hover:bg-[#E2762D]/[0.1] transition-colors";

/** Input de fila (spreadsheet-like): caja real con borde, no solo una línea inferior. Para paneles secundarios (proveedor, comentario, etiquetas...), no para las columnas principales de una tabla. */
export const ROW_INPUT =
  "border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#E2762D] focus:ring-2 focus:ring-[#E2762D]/20 transition-colors";

/**
 * Celda de tabla al estilo Excel: sin caja ni placeholder visible en reposo.
 * El padding vertical va en la propia celda (no en la fila contenedora) para
 * que sea justo eso lo que fija la altura de la fila entera: así las líneas
 * divisorias entre columnas (divide-x en el grid) van de verdad de arriba a
 * abajo, no solo del alto del texto. Al enfocar se sombrea entera y se le
 * marca el borde completo en el acento, como la celda activa seleccionada de
 * una hoja de cálculo. Al hacer clic el cursor se coloca donde se ha
 * pulsado (no selecciona todo el texto) para poder seguir escribiendo desde
 * ahí; seleccionar/copiar sigue funcionando igual que en cualquier campo de
 * texto normal (arrastrar, Cmd/Ctrl+A...). Guarda al perder el foco, sin
 * botón de confirmar.
 */
export const CELL_INPUT =
  "w-full h-full bg-transparent focus:outline-none focus:bg-slate-200/70 focus:ring-2 focus:ring-inset focus:ring-[#E2762D] px-1.5 py-1.5 transition-colors";

// ─── Snapshots / versiones ──────────────────────────────────────────────────
// budgetingDrafts/{draftId}/snapshots/{snapshotId}: una foto congelada del
// árbol completo (con los mismos ids de Firestore que tenía en ese momento,
// para poder comparar dos fotos, o una foto contra el estado actual).

export interface BudgetingSnapshotLine { id: string; code: string; description: string; total: number; }
export interface BudgetingSnapshotSubchapter { id: string; code: string; description: string; lines: BudgetingSnapshotLine[]; }
export interface BudgetingSnapshotChapter { id: string; code: string; description: string; category: string | null; subchapters: BudgetingSnapshotSubchapter[]; }

export interface BudgetingSnapshot {
  id: string;
  label: string;
  createdAt: Timestamp | null;
  createdBy: string;
  grandTotal: number;
  chapters: BudgetingSnapshotChapter[];
}

export interface SnapshotLineDiff {
  id: string;
  code: string;
  description: string;
  chapterLabel: string;
  subchapterLabel: string;
  kind: "added" | "removed" | "changed";
  oldTotal?: number;
  newTotal?: number;
}

export interface SnapshotDiff {
  lines: SnapshotLineDiff[];
  oldTotal: number;
  newTotal: number;
}

/** Compara dos árboles de snapshot (o un snapshot contra el estado actual, con la misma forma) línea a línea, por id. */
export function diffSnapshotTrees(oldChapters: BudgetingSnapshotChapter[], newChapters: BudgetingSnapshotChapter[]): SnapshotDiff {
  const flatten = (chapters: BudgetingSnapshotChapter[]) => {
    const map = new Map<string, { line: BudgetingSnapshotLine; chapterLabel: string; subchapterLabel: string }>();
    for (const c of chapters) {
      for (const s of c.subchapters) {
        for (const l of s.lines) {
          map.set(l.id, { line: l, chapterLabel: `${c.code} ${c.description}`, subchapterLabel: `${s.code} ${s.description}` });
        }
      }
    }
    return map;
  };
  const oldMap = flatten(oldChapters);
  const newMap = flatten(newChapters);
  const diffs: SnapshotLineDiff[] = [];
  const allIds = new Set([...oldMap.keys(), ...newMap.keys()]);
  for (const id of allIds) {
    const o = oldMap.get(id);
    const n = newMap.get(id);
    if (o && !n) {
      diffs.push({ id, code: o.line.code, description: o.line.description, chapterLabel: o.chapterLabel, subchapterLabel: o.subchapterLabel, kind: "removed", oldTotal: o.line.total });
    } else if (!o && n) {
      diffs.push({ id, code: n.line.code, description: n.line.description, chapterLabel: n.chapterLabel, subchapterLabel: n.subchapterLabel, kind: "added", newTotal: n.line.total });
    } else if (o && n && Math.round((o.line.total || 0) * 100) !== Math.round((n.line.total || 0) * 100)) {
      diffs.push({ id, code: n.line.code, description: n.line.description, chapterLabel: n.chapterLabel, subchapterLabel: n.subchapterLabel, kind: "changed", oldTotal: o.line.total, newTotal: n.line.total });
    }
  }
  const oldTotal = Math.round([...oldMap.values()].reduce((s, x) => s + (x.line.total || 0), 0) * 100) / 100;
  const newTotal = Math.round([...newMap.values()].reduce((s, x) => s + (x.line.total || 0), 0) * 100) / 100;
  return { lines: diffs, oldTotal, newTotal };
}

// ─── Portapapeles de filas (copiar/cortar/pegar) ────────────────────────────
// Un único slot compartido en sessionStorage: sobrevive a la navegación entre
// páginas del borrador (copiar una línea aquí, pegarla en otra Cuenta) pero
// no entre pestañas ni tras cerrar el navegador. `kind` evita pegar el
// contenido de un nivel (línea/cuenta/capítulo) en otro que no encaja.

export type BudgetingClipboardKind = "chapter" | "subchapter" | "line";
export interface BudgetingClipboardEntry<T> {
  kind: BudgetingClipboardKind;
  mode: "copy" | "cut";
  data: T;
}

const BUDGETING_CLIPBOARD_KEY = "budgeting:clipboard";

export function setBudgetingClipboard<T>(entry: BudgetingClipboardEntry<T>) {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(BUDGETING_CLIPBOARD_KEY, JSON.stringify(entry));
}

export function getBudgetingClipboard<T>(kind: BudgetingClipboardKind): BudgetingClipboardEntry<T> | null {
  if (typeof window === "undefined") return null;
  const raw = window.sessionStorage.getItem(BUDGETING_CLIPBOARD_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as BudgetingClipboardEntry<T>;
    return parsed.kind === kind ? parsed : null;
  } catch {
    return null;
  }
}

export function clearBudgetingClipboard() {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(BUDGETING_CLIPBOARD_KEY);
}

// ─── Navegación de teclado estilo hoja de cálculo, compartida por los 3
// niveles de Budgeting (Top Sheet, Capítulo, Detalle): Intro o flecha abajo
// baja a la misma columna de la fila siguiente; flecha arriba, a la
// anterior. Cada fila editable lleva el atributo `data-budget-row` en su
// div contenedor; las filas tienen que ser hermanas directas en el DOM
// (mismo `divide-y`/lista) para que el orden visual coincida con el orden
// de navegación. Devuelve si pudo mover el foco, para que quien la llama
// decida qué hacer si no había fila siguiente/anterior (normalmente,
// quitar el foco igualmente para que el valor se guarde). ─────────────────
export type BudgetingNavDirection = "up" | "down";

/** Mueve el foco a la celda anterior/siguiente de la misma fila (flechas ← → en los bordes del texto). */
export function focusBudgetingSiblingField(current: HTMLElement, dir: -1 | 1): boolean {
  const row = current.closest<HTMLElement>("[data-budget-row]");
  if (!row) return false;
  const fields = Array.from(row.querySelectorAll<HTMLElement>("input, textarea"));
  const t = fields[fields.indexOf(current) + dir];
  if (!t) return false;
  t.focus();
  if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) t.select();
  return true;
}

export function focusBudgetingRowField(current: HTMLElement, direction: BudgetingNavDirection): boolean {
  const row = current.closest<HTMLElement>("[data-budget-row]");
  if (!row || !row.parentElement) return false;
  const rows = Array.from(row.parentElement.children).filter(
    (el): el is HTMLElement => el instanceof HTMLElement && el.hasAttribute("data-budget-row")
  );
  const idx = rows.indexOf(row);
  const fieldsInRow = Array.from(row.querySelectorAll<HTMLElement>("input, textarea"));
  const colIdx = fieldsInRow.indexOf(current);
  if (colIdx < 0) return false;
  // Salta las filas sin campos (separadores) hasta la siguiente editable.
  let targetFields: HTMLElement[] = [];
  for (let i = idx + (direction === "down" ? 1 : -1); i >= 0 && i < rows.length; i += direction === "down" ? 1 : -1) {
    targetFields = Array.from(rows[i].querySelectorAll<HTMLElement>("input, textarea"));
    if (targetFields.length) break;
  }
  if (!targetFields.length) return false;
  const targetEl = targetFields[colIdx] ?? targetFields[targetFields.length - 1];
  targetEl.focus();
  if (targetEl instanceof HTMLInputElement || targetEl instanceof HTMLTextAreaElement) targetEl.select();
  return true;
}
