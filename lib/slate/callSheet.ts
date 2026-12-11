// ─── Hoja de rodaje ──────────────────────────────────────────────────────────
// Todo lo que lleva la hoja de un día, montado a partir del plan: horarios,
// luz, secuencias, reparto y equipo con su citación, localizaciones, lo que
// hay que tener preparado y el avance del día siguiente. El mismo objeto sirve
// para la pantalla, el PDF, el email y el enlace que se abre en el móvil (se
// guarda tal cual al enviar, así lo enviado no cambia aunque se toque el plan).

import { CREW_DEPARTMENTS, ELEMENT_CATEGORIES, fmtEighths, sceneCode, type CharacterItem, type CrewItem, type DayItem, type LocationItem, type SceneItem } from "./production";
import { numberCast } from "./schedule";
import { castCall, crewCall, dayCoords, orderedDays, planWarnings, scenesOfDay, type PlanSettings } from "./planCheck";
import { fmtClock, parseCoords, sunTimes } from "./sun";

export interface CallSheet {
  project: string;
  dayNumber: number;
  totalDays: number;
  date: string;
  callTime: string;
  wrapTime: string;
  place: string;
  timeZone: string;
  sun: { dawn: string; sunrise: string; sunset: string; dusk: string } | null;
  scenes: { id: string; code: string; setting: string; location: string; time: string; pages: string; cast: number[]; summary: string; storyDay: string }[];
  pages: string;
  cast: { id: string; number: number | null; name: string; actor: string; call: string; phone: string; email: string }[];
  crew: { id: string; name: string; position: string; department: string; call: string; phone: string; email: string }[];
  locations: { id: string; name: string; address: string; mapUrl: string; parking: string; hospital: string; contact: string }[];
  needs: { label: string; color: string; items: string[] }[];
  notes: string;
  warnings: string[];
  next: { dayNumber: number; date: string; scenes: { code: string; heading: string; pages: string }[] } | null;
}

export interface CallSheetInput {
  project: string;
  dayId: string;
  days: DayItem[]; scenes: SceneItem[]; characters: CharacterItem[]; locations: LocationItem[]; crew: CrewItem[];
  settings: PlanSettings;
}

/** Enlace para abrir una localización en el mapa (coordenadas si las hay, si no la dirección). */
export function mapUrl(l: Pick<LocationItem, "coords" | "address" | "name">) {
  const c = parseCoords(l.coords);
  const q = c ? `${c.lat},${c.lng}` : l.address?.trim() ? l.address : "";
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : "";
}

export function buildCallSheet(i: CallSheetInput): CallSheet | null {
  const days = orderedDays(i.days);
  const at = days.findIndex((d) => d.id === i.dayId);
  if (at < 0) return null;
  const day = days[at];
  const list = scenesOfDay(i.scenes, day.id);
  const castNo = new Map(numberCast(i.characters, i.scenes).map((c) => [c.id, c.number]));
  const locName = (id: string | null) => i.locations.find((l) => l.id === id)?.name || "Sin localización";

  const coords = day.date ? dayCoords(list, i.locations, i.settings) : null;
  const sun = coords ? sunTimes(day.date, coords) : null;
  const tz = i.settings.timeZone;

  const castIds = [...new Set(list.flatMap((s) => s.characterIds))];
  const cast = castIds
    .map((id) => i.characters.find((c) => c.id === id))
    .filter((c): c is CharacterItem => !!c)
    .map((c) => ({ id: c.id, number: castNo.get(c.id) ?? null, name: c.name, actor: c.actor || "", call: castCall(day, c.id), phone: c.actorPhone || "", email: c.actorEmail || "" }))
    .sort((a, b) => (a.number ?? 999) - (b.number ?? 999) || a.name.localeCompare(b.name));

  const deptRank = (d: string) => { const k = (CREW_DEPARTMENTS as readonly string[]).indexOf(d); return k < 0 ? 99 : k; };
  const crew = [...i.crew]
    .sort((a, b) => deptRank(a.department) - deptRank(b.department) || a.order - b.order)
    .map((c) => ({ id: c.id, name: c.name, position: c.position || "", department: c.department, call: crewCall(day, c.id), phone: c.phone || "", email: c.email || "" }));

  const locIds = [...new Set(list.map((s) => s.locationId).filter((x): x is string => !!x))];
  const locations = locIds.map((id) => i.locations.find((l) => l.id === id)).filter((l): l is LocationItem => !!l)
    .map((l) => ({ id: l.id, name: l.name, address: l.address || "", mapUrl: mapUrl(l), parking: l.parking || "", hospital: l.hospital || "", contact: l.contact || "" }));

  const needs = ELEMENT_CATEGORIES.map((cat) => ({
    label: cat.label, color: cat.color,
    items: [...new Set(list.flatMap((s) => s.elements?.[cat.key] || []))],
  })).filter((n) => n.items.length);

  const nextDay = days[at + 1];
  const next = nextDay ? {
    dayNumber: at + 2, date: nextDay.date,
    scenes: scenesOfDay(i.scenes, nextDay.id).map((s) => ({ code: sceneCode(s), heading: `${s.setting}. ${locName(s.locationId)} · ${s.time}`, pages: fmtEighths(s.eighths) })),
  } : null;

  return {
    project: i.project, dayNumber: at + 1, totalDays: days.length, date: day.date,
    callTime: day.callTime || "", wrapTime: day.wrapTime || "", place: day.place || "", timeZone: tz,
    sun: sun?.sunrise ? { dawn: fmtClock(sun.dawn, tz), sunrise: fmtClock(sun.sunrise, tz), sunset: fmtClock(sun.sunset, tz), dusk: fmtClock(sun.dusk, tz) } : null,
    scenes: list.map((s) => ({
      id: s.id, code: sceneCode(s), setting: s.setting, location: locName(s.locationId), time: s.time, pages: fmtEighths(s.eighths),
      cast: s.characterIds.map((id) => castNo.get(id)).filter((n): n is number => !!n).sort((a, b) => a - b), summary: s.summary || "", storyDay: s.storyDay || "",
    })),
    pages: fmtEighths(list.reduce((n, s) => n + (s.eighths || 0), 0)) || "0",
    cast, crew, locations, needs,
    notes: day.sheetNotes || "",
    warnings: planWarnings({ days: i.days, scenes: i.scenes, characters: i.characters, locations: i.locations }, i.settings).filter((w) => w.dayId === day.id).map((w) => w.text),
    next,
  };
}

/** Fecha larga en español: "martes, 14 de abril de 2026". */
export const longDate = (iso: string) => {
  if (!iso) return "";
  const d = new Date(`${iso}T12:00:00Z`);
  return isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
};

/** Destinatarios posibles de la hoja: reparto del día con email y todo el equipo con email. */
export function sheetRecipients(sheet: CallSheet) {
  return [
    ...sheet.cast.map((c) => ({ id: c.id, kind: "cast" as const, name: c.actor || c.name, role: c.actor ? c.name : "Reparto", email: c.email, call: c.call })),
    ...sheet.crew.map((c) => ({ id: c.id, kind: "crew" as const, name: c.name, role: c.position || c.department, email: c.email, call: c.call })),
  ];
}
export type SheetRecipient = ReturnType<typeof sheetRecipients>[number];
