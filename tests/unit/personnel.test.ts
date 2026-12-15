import { describe, expect, it } from "vitest";
import {
  PARAMS_2026, buildSendPlan, computeRow, defaultHeader, emptyRow, importPersonnelSheets, compareWithApproved, slimResults, totalsOf,
  DEFAULT_DESTINATIONS, type PersonnelParams, type PersonnelRow, type RateType,
} from "@/lib/slate/personnel";

/** Transcripción literal de las fórmulas de la hoja «Personal» (columnas U..AL). */
function excel(i: { D: "General" | "Artista"; E: number; F: "Día" | "Semana" | "Mes" | "T/A"; G: number; H: number; I: number; J: number; K?: number; L?: number; M?: number; N?: number; O?: number; P?: number; Q?: number; R?: number; S?: number; T?: number; Yzero?: boolean }) {
  const P = PARAMS_2026;
  const B8 = 0.236 + 0.0075 + 0.067 + 0.002 + 0.006 + 0.015;
  const B10 = 0.236 + 0.067 + 0.002 + 0.006 + 0.015;
  const n = (x?: number) => x || 0;
  const U = i.G * i.H, V = i.G * i.I, W = i.G * i.J, X = U + V + W;
  const Y = i.Yzero ? 0 : n(i.L) * n(i.M);
  const AA = n(i.N) * P.dietaCompleta + n(i.O) * P.mediaDieta;
  const AB = n(i.P) * P.comida, AC = n(i.Q) * P.comida;
  const coche = i.T ? i.T : P.cocheSemana;
  const AD = n(i.R) * P.km + n(i.S) * coche;
  const AE = i.F === "T/A" ? n(i.K) * 30 : (i.H + i.I + i.J) * (i.F === "Día" ? 1 : i.F === "Semana" ? 7 : i.F === "Mes" ? 30 : 0);
  const AF = X + n(i.N) * Math.max(0, P.dietaCompleta - P.exentoDieta) + n(i.O) * Math.max(0, P.mediaDieta - P.exentoMediaDieta) + n(i.R) * Math.max(0, P.km - P.exentoKm) + (AB + AC) + n(i.S) * coche;
  const min = P.baseMinDaily[i.E - 1];
  const match = (d: number) => { let m = 340; for (const b of P.artistMax) if (d >= b.from) m = b.max; return m; };
  const AG = AE === 0 ? 0 : i.D === "Artista"
    ? Math.min(AE * Math.max(min, Math.min(AF / AE, match(AF / AE))), P.baseMaxMonthly * Math.max(1, AE / 30))
    : Math.min(Math.max(AF, min * AE), (P.baseMaxMonthly / 30) * AE);
  const AH = AG * B8 + Y * B10 + (AE > 0 && AE < 30 ? P.shortContract : 0);
  const AI = X === 0 ? 0 : ((AH - Y * B10) * U) / X;
  const AJ = X === 0 ? AH : ((AH - Y * B10) * V) / X + Y * B10;
  const AK = X === 0 ? 0 : ((AH - Y * B10) * W) / X;
  const AL = X + Y + AH + AA + AB + AC + AD;
  return { X, Y, AA, AB, AC, AD, AE, AG, AH, AI, AJ, AK, AL };
}

const ctx = (params: PersonnelParams[] = [PARAMS_2026]) => ({ header: defaultHeader(2026), params, values: { SEMANAS_RODAJE: 6, SEM_PREP: 4 } });
const RT: Record<string, RateType> = { "Día": "dia", Semana: "semana", Mes: "mes", "T/A": "ta" };
const s = (x?: number) => (x === undefined ? "" : String(x));

