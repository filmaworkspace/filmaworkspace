// ─── Comprobaciones del plan de rodaje ───────────────────────────────────────
// Ajustes del plan (festivos, páginas por día, descanso entre jornadas, zona
// horaria y punto de referencia para la luz) y los avisos que salen de
// cruzarlos con los días, las secuencias y la disponibilidad del reparto y
// las localizaciones. Funciones puras: las usan el plan, la disponibilidad y
// las órdenes de rodaje.

import type { CharacterItem, DayItem, LocationItem, SceneItem } from "./production";
import { sceneCode } from "./production";
import { localInstant, parseCoords, sunTimes, type Coords } from "./sun";

export interface PlanSettings {
  /** Días sin rodaje (festivos, descansos), AAAA-MM-DD. */
  holidays: string[];
  /** Máximo de páginas por día, en octavos (0 = sin límite). */
  maxEighths: number;
  /** Descanso mínimo entre el fin de una jornada y la citación de la siguiente, en horas (0 = no se comprueba). */
  minRestHours: number;
  timeZone: string;
  /** Punto de referencia para la luz cuando la localización no tiene coordenadas. */
  coords: string;
}

export const defaultPlanSettings = (): PlanSettings => ({ holidays: [], maxEighths: 40, minRestHours: 12, timeZone: "Europe/Madrid", coords: "40.4168, -3.7038" });

export const planSettingsOf = (raw: Partial<PlanSettings> | null | undefined): PlanSettings => ({ ...defaultPlanSettings(), ...(raw || {}) });

export interface PlanInput { days: DayItem[]; scenes: SceneItem[]; characters: CharacterItem[]; locations: LocationItem[] }

export type WarningKind = "cast" | "location" | "holiday" | "pages" | "rest" | "date" | "light";

export interface PlanWarning {
  kind: WarningKind;
  dayId: string;
  /** Secuencias afectadas, si las hay. */
  sceneIds: string[];
  text: string;
}

const shortDate = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  return isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).format(d);
};
const codes = (list: SceneItem[]) => list.map(sceneCode).join(", ");

/** Secuencias de un día, en su orden. */
export const scenesOfDay = (scenes: SceneItem[], dayId: string) =>
  scenes.filter((s) => s.dayId === dayId).sort((a, b) => (a.dayOrder ?? 0) - (b.dayOrder ?? 0));

/** Punto que manda en la luz de un día: la primera localización con coordenadas, o el de referencia. */
export function dayCoords(dayScenes: SceneItem[], locations: LocationItem[], settings: PlanSettings): Coords | null {
  for (const s of dayScenes) {
    const c = parseCoords(locations.find((l) => l.id === s.locationId)?.coords);
    if (c) return c;
  }
  return parseCoords(settings.coords);
}

/** Días ordenados con su número (Día 1, Día 2...). */
export const orderedDays = (days: DayItem[]) => [...days].sort((a, b) => a.order - b.order);

