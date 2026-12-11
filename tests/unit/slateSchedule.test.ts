import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/firebase", () => ({ db: {} }));
import { doodColumns, doodRow, numberCast, planDays } from "@/lib/slate/schedule";
import type { CharacterItem, DayItem, SceneItem } from "@/lib/slate/production";

const day = (id: string, order: number, date: string): DayItem => ({ id, kind: "day", order, date, notes: "" });
const scene = (id: string, dayId: string | null, chars: string[], dayOrder = 0): SceneItem => ({
  id, kind: "scene", order: 0, number: id, setting: "INT", locationId: null, time: "DÍA", eighths: 8, summary: "", characterIds: chars, dayId, dayOrder,
});
const ch = (id: string, role: CharacterItem["role"], order: number): CharacterItem => ({ id, kind: "character", order, name: id, role, actor: "", notes: "" });

describe("DOOD", () => {
  // Viernes 15, lunes 18 y martes 19: sábado y domingo quedan como descanso
  const days = [day("d1", 1, "2027-01-15"), day("d2", 2, "2027-01-18"), day("d3", 3, "2027-01-19")];
  const scenes = [scene("1", "d1", ["a"]), scene("2", "d2", ["b"]), scene("3", "d3", ["a", "b"])];
  const plan = planDays({ days, scenes, characters: [], locations: [] });
  const cols = doodColumns(plan);

  it("pone los días sin rodaje entre medias como descanso", () => {
    expect(cols.map((c) => c.dayIndex)).toEqual([0, null, null, 1, 2]);
  });
  it("marca empieza, espera y termina", () => {
    const a = doodRow("a", cols, (i) => plan[i].scenes.some((s) => s.characterIds.includes("a")))!;
    expect(a.codes).toEqual(["SW", "rest", "rest", "H", "WF"]);
    expect([a.worked, a.hold]).toEqual([2, 1]);
  });
  it("un solo día es SWF y sin esperas si no se piden", () => {
    const b = doodRow("b", cols, (i) => plan[i].scenes.some((s) => s.characterIds.includes("b")), false)!;
    expect(b.codes).toEqual(["", "rest", "rest", "SW", "WF"]);
    const one = doodRow("x", cols, (i) => i === 1)!;
    expect(one.codes[3]).toBe("SWF");
  });
  it("sin fechas usa solo los días de rodaje", () => {
    const p = planDays({ days: [day("d1", 1, ""), day("d2", 2, "")], scenes: [], characters: [], locations: [] });
    expect(doodColumns(p).map((c) => c.dayIndex)).toEqual([0, 1]);
  });
});

describe("reparto numerado", () => {
  it("ordena por tipo de papel y luego por secuencias, y deja fuera a quien no sale", () => {
    const chars = [ch("sec", "Secundario", 1), ch("pro", "Protagonista", 2), ch("sec2", "Secundario", 3), ch("nadie", "Principal", 4)];
    const sc = [scene("1", null, ["sec", "pro", "sec2"]), scene("2", null, ["sec2"])];
    expect(numberCast(chars, sc).map((c) => [c.id, c.number])).toEqual([["pro", 1], ["sec2", 2], ["sec", 3]]);
  });
});