describe("Mesa de personal: igual que el Excel", () => {
  const cases: Parameters<typeof excel>[0][] = [
    { D: "General", E: 1, F: "Semana", G: 1500, H: 4, I: 6, J: 1 },
    { D: "General", E: 3, F: "Semana", G: 300, H: 0, I: 3, J: 0 },
    { D: "General", E: 7, F: "Día", G: 120, H: 0, I: 12, J: 0 },
    { D: "General", E: 1, F: "Mes", G: 9000, H: 1, I: 2, J: 1 },
    { D: "General", E: 2, F: "Semana", G: 800, H: 2, I: 6, J: 0, L: 20, M: 25, N: 10, O: 4, P: 8, Q: 3, R: 400, S: 6 },
    { D: "General", E: 4, F: "Semana", G: 700, H: 0, I: 6, J: 0, S: 6, T: 200 },
    { D: "Artista", E: 3, F: "Día", G: 600, H: 0, I: 10, J: 0 },
    { D: "Artista", E: 3, F: "Día", G: 2500, H: 0, I: 20, J: 0 },
    { D: "Artista", E: 3, F: "Semana", G: 4000, H: 1, I: 6, J: 0 },
    { D: "Artista", E: 1, F: "Día", G: 50, H: 0, I: 3, J: 0 },
    { D: "Artista", E: 3, F: "T/A", G: 30000, H: 0, I: 1, J: 0, K: 2 },
    { D: "General", E: 1, F: "T/A", G: 12000, H: 0.25, I: 0.5, J: 0.25, K: 3 },
  ];
  for (const c of cases) {
    it(`${c.D} ${c.F} ${c.G} €`, () => {
      const row = emptyRow("r", 0, {
        regime: c.D === "Artista" ? "artista" : "general", grupo: c.E, rateType: RT[c.F], rate: String(c.G),
        units: { prep: s(c.H), prod: s(c.I), post: s(c.J) }, taMonths: s(c.K), overtimeHours: s(c.L), overtimeRate: s(c.M),
        dietas: s(c.N), mediasDietas: s(c.O), comidasPrep: s(c.P), comidasPost: s(c.Q), km: s(c.R), cocheWeeks: s(c.S), cocheRate: s(c.T),
      });
      const r = computeRow(row, ctx());
      const e = excel(c);
      expect(r.salary).toBeCloseTo(e.X, 2);
      expect(r.overtime).toBeCloseTo(e.Y, 2);
      expect(r.days).toBeCloseTo(e.AE, 6);
      expect(r.base).toBeCloseTo(e.AG, 2);
      expect(r.ss).toBeCloseTo(e.AH, 2);
      expect(r.ssByPhase.prep).toBeCloseTo(e.AI, 2);
      expect(r.ssByPhase.prod).toBeCloseTo(e.AJ, 2);
      expect(r.ssByPhase.post).toBeCloseTo(e.AK, 2);
      expect(r.dietas).toBeCloseTo(e.AA, 2);
      expect(r.kmCoche).toBeCloseTo(e.AD, 2);
      expect(r.total).toBeCloseTo(e.AL, 2);
    });
  }
});

