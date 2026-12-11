// ─── Producción en Slate ─────────────────────────────────────────────────────
// Secuencias (desglose), personajes, localizaciones, equipo y días de rodaje
// de un proyecto. Todo vive en una sola subcolección `slateItems` del
// borrador, con un campo `kind`, para que las reglas y el .slate sean simples.
// Cada sección es independiente: mover una secuencia de día no toca el
// presupuesto ni nada más.

import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, query, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { episodeCode, isSeries, slateInfoOf, type SlateInfo } from "@/lib/slate";
import type { ScriptDoc, ScriptScene } from "@/lib/slate/script";
import { planSettingsOf, type PlanSettings } from "@/lib/slate/planCheck";

export type SlateItemKind = "scene" | "character" | "location" | "crew" | "day" | "schedule";

export type SceneSetting = "INT" | "EXT" | "INT/EXT";
export type SceneTime = "DÍA" | "NOCHE" | "ATARDECER" | "AMANECER";
export const SCENE_SETTINGS: SceneSetting[] = ["INT", "EXT", "INT/EXT"];
export const SCENE_TIMES: SceneTime[] = ["DÍA", "NOCHE", "ATARDECER", "AMANECER"];

export interface SceneItem {
  id: string; kind: "scene"; order: number;
  number: string;
  /** Solo en series: código de capítulo (p.ej. 104). */
  episode?: string;
  setting: SceneSetting;
  locationId: string | null;
  time: SceneTime;
  /** Extensión en octavos de página (1 página = 8). */
  eighths: number;
  summary: string;
  characterIds: string[];
  /** Día de rodaje al que está asignada (null = sin planificar). */
  dayId: string | null;
  dayOrder?: number;
  /** Hoja de desglose: elementos por categoría (atrezo, vestuario...). El reparto va en characterIds. */
  elements?: Partial<Record<ElementCategory, string[]>>;
  /** Notas de la hoja de desglose. */
  notes?: string;
  /** Día de la historia (D1, D2, N1...), para continuidad. */
  storyDay?: string;
  /** Tiempo estimado de rodaje, p.ej. "2:30". */
  estimate?: string;
  /** Página del guion donde empieza. */
  scriptPage?: string;
}

// ── Categorías del desglose ──────────────────────────────────────────────────
// Colores propios de cada departamento, como en una hoja de desglose clásica
// (y para subrayar en el guion lo que se ha marcado).

export type ElementCategory =
  | "figuracion" | "especialistas" | "atrezo" | "vestuario" | "maquillaje" | "vehiculos" | "animales"
  | "sfx" | "vfx" | "decorado" | "sonido" | "equipo"
  | "armas" | "musica" | "menores" | "permisos" | "varios";

export const ELEMENT_CATEGORIES: { key: ElementCategory; label: string; color: string }[] = [
  { key: "figuracion", label: "Figuración", color: "#CA8A04" },
  { key: "especialistas", label: "Especialistas y dobles", color: "#0E7490" },
  { key: "atrezo", label: "Atrezo", color: "#7C3AED" },
  { key: "vestuario", label: "Vestuario", color: "#0284C7" },
  { key: "maquillaje", label: "Maquillaje y peluquería", color: "#DB2777" },
  { key: "vehiculos", label: "Vehículos", color: "#B45309" },
  { key: "animales", label: "Animales", color: "#78716C" },
  { key: "sfx", label: "Efectos especiales", color: "#DC2626" },
  { key: "vfx", label: "Efectos visuales", color: "#2563EB" },
  { key: "decorado", label: "Decorado", color: "#92400E" },
  { key: "sonido", label: "Sonido", color: "#4F46E5" },
  { key: "musica", label: "Música", color: "#C026D3" },
  { key: "armas", label: "Armas", color: "#44403C" },
  { key: "equipo", label: "Equipo especial", color: "#475569" },
  { key: "menores", label: "Menores", color: "#E11D48" },
  { key: "permisos", label: "Permisos y seguridad", color: "#9A3412" },
  { key: "varios", label: "Necesidades varias", color: "#64748B" },
];
export const CAST_COLOR = "#E2762D";
export const categoryOf = (k: ElementCategory) => ELEMENT_CATEGORIES.find((c) => c.key === k)!;

