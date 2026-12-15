import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/firebase", () => ({ db: {} }));
import {
  PARAMS_2026, computeRow, defaultHeader, emptyRow, importPersonnelSheets, compareWithApproved, slimResults, totalsOf,
  DEFAULT_CONCEPTS, guessGrupo, migrateRow, type ExtraConcept, type PersonnelParams, type PersonnelRow, type RateType,
} from "@/lib/slate/personnel";
import { buildSendPlan, defaultRoutes, newBucket, newRule, normalizeRouting, presetRoutes, routesFromDestinations } from "@/lib/slate/personnelRoutes";
import { computeSendDiff, pendingCount } from "@/lib/slate/personnelSend";

/** Complementos del Excel (hoja Parámetros 2026). */
const L = { dietaCompleta: 53.34, mediaDieta: 26.67, comida: 15, km: 0.26, cocheSemana: 150, exentoDieta: 53.34, exentoMediaDieta: 26.67, exentoKm: 0.26 };

/** Transcripción literal de las fórmulas de la hoja «Personal» (columnas U..AL). */
function excel(i: { D: "General" | "Artista"; E: number; F: "Día" | "Semana" | "Mes" | "T/A"; G: number; H: number; I: number; J: number; K?: number; L?: number; M?: number; N?: number; O?: number; P?: number; Q?: number; R?: number; S?: number; T?: number; Yzero?: boolean }) {
  const P = PARAMS_2026;
  const B8 = 0.236 + 0.0075 + 0.067 + 0.002 + 0.006 + 0.015;
  const B10 = 0.236 + 0.067 + 0.002 + 0.006 + 0.015;
  const n = (x?: number) => x || 0;
  const U = i.G * i.H, V = i.G * i.I, W = i.G * i.J, X = U + V + W;
  const Y = i.Yzero ? 0 : n(i.L) * n(i.M);
  const AA = n(i.N) * L.dietaCompleta + n(i.O) * L.mediaDieta;
  const AB = n(i.P) * L.comida, AC = n(i.Q) * L.comida;
  const coche = i.T ? i.T : L.cocheSemana;
  const AD = n(i.R) * L.km + n(i.S) * coche;
  const AE = i.F === "T/A" ? n(i.K) * 30 : (i.H + i.I + i.J) * (i.F === "Día" ? 1 : i.F === "Semana" ? 7 : i.F === "Mes" ? 30 : 0);
  const AF = X + n(i.N) * Math.max(0, L.dietaCompleta - L.exentoDieta) + n(i.O) * Math.max(0, L.mediaDieta - L.exentoMediaDieta) + n(i.R) * Math.max(0, L.km - L.exentoKm) + (AB + AC) + n(i.S) * coche;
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
        regime: c.D === "Artista" ? "artista" : "general", grupo: c.E, grupoAuto: false, rateType: RT[c.F], rate: String(c.G),
        units: { prep: s(c.H), prod: s(c.I), post: s(c.J) }, taMonths: s(c.K), overtimeHours: s(c.L), overtimeRate: s(c.M),
        extras: { dieta: s(c.N), media: s(c.O), "comida:prep": s(c.P), "comida:post": s(c.Q), km: s(c.R), coche: s(c.S) },
        extraPrices: { coche: s(c.T) },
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
      const ex = (ids: string[]) => r.extras.filter((x) => ids.includes(x.conceptId)).reduce((a, x) => a + x.amount, 0);
      expect(ex(["dieta", "media"])).toBeCloseTo(e.AA, 2);
      expect(ex(["comida"])).toBeCloseTo(e.AB + e.AC, 2);
      expect(ex(["km", "coche"])).toBeCloseTo(e.AD, 2);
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
    emptyRow("a", 0, { account: "03.11.01", description: "Jefe eléctrico", regime: "general", grupoAuto: false, grupo: 3, rateType: "semana", rate: "1200", units: { prep: "1", prod: "6", post: "" }, overtimeHours: "10", overtimeRate: "30", extras: { dieta: "4", "comida:prep": "5", "comida:prod": "10" } }),
    emptyRow("b", 1, { account: "02.01.01", description: "Protagonista", rateType: "dia", rate: "900", units: { prep: "", prod: "20", post: "" } }),
  ];
  const results = Object.fromEntries(rows.map((r) => [r.id, computeRow(r, ctx())]));
  const total = (plan: { lines: { total: number }[] }) => plan.lines.reduce((s, l) => s + l.total, 0);

  it("reglas por defecto: como el Excel, y no se pierde nada", () => {
    const plan = buildSendPlan(rows, results, defaultRoutes(), DEFAULT_CONCEPTS);
    expect(plan.unrouted).toEqual([]);
    expect(plan.lines.find((l) => l.ruleId === "salary" && l.rowIds[0] === "a")).toMatchObject({ code: "03.11.01", units: 7, unit: "Semana", rate: 1200 });
    expect(plan.lines.find((l) => l.concept === "overtime")?.code).toBe("03.14.01");
    expect(plan.lines.filter((l) => l.code === "10.01.09").map((l) => l.description)).toContain("Seguridad Social Artistas · Rodaje");
    expect(plan.lines.find((l) => l.ruleId === "r_com_prep")).toMatchObject({ code: "07.03.07", units: 5, unit: "ud", rate: 15 });
    expect(plan.lines.find((l) => l.ruleId === "r_com")?.total).toBe(150);
    expect(total(plan)).toBeCloseTo(totalsOf(rows, results).total, 1);
  });

  it("condiciones: prefijos con exclusión, régimen, fase y grupo", () => {
    const routing = {
      buckets: [newBucket("bx", { label: "Fijo", code: "99.01.01" }), newBucket("by", { target: "row", splitPhase: true, perRow: true, description: "{puesto} {fase}" })],
      rules: [
        newRule("x", { concepts: ["ss"], account: "0, !03.11", bucketId: "bx" }),
        newRule("y", { concepts: ["ss"], bucketId: "by" }),
      ],
    };
    const plan = buildSendPlan(rows, results, routing, DEFAULT_CONCEPTS);
    expect(plan.lines.find((l) => l.ruleId === "x")?.rowIds).toEqual(["b"]);
    expect(plan.lines.filter((l) => l.ruleId === "y").map((l) => l.description)).toEqual(["Jefe eléctrico Preparación", "Jefe eléctrico Rodaje"]);
    expect(plan.lines.filter((l) => l.concept === "salary").map((l) => l.code)).toEqual(["03.11.01", "02.01.01"]);
    // Lo que ninguna regla recoge queda a la vista.
    expect(plan.unrouted.some((u) => u.concept === "overtime")).toBe(true);
  });

  it("el salario va siempre a la cuenta de la persona, sin reglas", () => {
    const plan = buildSendPlan(rows, results, { rules: [], buckets: [] }, DEFAULT_CONCEPTS);
    expect(plan.lines.filter((l) => l.concept === "salary").map((l) => [l.code, l.rowIds.join()])).toEqual([["03.11.01", "a"], ["02.01.01", "b"]]);
    const sinCuenta = [{ ...rows[1], account: "" }];
    const p2 = buildSendPlan(sinCuenta, results, defaultRoutes(), DEFAULT_CONCEPTS);
    expect(p2.unrouted.find((u) => u.concept === "salary")?.reason).toBe("La persona no tiene cuenta");
    // Una regla guardada de antes con salario no lo desvía.
    const old = normalizeRouting({ routes: [{ id: "r_x", concepts: ["salary"], target: "code", code: "99.99.99" }] });
    expect(old.rules).toEqual([]);
    expect(old.buckets).toEqual([]);
  });

  it("SS como fringe: % efectivo sobre la línea del salario", () => {
    const plan = buildSendPlan(rows, results, presetRoutes("fringes"), DEFAULT_CONCEPTS);
    const a = plan.lines.find((l) => l.ruleId === "salary" && l.rowIds[0] === "a")!;
    expect(a.fringePct).toBeCloseTo(((results.a.ss - results.a.ssOvertime) / results.a.salary) * 100, 1);
    expect(plan.lines.some((l) => l.concept === "ss")).toBe(false);
    expect(plan.unrouted).toEqual([]);
  });

  it("SS al final de cada capítulo", () => {
    const plan = buildSendPlan(rows, results, presetRoutes("chapter"), DEFAULT_CONCEPTS);
    expect(plan.lines.filter((l) => l.ruleId === "r_ss").map((l) => [l.code, l.description]).sort()).toEqual([["02.99.01", "Seguridad Social cap. 02"], ["03.99.01", "Seguridad Social cap. 03"]]);
  });

  it("los destinos de antes pasan a reglas", () => {
    const r = routesFromDestinations({ ssTemplate: "account", ssArtista: "11.01.01", overtimeSpecialPrefix: "03.12", overtimeSpecial: "03.20.01", kmCoche: "06.09.09" });
    expect(r.buckets.find((x) => x.id === "b_ss_art")?.code).toBe("11.01.01");
    expect(r.rules.find((x) => x.id === "r_ot_elec")?.account).toBe("03.12");
    expect(r.buckets.find((x) => x.id === "b_ot_elec")?.code).toBe("03.20.01");
    expect(r.buckets.find((x) => x.id === "b_km")?.code).toBe("06.09.09");
  });

  it("conceptos de envío propios: SS ATL y SS BTL según la categoría del capítulo", () => {
    const cats = [{ id: "atl", code: "ATL", label: "Above The Line" }, { id: "btl", code: "BTL", label: "Below The Line" }];
    const routing = presetRoutes("atl_btl", cats);
    routing.buckets = routing.buckets.map((b) => (b.id === "b_ss_atl" ? { ...b, code: "19.01.01" } : b.id === "b_ss_btl" ? { ...b, code: "29.01.01" } : b));
    const categoryOf = (ch: string) => (ch === "02" ? "atl" : ch === "03" ? "btl" : null);
    const plan = buildSendPlan(rows, results, routing, DEFAULT_CONCEPTS, categoryOf);
    expect(plan.unrouted).toEqual([]);
    const atl = plan.lines.filter((l) => l.bucketId === "b_ss_atl");
    const btl = plan.lines.filter((l) => l.bucketId === "b_ss_btl");
    expect(atl.every((l) => l.code === "19.01.01" && l.rowIds.join() === "b")).toBe(true);
    expect(btl.every((l) => l.code === "29.01.01" && l.rowIds.join() === "a")).toBe(true);
    expect(plan.byBucket.b_ss_atl).toBeCloseTo(results.b.ss, 1);
    expect(plan.byBucket.b_ss_btl).toBeCloseTo(results.a.ss, 1);
    expect(atl[0].description).toMatch(/^Seguridad Social ATL · /);
  });

  it("las reglas guardadas con destino propio pasan a conceptos de envío", () => {
    const r = normalizeRouting({ routes: [
      { id: "r_a", concepts: ["ss"], regime: "artista", target: "code", code: "10.01.09", splitPhase: true, description: "SS Artistas · {fase}" },
      { id: "r_b", concepts: ["ss_overtime"], regime: "artista", target: "code", code: "10.01.09", splitPhase: true, description: "SS Artistas · {fase}" },
      { id: "r_c", concepts: ["salary"], target: "row", perRow: true },
    ] });
    expect(r.buckets).toHaveLength(1);
    expect(r.buckets[0]).toMatchObject({ label: "SS Artistas", code: "10.01.09", splitPhase: true });
    expect(r.rules.map((x) => x.bucketId)).toEqual([r.buckets[0].id, r.buckets[0].id]);
  });

  it("al cambiar las reglas, las líneas ya enviadas se reutilizan por código", () => {
    const plan = buildSendPlan(rows, results, defaultRoutes(), DEFAULT_CONCEPTS).lines;
    const km = plan.find((l) => l.ruleId === "r_dietas")!;
    const structure = {
      chapters: [{ id: "c7", code: "07", description: "" } as any],
      subsByChapter: { c7: [{ id: "s7", code: "07.03", description: "" } as any] },
      linesBySub: { s7: [{ id: "l1", code: km.code, description: "Dietas", units: 1, unit: "Fijo", multiplier: 1, rate: km.total, total: km.total, personnelKey: "dietas", personnelSent: km.total } as any] },
    };
    const diff = computeSendDiff(plan, structure);
    const sameCode = plan.filter((l) => l.code === km.code).reduce((a, l) => a + l.total, 0);
    expect(diff.find((d) => d.code === km.code)).toMatchObject({ status: "update", line: { id: "l1" }, key: `code:${km.code}` });
    expect(diff.find((d) => d.code === km.code)!.after).toBeCloseTo(sameCode, 1);
    expect(diff.some((d) => d.status === "clear")).toBe(false);
  });

  it("solo asigna a líneas que existen: lo que no existe no se crea", () => {
    const plan = buildSendPlan(rows, results, defaultRoutes(), DEFAULT_CONCEPTS).lines;
    const structure = { chapters: [], subsByChapter: {}, linesBySub: {} };
    const diff = computeSendDiff(plan, structure);
    expect(diff.length).toBe(new Set(plan.map((l) => l.code)).size);
    expect(diff.every((d) => d.status === "missing")).toBe(true);
    expect(pendingCount(diff)).toBe(0);
  });

  it("una línea existente sin vincular se asigna, y la que deja de recibir se pone a 0", () => {
    const plan = buildSendPlan(rows, results, defaultRoutes(), DEFAULT_CONCEPTS).lines;
    const code = plan[0].code;
    const structure = {
      chapters: [{ id: "c", code: "01", description: "" } as any],
      subsByChapter: { c: [{ id: "s", code: "01.01", description: "" } as any] },
      linesBySub: { s: [
        { id: "x", code, description: "Existente", units: 1, unit: "Fijo", multiplier: 1, rate: 0, total: 0 } as any,
        { id: "old", code: "99.99.99", description: "Antigua", units: 1, unit: "Fijo", multiplier: 1, rate: 500, total: 500, personnelKey: "code:99.99.99", personnelSent: 500 } as any,
      ] },
    };
    const diff = computeSendDiff(plan, structure);
    expect(diff.find((d) => d.code === code)).toMatchObject({ status: "adopt", line: { id: "x" } });
    expect(diff.find((d) => d.code === "99.99.99")).toMatchObject({ status: "clear", before: 500, after: 0 });
  });

  it("compara con lo aprobado por persona y concepto", () => {
    const snap = { scenarioId: "real", at: "", by: "", byName: "", header: defaultHeader(2026), rows, params: [PARAMS_2026], values: {}, results: slimResults(results), totals: totalsOf(rows, results) };
    const changed = rows.map((r) => (r.id === "a" ? { ...r, rate: "1300" } : r));
    const res2 = Object.fromEntries(changed.map((r) => [r.id, computeRow(r, ctx())]));
    const diff = compareWithApproved(snap, changed, res2);
    expect(diff.length).toBe(1);
    expect(diff[0].concepts.map((c) => c.key)).toContain("salary");
    expect(diff[0].concepts.find((c) => c.key === "salary")?.label).toBe("Salario");
  });
});

