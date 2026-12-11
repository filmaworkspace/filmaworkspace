// ─────────────────────────────────────────────────────────────────────────────
// Slate: el entorno de desarrollo de proyectos (antes Budgeting). Cada proyecto
// del slate es un documento de `budgetingDrafts` (se conserva la colección
// para no migrar datos): el presupuesto sigue igual y la ficha del proyecto
// vive en el campo `slate`. El índice por usuario (userBudgetingDrafts)
// guarda lo justo para pintar el tablero sin leer cada proyecto.
// ─────────────────────────────────────────────────────────────────────────────

import type { PlanSettings } from "./slate/planCheck";
export const SLATE_ACCENT = "#E2762D";

export type SlateStage = "idea" | "development" | "financing" | "prep" | "greenlight";
export const SLATE_STAGES: { id: SlateStage; label: string }[] = [
  { id: "idea", label: "Idea" },
  { id: "development", label: "Desarrollo" },
  { id: "financing", label: "Financiación" },
  { id: "prep", label: "Prep" },
  { id: "greenlight", label: "Luz verde" },
];
export const STAGE_LABEL = Object.fromEntries(SLATE_STAGES.map((s) => [s.id, s.label])) as Record<SlateStage, string>;

export type SlateFormat = "feature" | "series" | "documentary" | "docuseries" | "short";
export const FORMAT_LABEL: Record<SlateFormat, string> = {
  feature: "Largometraje",
  series: "Serie",
  documentary: "Documental",
  docuseries: "Serie documental",
  short: "Cortometraje",
};
export const isSeries = (f?: SlateFormat | null) => f === "series" || f === "docuseries";

export interface SlateEpisode { id: string; number: number; title: string; durationMin?: number | null }
export interface SlateSeason { id: string; number: number; title?: string; episodes: SlateEpisode[] }

export interface SlateInfo {
  stage: SlateStage;
  format: SlateFormat;
  logline: string;
  synopsis: string;
  genre: string;
  durationMin: number | null;
  language: string;
  country: string;
  director: string;
  writers: string;
  producers: string;
  cast: string;
  references: string;
  posterUrl: string | null;
  seasons: SlateSeason[];
  /** Ajustes del plan de rodaje (festivos, páginas por día, descanso, luz). */
  plan?: Partial<PlanSettings>;
}

export const emptySlateInfo = (format: SlateFormat = "feature"): SlateInfo => ({
  stage: "idea", format, logline: "", synopsis: "", genre: "", durationMin: null, language: "Español", country: "España",
  director: "", writers: "", producers: "", cast: "", references: "", posterUrl: null,
  seasons: isSeries(format) ? [newSeason(1, 6)] : [],
});

export const slateInfoOf = (raw: Partial<SlateInfo> | null | undefined): SlateInfo => ({ ...emptySlateInfo(raw?.format || "feature"), ...(raw || {}), seasons: raw?.seasons || (isSeries(raw?.format) ? [newSeason(1, 6)] : []) });

export const newId = () => Math.random().toString(36).slice(2, 10);

export function newSeason(number: number, episodes: number): SlateSeason {
  return { id: newId(), number, episodes: Array.from({ length: episodes }, (_, i) => ({ id: newId(), number: i + 1, title: "" })) };
}

/** Código de capítulo: temporada 1, capítulo 4 → 104. */
export const episodeCode = (season: number, episode: number) => `${season}${String(episode).padStart(2, "0")}`;

export const episodeCount = (info: SlateInfo) => info.seasons.reduce((s, x) => s + x.episodes.length, 0);

/** Lo que el tablero necesita del proyecto, copiado al índice del usuario. */
export const indexFields = (info: SlateInfo) => ({
  stage: info.stage, format: info.format, posterUrl: info.posterUrl || null, logline: info.logline || "",
  episodes: isSeries(info.format) ? episodeCount(info) : null, genre: info.genre || "",
});

/** Paleta del degradado de Slate (luz de tungsteno), para documentos creativos y portadas. */
export const SLATE_PALETTE = {
  base: [[138, 60, 23], [92, 40, 17], [58, 29, 16]] as [number, number, number][],
  top: [244, 186, 128] as [number, number, number],
  bottom: [226, 118, 45] as [number, number, number],
  mid: [196, 90, 34] as [number, number, number],
};

export const SLATE_GRADIENT_CSS = "linear-gradient(160deg, #8A3C17 0%, #5C2811 50%, #3A1D10 100%)";

/** Minutos totales: suma de capítulos (con la duración por defecto si un capítulo no tiene) o la duración del largo. */
export function runtimeMinutes(info: SlateInfo): number | null {
  if (!isSeries(info.format)) return info.durationMin || null;
  let total = 0;
  for (const s of info.seasons) for (const e of s.episodes) total += e.durationMin || info.durationMin || 0;
  return total || null;
}

export const fmtRuntime = (min: number | null) => {
  if (!min) return "";
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
};

// Arte de portada propio de cada proyecto mientras no tenga póster: luz de
// tungsteno con variaciones deterministas a partir del id, para que cada
// proyecto tenga su cara y siempre la misma.
const ART_PALETTES: [string, string, string, string][] = [
  ["#8A3C17", "#2A160D", "#F4BA80", "#E2762D"],
  ["#5C2811", "#160E0A", "#FFC98F", "#C45A22"],
  ["#A4471B", "#24130C", "#FFD9B0", "#EE9A5E"],
  ["#6B2E1A", "#1B110E", "#F7A86A", "#B8461C"],
  ["#3F2116", "#0F0A08", "#E9925A", "#8A3C17"],
  ["#7A3418", "#1E120C", "#FFE2C2", "#D86A2A"],
];

function hash(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1000) / 1000; };
}

export function slateArt(seed: string): string {
  const r = hash(seed || "slate");
  const [a, b, glow, mid] = ART_PALETTES[Math.floor(r() * ART_PALETTES.length)];
  const p = () => Math.round(10 + r() * 80);
  const angle = Math.round(140 + r() * 60);
  return [
    `radial-gradient(ellipse at ${p()}% ${Math.round(r() * 35)}%, ${glow}cc 0%, ${glow}00 45%)`,
    `radial-gradient(circle at ${p()}% ${p()}%, ${mid}aa 0%, ${mid}00 50%)`,
    `radial-gradient(circle at ${p()}% ${Math.round(60 + r() * 40)}%, ${a} 0%, ${a}00 60%)`,
    `linear-gradient(${angle}deg, ${a} 0%, ${b} 100%)`,
  ].join(", ");
}