export type CharacterRole = "Protagonista" | "Principal" | "Secundario" | "Reparto" | "Figuración";
export const CHARACTER_ROLES: CharacterRole[] = ["Protagonista", "Principal", "Secundario", "Reparto", "Figuración"];
export interface CharacterItem {
  id: string; kind: "character"; order: number; name: string; role: CharacterRole; actor: string; notes: string;
  /** Contacto del actor, para la hoja de rodaje. */
  actorEmail?: string; actorPhone?: string;
  /** Fechas (AAAA-MM-DD) en las que el actor no puede rodar. */
  unavailable?: string[];
}

export type LocationStatus = "Buscando" | "Propuesta" | "Confirmada";
export const LOCATION_STATUSES: LocationStatus[] = ["Buscando", "Propuesta", "Confirmada"];
export interface LocationItem {
  id: string; kind: "location"; order: number; name: string; address: string; status: LocationStatus; contact: string; notes: string;
  /** Coordenadas "lat, lng" (o un enlace de mapas), para la luz y el mapa. */
  coords?: string;
  /** Datos prácticos para la hoja de rodaje. */
  parking?: string; hospital?: string;
  /** Fechas (AAAA-MM-DD) en las que no se puede rodar allí. */
  unavailable?: string[];
}

export const CREW_DEPARTMENTS = [
  "Dirección", "Producción", "Guion", "Fotografía", "Arte", "Vestuario", "Maquillaje y peluquería",
  "Sonido", "Montaje", "Eléctricos", "Maquinistas", "Casting", "Otros",
] as const;
export type CrewDepartment = (typeof CREW_DEPARTMENTS)[number];
export interface CrewItem { id: string; kind: "crew"; order: number; name: string; position: string; department: CrewDepartment; email: string; phone: string; confirmed: boolean }

export interface DayItem {
  id: string; kind: "day"; order: number; date: string; notes: string;
  /** Citación general y lugar. */
  callTime?: string; place?: string;
  /** Fin de jornada previsto (para el descanso entre jornadas). */
  wrapTime?: string;
  /** Citaciones propias por personaje o persona del equipo (si no, la general). */
  castCalls?: Record<string, string>;
  crewCalls?: Record<string, string>;
  /** Notas de la hoja de rodaje (seguridad, transporte, catering...). */
  sheetNotes?: string;
  /** Última hoja enviada: enlace público y fecha de envío. */
  sheetToken?: string; sheetSentAt?: string;
}

/**
 * Escenario de plan de rodaje. El plan "vivo" (días + dayId/dayOrder de cada
 * secuencia) es siempre el del escenario activo; los demás guardan una copia
 * de sus días y de qué secuencia va en cada uno.
 */
export interface ScheduleItem {
  id: string; kind: "schedule"; order: number; name: string; active: boolean;
  days: Omit<DayItem, "kind">[];
  assignments: Record<string, { dayId: string; dayOrder: number }>;
  updatedAt?: string;
}

export type SlateItem = SceneItem | CharacterItem | LocationItem | CrewItem | DayItem | ScheduleItem;
type ByKind<K extends SlateItemKind> = Extract<SlateItem, { kind: K }>;

const col = (draftId: string) => collection(db, `budgetingDrafts/${draftId}/slateItems`);

/** Lista en vivo de un tipo de elemento, ordenada por `order` (en cliente: sin índices compuestos). */
export function useSlateItems<K extends SlateItemKind>(draftId: string | undefined, kind: K): { items: ByKind<K>[]; loading: boolean } {
  const [items, setItems] = useState<ByKind<K>[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!draftId) return;
    return onSnapshot(query(col(draftId), where("kind", "==", kind)), (snap) => {
      setItems(snap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as ByKind<K>).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
      setLoading(false);
    }, () => setLoading(false));
  }, [draftId, kind]);
  return { items, loading };
}

