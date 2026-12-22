import { describe, expect, it } from "vitest";
import { DEFAULT_HOURS, hhmm, parseHours, periodTotal, weeksIn, workedMinutes, isoWeek, monthsIn, type HoursForm } from "@/lib/horarioHours";

const f = (date: string, entrada: string | null, salida: string | null, comida: number | null, extra: Partial<HoursForm> = {}): HoursForm =>
  ({ recipientUid: "a", recipientName: "Sara", date, entrada, salida, comida, submittedAt: 1, ...extra });

describe("horas del control horario", () => {
  it("formatea y lee horas", () => {
    expect(hhmm(585)).toBe("9:45");
    expect(hhmm(90, true)).toBe("+1:30");
    expect(hhmm(-45, true)).toBe("-0:45");
    expect(hhmm(0, true)).toBe("0:00");
    expect(parseHours("9")).toBe(540);
    expect(parseHours("8,5")).toBe(510);
    expect(parseHours("9:30")).toBe(570);
  });

  it("calcula horas trabajadas, también pasada la medianoche", () => {
    expect(workedMinutes({ entrada: "07:00", salida: "19:00", comida: 60 })).toBe(660);
    expect(workedMinutes({ entrada: "18:00", salida: "02:00", comida: 30 })).toBe(450);
    expect(workedMinutes({ entrada: null, salida: null, comida: null })).toBe(0);
  });

  it("compara la semana con 45 h y descuenta ausencias de día completo", () => {
    // Semana del lunes 7 al domingo 13 de diciembre de 2026
    const forms = [
      f("2026-12-07", "08:00", "18:00", 60),
      f("2026-12-08", "08:00", "19:00", 60),
      f("2026-12-09", "08:00", "18:00", 60),
      f("2026-12-10", null, null, null, { ausencia: { grupo: "descanso", tipo: "vacaciones", label: "Vacaciones", parcial: false } }),
      f("2026-12-11", "08:00", "17:00", 60),
      f("2026-12-12", "08:00", "12:00", 0), // sábado
    ];
    const r = periodTotal("a", "Sara", forms, "2026-12-07", "2026-12-13", DEFAULT_HOURS);
    expect(r.days).toBe(5);
    expect(r.absences).toBe(1);
    expect(r.worked).toBe((9 + 10 + 9 + 8 + 4) * 60);
    expect(r.reference).toBe(4 * 9 * 60);
    expect(r.diff).toBe(4 * 60);
  });

  it("los festivos no trabajados restan jornada; los trabajados no", () => {
    const forms = [f("2026-12-07", "08:00", "18:00", 60), f("2026-12-08", "08:00", "18:00", 60)];
    const fest = { "2026-12-08": {}, "2026-12-09": {} };
    const r = periodTotal("a", "Sara", forms, "2026-12-07", "2026-12-13", DEFAULT_HOURS, fest);
    // 8 trabajado (tiene horas), 9 no trabajado → referencia 4 días
    expect(r.reference).toBe(4 * 9 * 60);
    const r2 = periodTotal("a", "Sara", forms, "2026-12-07", "2026-12-13", DEFAULT_HOURS, { "2026-12-08": { a: "no_trabajado" } });
    expect(r2.reference).toBe(4 * 9 * 60);
  });

  it("parte semanas y meses", () => {
    expect(weeksIn("2026-12-01", "2026-12-31").map((w) => [w.from, w.to])).toEqual([
      ["2026-12-01", "2026-12-06"], ["2026-12-07", "2026-12-13"], ["2026-12-14", "2026-12-20"], ["2026-12-21", "2026-12-27"], ["2026-12-28", "2026-12-31"],
    ]);
    expect(isoWeek("2026-12-07")).toBe(50);
    expect(monthsIn("2026-11-30", "2026-12-06").map((m) => m.key)).toEqual(["2026-11", "2026-12"]);
  });
});