describe("Mesa de personal: más allá del Excel", () => {
  it("usa Globales y avisa del contrato corto", () => {
    const row = emptyRow("r", 0, { rateType: "semana", rate: "1000", units: { prep: "", prod: "SEMANAS_RODAJE / 2", post: "" } });
    const r = computeRow(row, ctx());
    expect(r.salary).toBe(3000);
    expect(r.warnings.some((w) => w.kind === "short")).toBe(true);
    expect(r.errors).toEqual([]);
  });

  it("acepta coma decimal y marca un Global que no existe", () => {
    const r = computeRow(emptyRow("r", 0, { rateType: "dia", rate: "100", units: { prep: "", prod: "1,5", post: "NO_EXISTE" } }), ctx());
    expect(r.salary).toBe(150);
    expect(r.errors.length).toBe(1);
  });

  it("corta por meses entre dos años con parámetros distintos", () => {
    const p27: PersonnelParams = { ...PARAMS_2026, id: "p2027", label: "2027", validFrom: "2027-01-01", provisional: true, ssCc: 0.24 };
    const row = emptyRow("r", 0, { rateType: "semana", rate: "1000", mode: "dates", tramos: [{ id: "t", phase: "prod", start: "2026-12-07", end: "2027-01-17" }] });
    const r = computeRow(row, ctx([PARAMS_2026, p27]));
    expect(r.days).toBe(42);
    expect(r.salary).toBeCloseTo(6000, 2);
    expect(r.years.map((y) => y.year)).toEqual([2026, 2027]);
    // 25 días en 2026 y 17 en 2027, cada uno con su tipo.
    const ss26 = (6000 * 25 / 42) * (0.236 + 0.0075 + 0.067 + 0.002 + 0.006 + 0.015);
    const ss27 = (6000 * 17 / 42) * (0.24 + 0.0075 + 0.067 + 0.002 + 0.006 + 0.015);
    expect(r.ss).toBeCloseTo(ss26 + ss27, 1);
    expect(r.years[1].provisional).toBe(true);
  });

  it("tope mensual por mes y subida de convenio desde una fecha", () => {
    const header = { ...defaultHeader(2026), raises: [{ id: "x", from: "2026-07-01", pct: "3" }] };
    const row = emptyRow("r", 0, { rateType: "mes", rate: "10000", mode: "dates", tramos: [{ id: "t", phase: "prod", start: "2026-06-01", end: "2026-07-30" }] });
    const r = computeRow(row, { header, params: [PARAMS_2026], values: {} });
    expect(r.salary).toBeCloseTo(10000 + 10000 * 1.03, 2);
    expect(r.base).toBeCloseTo(PARAMS_2026.baseMaxMonthly * 2, 2);
    expect(r.warnings.some((w) => w.kind === "capped")).toBe(true);
  });

  it("relativo a la fase se mueve con la fecha de la cabecera", () => {
    const header = { ...defaultHeader(2026), phases: { prep: { start: "2026-03-02", weeks: "SEM_PREP" }, prod: { start: "2026-03-30", weeks: "SEMANAS_RODAJE" }, post: { start: null, weeks: "" } } };
    const row = emptyRow("r", 0, { rateType: "semana", rate: "1000", mode: "relative", rel: [{ id: "a", phase: "prod", fromWeek: "2", weeks: "4" }] });
    const r = computeRow(row, { header, params: [PARAMS_2026], values: { SEM_PREP: 4, SEMANAS_RODAJE: 6 } });
    expect(r.spans[0]).toMatchObject({ start: "2026-04-06", end: "2026-05-03" });
    expect(r.salary).toBeCloseTo(4000, 2);
    // Sin fecha de fase: semanas sobre el año.
    const r2 = computeRow(row, { header: defaultHeader(2026), params: [PARAMS_2026], values: {} });
    expect(r2.salary).toBe(4000);
    expect(r2.spans).toEqual([]);
  });

  it("daily: cada jornada es un contrato salvo si se agrupan", () => {
    const row = emptyRow("r", 0, { rateType: "dia", rate: "200", mode: "daily", jornadas: "5" });
    const a = computeRow(row, ctx());
    expect(a.contracts).toBe(5);
    expect(a.shortContracts).toBe(5);
    const b = computeRow({ ...row, dailyGrouped: true }, ctx());
    expect(b.contracts).toBe(1);
    expect(b.ss).toBeLessThan(a.ss);
  });

  it("reparto entre años sin fechas", () => {
    const p27: PersonnelParams = { ...PARAMS_2026, id: "p2027", label: "2027", validFrom: "2027-01-01", ssCc: 0.25 };
    const row = emptyRow("r", 0, { rateType: "semana", rate: "1000", units: { prep: "", prod: "10", post: "" }, split: [{ year: 2027, pct: "40" }] });
    const r = computeRow(row, ctx([PARAMS_2026, p27]));
    expect(r.years.map((y) => [y.year, Math.round(y.days)])).toEqual([[2026, 42], [2027, 28]]);
  });
});