export async function addSlateItem<K extends SlateItemKind>(draftId: string, kind: K, data: Omit<ByKind<K>, "id" | "kind" | "order">, order: number) {
  // Firestore no admite `undefined`: lo opcional que no venga se omite
  const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
  return (await addDoc(col(draftId), { ...clean, kind, order })).id;
}
export const updateSlateItem = (draftId: string, id: string, patch: Record<string, unknown>) => updateDoc(doc(col(draftId), id), patch);
export const deleteSlateItem = (draftId: string, id: string) => deleteDoc(doc(col(draftId), id));

/** Varias escrituras de una vez (p.ej. al borrar un día, devolver sus secuencias a "sin planificar"). */
export async function batchUpdate(draftId: string, updates: { id: string; patch: Record<string, unknown> }[], deletes: string[] = []) {
  const b = writeBatch(db);
  for (const u of updates) b.update(doc(col(draftId), u.id), u.patch);
  for (const id of deletes) b.delete(doc(col(draftId), id));
  await b.commit();
}

export const nextOrder = (items: { order: number }[]) => (items.length ? Math.max(...items.map((i) => i.order ?? 0)) + 1 : 1);

// ── Octavos de página ────────────────────────────────────────────────────────

/** 11 → "1 3/8"; 4 → "4/8"; 16 → "2". */
export function fmtEighths(n: number): string {
  if (!n || n < 0) return "";
  const pages = Math.floor(n / 8), rest = n % 8;
  if (!pages) return `${rest}/8`;
  return rest ? `${pages} ${rest}/8` : `${pages}`;
}

/** Acepta "1 3/8", "3/8", "1", "1.5" o "1,5". Devuelve null si no se entiende. */
export function parseEighths(raw: string): number | null {
  const s = raw.trim().replace(",", ".");
  if (!s) return 0;
  let m = s.match(/^(\d+)\s+(\d+)\/8$/);
  if (m) return Number(m[1]) * 8 + Number(m[2]);
  m = s.match(/^(\d+)\/8$/);
  if (m) return Number(m[1]);
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s) * 8);
  return null;
}

/** "INT. FARO - NOCHE": encabezado de secuencia al estilo de guion. */
export const sceneHeading = (s: Pick<SceneItem, "setting" | "time">, locationName?: string) =>
  `${s.setting}. ${(locationName || "SIN LOCALIZACIÓN").toUpperCase()} - ${s.time}`;

export const sortScenes = (a: SceneItem, b: SceneItem) =>
  (a.episode || "").localeCompare(b.episode || "", "es", { numeric: true }) || a.number.localeCompare(b.number, "es", { numeric: true }) || a.order - b.order;

/** Ficha del proyecto en vivo (para saber si es serie y sus capítulos desde cualquier sección). */
export function useDraftSlate(draftId: string | undefined) {
  const [info, setInfo] = useState<SlateInfo | null>(null);
  useEffect(() => {
    if (!draftId) return;
    return onSnapshot(doc(db, "budgetingDrafts", draftId), (snap) => setInfo(snap.exists() ? slateInfoOf(snap.data().slate) : null), () => {});
  }, [draftId]);
  return info;
}

/** Ajustes del plan de rodaje del proyecto y cómo guardarlos. */
export function usePlanSettings(draftId: string | undefined) {
  const info = useDraftSlate(draftId);
  const settings = planSettingsOf(info?.plan);
  const save = (patch: Partial<PlanSettings>) =>
    draftId ? updateDoc(doc(db, "budgetingDrafts", draftId), { "slate.plan": { ...settings, ...patch } }) : Promise.resolve();
  return { settings, save, ready: !!info };
}

/** Códigos de capítulo de una serie, en orden (101, 102… 201…). */
export const episodeCodes = (info: SlateInfo | null) =>
  info && isSeries(info.format) ? info.seasons.flatMap((s) => s.episodes.map((e) => ({ code: episodeCode(s.number, e.number), title: e.title }))) : [];

