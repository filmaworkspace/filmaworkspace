// ─────────────────────────────────────────────────────────────────────────────
// Slate: el entorno de desarrollo de proyectos (antes Budgeting). Cada proyecto
// del slate es un documento de `budgetingDrafts` (se conserva la colección
// para no migrar datos): el presupuesto sigue igual y la ficha del proyecto
// vive en el campo `slate`. El índice por usuario (userBudgetingDrafts)
// guarda lo justo para pintar el tablero sin leer cada proyecto.
// ─────────────────────────────────────────────────────────────────────────────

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
  episodes: isSeries(info.format) ? episodeCount(info) : null,
});

/** Paleta del degradado de Slate (luz de tungsteno), para documentos creativos y portadas. */
export const SLATE_PALETTE = {
  base: [[138, 60, 23], [92, 40, 17], [58, 29, 16]] as [number, number, number][],
  top: [244, 186, 128] as [number, number, number],
  bottom: [226, 118, 45] as [number, number, number],
  mid: [196, 90, 34] as [number, number, number],
};

export const SLATE_GRADIENT_CSS = "linear-gradient(160deg, #8A3C17 0%, #5C2811 50%, #3A1D10 100%)";