describe("Complementos y grupo", () => {
  it("complementos propios del proyecto: alojamiento que no cotiza, por fase", () => {
    const concepts: ExtraConcept[] = [...DEFAULT_CONCEPTS, { id: "hotel", label: "Alojamiento", unit: "noche", price: "HOTEL", exempt: "", cotiza: "no", byPhase: true }];
    const row = emptyRow("r", 0, { rateType: "semana", rate: "1000", units: { prep: "", prod: "6", post: "" }, extras: { "hotel:prod": "30" } });
    const c = { ...ctx(), values: { HOTEL: 80 }, concepts };
    const r = computeRow(row, c);
    expect(r.extras).toEqual([{ conceptId: "hotel", phase: "prod", qty: 30, price: 80, amount: 2400 }]);
    expect(r.cotizable).toBe(6000);
    const r2 = computeRow({ ...row, extraPrices: { hotel: "100" } }, c);
    expect(r2.extrasTotal).toBe(3000);
  });

  it("filas de antes con complementos fijos", () => {
    const old = { ...emptyRow("r", 0), extras: undefined, dietas: "4", comidasPost: "2", cocheWeeks: "3", cocheRate: "200" } as any;
    const m = migrateRow(old);
    expect(m.extras).toEqual({ dieta: "4", "comida:post": "2", coche: "3" });
    expect(m.extraPrices).toEqual({ coche: "200" });
  });

  it("régimen de artistas por defecto y grupo deducido del puesto", () => {
    expect(emptyRow("r", 0).regime).toBe("artista");
    expect(guessGrupo("Ayudante de dirección")).toBe(4);
    expect(guessGrupo("Director de fotografía")).toBe(1);
    expect(guessGrupo("Jefa de producción")).toBe(3);
    expect(guessGrupo("Auxiliar de producción")).toBe(7);
    expect(guessGrupo("Eléctrico")).toBe(8);
    expect(guessGrupo("Protagonista")).toBe(4);
    const r = computeRow(emptyRow("r", 0, { description: "Director", rateType: "dia", rate: "10", units: { prep: "", prod: "1", post: "" } }), ctx());
    expect(r.grupo).toBe(1);
    expect(r.base).toBeCloseTo(PARAMS_2026.baseMinDaily[0], 2);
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
    expect(res.rows[0]).toMatchObject({ group: "02.01 Protagonistas", regime: "artista", grupo: 3, grupoAuto: false, rateType: "dia", rate: "900" });
    expect(res.rows[1]).toMatchObject({ group: "03.11 Eléctricos", regime: "general", overtimeHours: "10", overtimeRate: "30" });
    expect(res.params).toMatchObject({ ssCc: 0.24, label: "2027", validFrom: "2027-01-01", source: "Orden X/1/2027" });
    expect(res.params?.baseMinDaily?.length).toBe(11);
  });
});