// ── Guion guardado ───────────────────────────────────────────────────────────
// Un documento por guion: "main" en largos y cortos, el código del capítulo en series.

const scriptCol = (draftId: string) => collection(db, `budgetingDrafts/${draftId}/slateScript`);

export function useScripts(draftId: string | undefined) {
  const [scripts, setScripts] = useState<Record<string, ScriptDoc>>({});
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!draftId) return;
    return onSnapshot(scriptCol(draftId), (snap) => {
      setScripts(Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as ScriptDoc])));
      setLoading(false);
    }, () => setLoading(false));
  }, [draftId]);
  return { scripts, loading };
}
export const saveScript = (draftId: string, key: string, script: ScriptDoc) =>
  setDoc(doc(scriptCol(draftId), key), { ...script, importedAt: new Date().toISOString() });
export const deleteScript = (draftId: string, key: string) => deleteDoc(doc(scriptCol(draftId), key));

// ── Del guion al desglose ────────────────────────────────────────────────────

export interface BreakdownPlan {
  newLocations: string[];
  newCharacters: { name: string; role: CharacterRole }[];
  creates: { scene: ScriptScene; location: string; characters: string[] }[];
  updates: { id: string; scene: ScriptScene; location: string; characters: string[] }[];
}

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Qué hay que crear o actualizar para que el desglose refleje el guion. Las
 * secuencias se casan por número (y capítulo); de las existentes se respetan
 * resumen, elementos, notas y día de rodaje, y los personajes se suman.
 * Los personajes nuevos reciben papel según en cuántas secuencias salen.
 */
export function planBreakdown(
  sceneList: ScriptScene[],
  existing: { scenes: SceneItem[]; characters: CharacterItem[]; locations: LocationItem[] },
  episode?: string,
): BreakdownPlan {
  const locNames = new Set(existing.locations.map((l) => norm(l.name)));
  const charNames = new Set(existing.characters.map((c) => norm(c.name)));
  const newLocations: string[] = [];
  for (const sc of sceneList) if (sc.location && !locNames.has(norm(sc.location))) { locNames.add(norm(sc.location)); newLocations.push(sc.location); }
  const count = new Map<string, number>();
  for (const sc of sceneList) for (const c of sc.characters) count.set(c, (count.get(c) || 0) + 1);
  const ranked = [...count.entries()].sort((a, b) => b[1] - a[1]);
  const roleFor = (name: string): CharacterRole => {
    const rank = ranked.findIndex(([n]) => n === name);
    const n = count.get(name) || 0;
    if (rank < 2 && n > 1) return "Protagonista";
    if (rank < 5 && n > 1) return "Principal";
    return n >= 3 ? "Secundario" : "Reparto";
  };
  const newCharacters = ranked.filter(([n]) => !charNames.has(norm(n))).map(([name]) => ({ name, role: roleFor(name) }));
  const creates: BreakdownPlan["creates"] = [];
  const updates: BreakdownPlan["updates"] = [];
  for (const sc of sceneList) {
    const match = existing.scenes.find((x) => x.number === sc.number && (x.episode || "") === (episode || ""));
    if (match) updates.push({ id: match.id, scene: sc, location: sc.location, characters: sc.characters });
    else creates.push({ scene: sc, location: sc.location, characters: sc.characters });
  }
  return { newLocations, newCharacters, creates, updates };
}

