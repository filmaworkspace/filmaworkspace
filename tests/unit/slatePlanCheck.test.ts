import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/firebase", () => ({ db: {} }));
import { fmtClock, localInstant, parseCoords, sunTimes } from "@/lib/slate/sun";
import { defaultPlanSettings, planWarnings } from "@/lib/slate/planCheck";
import type { CharacterItem, DayItem, LocationItem, SceneItem } from "@/lib/slate/production";

const MADRID = { lat: 40.4168, lng: -3.7038 };
const day = (id: string, order: number, date: string, extra: Partial<DayItem> = {}): DayItem => ({ id, kind: "day", order, date, notes: "", ...extra });
const scene = (id: string, dayId: string, extra: Partial<SceneItem> = {}): SceneItem => ({
  id, kind: "scene", order: 0, number: id, setting: "INT", locationId: null, time: "DÍA", eighths: 8, summary: "", characterIds: [], dayId, dayOrder: 0, ...extra,
});
const ch = (id: string, extra: Partial<CharacterItem> = {}): CharacterItem => ({ id, kind: "character", order: 0, name: id.toUpperCase(), role: "Principal", actor: "", notes: "", ...extra });
const loc = (id: string, extra: Partial<LocationItem> = {}): LocationItem => ({ id, kind: "location", order: 0, name: id.toUpperCase(), address: "", status: "Confirmada", contact: "", notes: "", ...extra });

describe("luz", () => {
  it("salida y puesta del sol en Madrid en el solsticio de verano", () => {
    const s = sunTimes("2026-06-21", MADRID);
    expect(fmtClock(s.sunrise)).toMatch(/^06:4[3-6]$/);
    expect(fmtClock(s.sunset)).toMatch(/^21:4[6-9]$/);
  });
  it("y en invierno (hora de invierno)", () => {
    const s = sunTimes("2026-12-21", MADRID);
    expect(fmtClock(s.sunrise)).toMatch(/^08:3[2-5]$/);
    expect(fmtClock(s.sunset)).toMatch(/^17:5[0-3]$/);
  });
  it("lee coordenadas escritas y enlaces de mapas", () => {
    expect(parseCoords("40.4168, -3.7038")).toEqual(MADRID);
    expect(parseCoords("https://www.google.com/maps/place/X/@43.3623,-8.4115,15z")).toEqual({ lat: 43.3623, lng: -8.4115 });
    expect(parseCoords("https://maps.google.com/?q=28.1,-15.4")).toEqual({ lat: 28.1, lng: -15.4 });
    expect(parseCoords("Calle Mayor 1")).toBeNull();
  });
  it("convierte una hora local a instante con el horario de verano", () => {
    expect(localInstant("2026-07-01", "08:00")?.toISOString()).toBe("2026-07-01T06:00:00.000Z");
    expect(localInstant("2026-01-15", "8:30")?.toISOString()).toBe("2026-01-15T07:30:00.000Z");
  });
});

describe("avisos del plan", () => {
  const settings = { ...defaultPlanSettings(), holidays: ["2026-05-01"] };

  it("avisa de actor y localización no disponibles, festivo y fecha repetida", () => {
    const days = [day("d1", 1, "2026-04-30"), day("d2", 2, "2026-05-01"), day("d3", 3, "2026-04-30")];
    const scenes = [scene("1", "d1", { characterIds: ["a"], locationId: "faro" }), scene("2", "d2")];
    const w = planWarnings({ days, scenes, characters: [ch("a", { actor: "Ana", unavailable: ["2026-04-30"] })], locations: [loc("faro", { unavailable: ["2026-04-30"] })] }, settings);
    expect(w.map((x) => x.kind).sort()).toEqual(["cast", "date", "holiday", "location"]);
    expect(w.find((x) => x.kind === "cast")?.text).toContain("Ana (A)");
    expect(w.find((x) => x.kind === "cast")?.sceneIds).toEqual(["1"]);
  });

  it("avisa de demasiadas páginas en un día", () => {
    const scenes = Array.from({ length: 6 }, (_, i) => scene(String(i), "d1", { eighths: 8 }));
    const w = planWarnings({ days: [day("d1", 1, "")], scenes, characters: [], locations: [] }, settings);
    expect(w).toHaveLength(1);
    expect(w[0].kind).toBe("pages");
  });

  it("avisa de poco descanso entre jornadas, también si se acaba de madrugada", () => {
    const days = [day("d1", 1, "2026-03-02", { callTime: "14:00", wrapTime: "02:00" }), day("d2", 2, "2026-03-03", { callTime: "08:00" })];
    const w = planWarnings({ days, scenes: [], characters: [], locations: [] }, settings);
    expect(w).toHaveLength(1);
    expect(w[0].kind).toBe("rest");
    expect(w[0].text).toContain("Solo 6 h");
  });

  it("avisa de un amanecer exterior con la citación ya de día", () => {
    const days = [day("d1", 1, "2026-06-21", { callTime: "07:30" })];
    const scenes = [scene("1", "d1", { setting: "EXT", time: "AMANECER" })];
    expect(planWarnings({ days, scenes, characters: [], locations: [] }, settings).map((x) => x.kind)).toEqual(["light"]);
    days[0].callTime = "05:00";
    expect(planWarnings({ days, scenes, characters: [], locations: [] }, settings)).toHaveLength(0);
  });
});
