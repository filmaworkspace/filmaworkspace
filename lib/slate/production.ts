// ─── Producción en Slate ─────────────────────────────────────────────────────
// Secuencias (desglose), personajes, localizaciones, equipo y días de rodaje
// de un proyecto. Todo vive en una sola subcolección `slateItems` del
// borrador, con un campo `kind`, para que las reglas y el .slate sean simples.
// Cada sección es independiente: mover una secuencia de día no toca el
// presupuesto ni nada más.

import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, query, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { episodeCode, isSeries, slateInfoOf, type SlateInfo } from "@/lib/slate";

export type SlateItemKind = "scene" | "character" | "location" | "crew" | "day";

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
}

export type CharacterRole = "Protagonista" | "Principal" | "Secundario" | "Reparto" | "Figuración";
export const CHARACTER_ROLES: CharacterRole[] = ["Protagonista", "Principal", "Secundario", "Reparto", "Figuración"];
export interface CharacterItem { id: string; kind: "character"; order: number; name: string; role: CharacterRole; actor: string; notes: string }

export type LocationStatus = "Buscando" | "Propuesta" | "Confirmada";
export const LOCATION_STATUSES: LocationStatus[] = ["Buscando", "Propuesta", "Confirmada"];
export interface LocationItem { id: string; kind: "location"; order: number; name: string; address: string; status: LocationStatus; contact: string; notes: string }

export const CREW_DEPARTMENTS = [
  "Dirección", "Producción", "Guion", "Fotografía", "Arte", "Vestuario", "Maquillaje y peluquería",
  "Sonido", "Montaje", "Eléctricos", "Maquinistas", "Casting", "Otros",
] as const;
export type CrewDepartment = (typeof CREW_DEPARTMENTS)[number];
export interface CrewItem { id: string; kind: "crew"; order: number; name: string; position: string; department: CrewDepartment; email: string; phone: string; confirmed: boolean }

export interface DayItem { id: string; kind: "day"; order: number; date: string; notes: string; callTime?: string; place?: string }

export type SlateItem = SceneItem | CharacterItem | LocationItem | CrewItem | DayItem;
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

/** Códigos de capítulo de una serie, en orden (101, 102… 201…). */
export const episodeCodes = (info: SlateInfo | null) =>
  info && isSeries(info.format) ? info.seasons.flatMap((s) => s.episodes.map((e) => ({ code: episodeCode(s.number, e.number), title: e.title }))) : [];