describe("Enviar al presupuesto", () => {
  const rows: PersonnelRow[] = [
    emptyRow("a", 0, { account: "03.11.01", description: "Jefe eléctrico", rateType: "semana", rate: "1200", units: { prep: "1", prod: "6", post: "" }, overtimeHours: "10", overtimeRate: "30", dietas: "4" }),
    emptyRow("b", 1, { account: "02.01.01", description: "Protagonista", regime: "artista", grupo: 3, rateType: "dia", rate: "900", units: { prep: "", prod: "20", post: "" } }),
  ];
  const results = Object.fromEntries(rows.map((r) => [r.id, computeRow(r, ctx())]));

  it("plantilla por defecto: SS en su cuenta por fases, horas extra según la cuenta", () => {
    const plan = buildSendPlan(rows, results, DEFAULT_DESTINATIONS);
    expect(plan.find((l) => l.key === "salary:a")?.code).toBe("03.11.01");
    expect(plan.find((l) => l.concept === "overtime")?.code).toBe("03.14.01");
    expect(plan.filter((l) => l.code === "10.01.09").length).toBeGreaterThan(0);
    const sum = plan.reduce((s, l) => s + l.total, 0);
    expect(sum).toBeCloseTo(totalsOf(rows, results).total, 1);
  });

  it("plantilla fringes: % efectivo por línea", () => {
    const plan = buildSendPlan(rows, results, { ...DEFAULT_DESTINATIONS, ssTemplate: "fringes" });
    const a = plan.find((l) => l.key === "salary:a")!;
    expect(a.fringePct).toBeCloseTo(((results.a.ss - results.a.ssOvertime) / results.a.salary) * 100, 1);
    expect(plan.some((l) => l.concept === "ss" && !l.key.startsWith("ss:overtime"))).toBe(false);
  });

  it("plantilla por capítulo", () => {
    const plan = buildSendPlan(rows, results, { ...DEFAULT_DESTINATIONS, ssTemplate: "chapter" });
    expect(plan.filter((l) => l.key.startsWith("ss:chapter")).map((l) => l.code).sort()).toEqual(["02.99.01", "03.99.01"]);
  });

  it("compara con lo aprobado por persona y concepto", () => {
    const snap = { scenarioId: "real", at: "", by: "", byName: "", header: defaultHeader(2026), rows, params: [PARAMS_2026], values: {}, results: slimResults(results), totals: totalsOf(rows, results) };
    const changed = rows.map((r) => (r.id === "a" ? { ...r, rate: "1300" } : r));
    const res2 = Object.fromEntries(changed.map((r) => [r.id, computeRow(r, ctx())]));
    const diff = compareWithApproved(snap, changed, res2);
    expect(diff.length).toBe(1);
    expect(diff[0].concepts.map((c) => c.key)).toContain("salary");
    // Ya cotiza por la base máxima: la SS no cambia, solo el salario.
    expect(diff[0].diff).toBe(700);
  });
});

describe("Importar el Excel", () => {
  it("lee filas, grupos y parámetros", () => {
    let n = 0;
    const res = importPersonnelSheets([
      { name: "Personal", rows: [
        ["CUENTA", "DESCRIPCIÓN", "NOMBRE", "RÉGIMEN", "GRUPO COT.", "TIPO TARIFA", "TARIFA (€)", "PREP (uds)", "PROD (uds)", "POST (uds)"],
        ["", "CAPÍTULO 02.- PERSONAL ARTÍSTICO"],
        ["", "02.01 Protagonistas"],
        ["02.01.01", "Protagonista 1", "Lucía Ferrer", "Artista", 3, "Día", 900, "", 20, ""],
        ["02.01.02", "Protagonista 2", "", "Artista", 3, "", "", "", "", ""],
        ["", "03.11 Eléctricos"],
        ["03.11.01", "Jefe eléctrico", "Iván Soler", "General", 1, "Semana", 1200, 1, 6, 0, "", 10, 30],
      ] },
      { name: "Parámetros", rows: [["COTIZACIÓN A CARGO DE LA EMPRESA · 2027 (Orden X/1/2027)"], ["Contingencias comunes", 0.24], ["GRUPO", "BASE"], ...Array.from({ length: 11 }, (_, i) => [i + 1, 50 + i])] },
    ], () => `r${n++}`);
    expect(res.rows.length).toBe(2);
    expect(res.skipped).toBe(1);
    expect(res.rows[0]).toMatchObject({ group: "02.01 Protagonistas", regime: "artista", rateType: "dia", rate: "900" });
    expect(res.rows[1]).toMatchObject({ group: "03.11 Eléctricos", overtimeHours: "10", overtimeRate: "30" });
    expect(res.params).toMatchObject({ ssCc: 0.24, label: "2027", validFrom: "2027-01-01", source: "Orden X/1/2027" });
    expect(res.params?.baseMinDaily?.length).toBe(11);
  });
});