export function planWarnings(input: PlanInput, settings: PlanSettings): PlanWarning[] {
  const out: PlanWarning[] = [];
  const days = orderedDays(input.days);
  const holidays = new Set(settings.holidays);
  const seenDates = new Map<string, number>();

  days.forEach((day, i) => {
    const list = scenesOfDay(input.scenes, day.id);
    const n = i + 1;

    if (day.date) {
      if (seenDates.has(day.date)) out.push({ kind: "date", dayId: day.id, sceneIds: [], text: `El día ${n} tiene la misma fecha que el día ${seenDates.get(day.date)}` });
      else seenDates.set(day.date, n);
      if (holidays.has(day.date)) out.push({ kind: "holiday", dayId: day.id, sceneIds: [], text: `El día ${n} cae en un día marcado como festivo o descanso (${shortDate(day.date)})` });

      // Reparto que no está disponible ese día
      const byChar = new Map<string, SceneItem[]>();
      for (const s of list) for (const cid of s.characterIds) {
        const c = input.characters.find((x) => x.id === cid);
        if (c?.unavailable?.includes(day.date)) byChar.set(cid, [...(byChar.get(cid) || []), s]);
      }
      for (const [cid, sc] of byChar) {
        const c = input.characters.find((x) => x.id === cid)!;
        const who = c.actor ? `${c.actor} (${c.name})` : c.name;
        out.push({ kind: "cast", dayId: day.id, sceneIds: sc.map((s) => s.id), text: `${who} no está disponible el ${shortDate(day.date)} · sec. ${codes(sc)}` });
      }

      // Localizaciones que no se pueden usar ese día
      const byLoc = new Map<string, SceneItem[]>();
      for (const s of list) {
        const l = input.locations.find((x) => x.id === s.locationId);
        if (l?.unavailable?.includes(day.date)) byLoc.set(l.id, [...(byLoc.get(l.id) || []), s]);
      }
      for (const [lid, sc] of byLoc) {
        const l = input.locations.find((x) => x.id === lid)!;
        out.push({ kind: "location", dayId: day.id, sceneIds: sc.map((s) => s.id), text: `${l.name} no está disponible el ${shortDate(day.date)} · sec. ${codes(sc)}` });
      }

      // Luz: amaneceres exteriores con la citación ya de día, noches exteriores terminando antes de oscurecer
      const c = dayCoords(list, input.locations, settings);
      if (c) {
        const sun = sunTimes(day.date, c);
        const call = day.callTime ? localInstant(day.date, day.callTime, settings.timeZone) : null;
        const wrap = day.wrapTime ? localInstant(day.date, day.wrapTime, settings.timeZone) : null;
        const ext = (s: SceneItem) => s.setting !== "INT";
        const dawnScenes = list.filter((s) => ext(s) && s.time === "AMANECER");
        if (call && sun.sunrise && dawnScenes.length && call.getTime() > sun.sunrise.getTime() - 30 * 60000) {
          out.push({ kind: "light", dayId: day.id, sceneIds: dawnScenes.map((s) => s.id), text: `Amanecer en exterior (sec. ${codes(dawnScenes)}) con la citación a menos de 30 min de la salida del sol` });
        }
        const nightScenes = list.filter((s) => ext(s) && s.time === "NOCHE");
        // Una hora de fin anterior a la citación es de madrugada del día siguiente: ya es de noche.
        const wrapReal = wrap && call && wrap.getTime() <= call.getTime() ? new Date(wrap.getTime() + 86400000) : wrap;
        if (wrapReal && sun.dusk && nightScenes.length && wrapReal.getTime() < sun.dusk.getTime()) {
          out.push({ kind: "light", dayId: day.id, sceneIds: nightScenes.map((s) => s.id), text: `Noche en exterior (sec. ${codes(nightScenes)}) y la jornada acaba antes de que oscurezca` });
        }
      }
    }

    if (settings.maxEighths > 0) {
      const eighths = list.reduce((sum, s) => sum + (s.eighths || 0), 0);
      if (eighths > settings.maxEighths) {
        const pages = (x: number) => (x / 8).toLocaleString("es-ES", { maximumFractionDigits: 1 });
        out.push({ kind: "pages", dayId: day.id, sceneIds: [], text: `El día ${n} tiene ${pages(eighths)} páginas (máximo ${pages(settings.maxEighths)})` });
      }
    }
  });

  // Descanso entre jornadas consecutivas (por fecha)
  if (settings.minRestHours > 0) {
    const dated = days.filter((d) => d.date).sort((a, b) => a.date.localeCompare(b.date));
    for (let k = 1; k < dated.length; k++) {
      const prev = dated[k - 1], next = dated[k];
      if (!prev.wrapTime || !next.callTime) continue;
      const prevCall = prev.callTime ? localInstant(prev.date, prev.callTime, settings.timeZone) : null;
      let wrap = localInstant(prev.date, prev.wrapTime, settings.timeZone);
      if (wrap && prevCall && wrap.getTime() <= prevCall.getTime()) wrap = new Date(wrap.getTime() + 86400000);
      const call = localInstant(next.date, next.callTime, settings.timeZone);
      if (!wrap || !call) continue;
      const rest = (call.getTime() - wrap.getTime()) / 3600000;
      if (rest >= 0 && rest < settings.minRestHours) {
        const nPrev = days.indexOf(prev) + 1, nNext = days.indexOf(next) + 1;
        out.push({ kind: "rest", dayId: next.id, sceneIds: [], text: `Solo ${rest.toLocaleString("es-ES", { maximumFractionDigits: 1 })} h de descanso entre el día ${nPrev} y el día ${nNext} (mínimo ${settings.minRestHours} h)` });
      }
    }
  }
  return out;
}

/** Citación de un personaje o de una persona del equipo en un día (la propia o la general). */
export const castCall = (day: DayItem, characterId: string) => day.castCalls?.[characterId] || day.callTime || "";
export const crewCall = (day: DayItem, crewId: string) => day.crewCalls?.[crewId] || day.callTime || "";