/** Aplica el plan en lotes: localizaciones y personajes nuevos, luego secuencias. */
export async function applyBreakdown(
  draftId: string, plan: BreakdownPlan,
  existing: { scenes: SceneItem[]; characters: CharacterItem[]; locations: LocationItem[] }, episode?: string,
) {
  const locId = new Map(existing.locations.map((l) => [norm(l.name), l.id]));
  const charId = new Map(existing.characters.map((c) => [norm(c.name), c.id]));
  const writes: { ref: ReturnType<typeof doc>; data?: Record<string, unknown>; patch?: Record<string, unknown> }[] = [];
  let lo = nextOrder(existing.locations), co = nextOrder(existing.characters), so = nextOrder(existing.scenes);
  for (const name of plan.newLocations) {
    const ref = doc(col(draftId)); locId.set(norm(name), ref.id);
    writes.push({ ref, data: { kind: "location", order: lo++, name, address: "", status: "Buscando", contact: "", notes: "" } });
  }
  for (const c of plan.newCharacters) {
    const ref = doc(col(draftId)); charId.set(norm(c.name), ref.id);
    writes.push({ ref, data: { kind: "character", order: co++, name: c.name, role: c.role, actor: "", notes: "" } });
  }
  const ids = (names: string[]) => names.map((n) => charId.get(norm(n))).filter((x): x is string => !!x);
  const created = new Map<string, string>();
  for (const c of plan.creates) {
    const ref = doc(col(draftId)); created.set(c.scene.number, ref.id);
    writes.push({ ref, data: {
      kind: "scene", order: so++, number: c.scene.number, ...(episode ? { episode } : {}),
      setting: c.scene.setting, locationId: locId.get(norm(c.location)) || null, time: c.scene.time, eighths: c.scene.eighths,
      summary: c.scene.summary, characterIds: ids(c.characters), dayId: null,
    } });
  }
  for (const u of plan.updates) {
    const cur = existing.scenes.find((x) => x.id === u.id)!;
    writes.push({ ref: doc(col(draftId), u.id), patch: {
      setting: u.scene.setting, time: u.scene.time, eighths: u.scene.eighths,
      locationId: locId.get(norm(u.location)) || cur.locationId,
      characterIds: [...new Set([...cur.characterIds, ...ids(u.characters)])],
      ...(cur.summary ? {} : { summary: u.scene.summary }),
    } });
  }
  for (let i = 0; i < writes.length; i += 400) {
    const b = writeBatch(db);
    for (const w of writes.slice(i, i + 400)) { if (w.data) b.set(w.ref, w.data); else b.update(w.ref, w.patch!); }
    await b.commit();
  }
  /** Id de cada secuencia creada, por número. */
  return created;
}

/** Añade un elemento a la hoja de desglose de una secuencia (sin duplicar, sin distinguir mayúsculas). */
export function addSceneElement(draftId: string, scene: SceneItem, cat: ElementCategory, text: string) {
  const v = text.trim().replace(/\s+/g, " ");
  const list = scene.elements?.[cat] || [];
  if (!v || list.some((x) => norm(x) === norm(v))) return Promise.resolve();
  return updateSlateItem(draftId, scene.id, { [`elements.${cat}`]: [...list, v] });
}
export function removeSceneElement(draftId: string, scene: SceneItem, cat: ElementCategory, text: string) {
  return updateSlateItem(draftId, scene.id, { [`elements.${cat}`]: (scene.elements?.[cat] || []).filter((x) => x !== text) });
}

// ── Colores de tira (stripboard) ─────────────────────────────────────────────
const STRIP: Record<string, { bg: string; band: string }> = {
  "INT-DÍA": { bg: "#FFFFFF", band: "#CBD5E1" },
  "EXT-DÍA": { bg: "#FFF6E8", band: "#F3B562" },
  "INT-NOCHE": { bg: "#ECEFF7", band: "#7C8DB5" },
  "EXT-NOCHE": { bg: "#DFE5F2", band: "#4A5B86" },
  "OTRO": { bg: "#FDEBDD", band: "#E2762D" },
};
export const stripColor = (s: Pick<SceneItem, "setting" | "time">) => {
  const where = s.setting === "EXT" ? "EXT" : "INT";
  const when = s.time === "DÍA" || s.time === "NOCHE" ? s.time : null;
  return when ? STRIP[`${where}-${when}`] : STRIP.OTRO;
};
export const sceneCode = (s: Pick<SceneItem, "episode" | "number">) => `${s.episode ? `${s.episode}/` : ""}${s.number}`;
