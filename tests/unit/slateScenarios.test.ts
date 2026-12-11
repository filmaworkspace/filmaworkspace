import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/firebase", () => ({ db: {} }));
import { planSummary, snapshotPlan, switchWrites } from "@/lib/slate/scenarios";
import type { DayItem, SceneItem } from "@/lib/slate/production";

const day = (id: string, order: number, date = ""): DayItem => ({ id, kind: "day", order, date, notes: "" });
const scene = (id: string, dayId: string | null, dayOrder?: number) =>
  ({ id, kind: "scene", order: 1, number: id, setting: "INT", locationId: null, time: "DÍA", eighths: 8, summary: "", characterIds: [], dayId, dayOrder }) as unknown as SceneItem;

describe("escenarios de plan", () => {
  it("snapshotPlan guarda días ordenados y solo asignaciones a días existentes", () => {
    const snap = snapshotPlan([day("b", 2, "2027-03-02"), day("a", 1, "2027-03-01")], [scene("1", "a", 0), scene("2", "x", 0), scene("3", null)]);
    expect(snap.days.map((d) => d.id)).toEqual(["a", "b"]);
    expect(snap.assignments).toEqual({ 1: { dayId: "a", dayOrder: 0 } });
    expect(planSummary(snap)).toEqual({ days: 2, scenes: 1, from: "2027-03-01", to: "2027-03-02" });
  });

  it("switchWrites borra días que sobran, crea los del destino y mueve secuencias", () => {
    const live = { days: [day("a", 1), day("b", 2)], scenes: [scene("1", "a", 0), scene("2", "b", 0), scene("3", null)] };
    const w = switchWrites(live, {
      days: [{ id: "a", order: 1, date: "", notes: "" }, { id: "c", order: 2, date: "2027-01-01", notes: "" }],
      assignments: { 2: { dayId: "c", dayOrder: 0 }, 3: { dayId: "a", dayOrder: 1 } },
    });
    expect(w.deleteDays).toEqual(["b"]);
    expect(w.setDays.map((d) => d.id)).toEqual(["a", "c"]);
    expect(w.setDays[1].data.kind).toBe("day");
    expect(w.sceneUpdates).toEqual([
      { id: "1", patch: { dayId: null, dayOrder: null } },
      { id: "2", patch: { dayId: "c", dayOrder: 0 } },
      { id: "3", patch: { dayId: "a", dayOrder: 1 } },
    ]);
  });

  it("un plan vacío deja todo sin planificar", () => {
    const w = switchWrites({ days: [day("a", 1)], scenes: [scene("1", "a", 0)] }, { days: [], assignments: {} });
    expect(w.deleteDays).toEqual(["a"]);
    expect(w.sceneUpdates).toEqual([{ id: "1", patch: { dayId: null, dayOrder: null } }]);
  });
});
