import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { readCsv, readXlsx } from "@/lib/admin/sheet";
import {
  codePrefix, compareBudgets, flatten, guessMapping, parseAmount, parseBudget, sanitizeAccounts, unflatten,
} from "@/lib/admin/budgetImport";

function xlsx(sheets: { name: string; rows: (string | number | null)[][] }[]): Uint8Array {
  const strings: string[] = [];
  const si = (s: string) => { let i = strings.indexOf(s); if (i < 0) { strings.push(s); i = strings.length - 1; } return i; };
  const col = (i: number) => String.fromCharCode(65 + i);
  const files: Record<string, Uint8Array> = {};
  sheets.forEach((sh, n) => {
    const rows = sh.rows.map((r, ri) => r.length === 0 ? `<row r="${ri + 1}"/>` : `<row r="${ri + 1}">${r.map((v, ci) => v === null ? "" : typeof v === "number"
      ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>`
      : `<c r="${col(ci)}${ri + 1}" t="s"><v>${si(v)}</v></c>`).join("")}</row>`).join("");
    files[`xl/worksheets/sheet${n + 1}.xml`] = strToU8(`<worksheet><sheetData>${rows}</sheetData></worksheet>`);
  });
  files["xl/sharedStrings.xml"] = strToU8(`<sst>${strings.map((s) => `<si><t>${s.replace(/&/g, "&amp;")}</t></si>`).join("")}</sst>`);
  files["xl/workbook.xml"] = strToU8(`<workbook><sheets>${sheets.map((s, n) => `<sheet name="${s.name}" sheetId="${n + 1}" r:id="rId${n + 1}"/>`).join("")}</sheets></workbook>`);
  files["xl/_rels/workbook.xml.rels"] = strToU8(`<Relationships>${sheets.map((_, n) => `<Relationship Id="rId${n + 1}" Target="worksheets/sheet${n + 1}.xml"/>`).join("")}</Relationships>`);
  return zipSync(files);
}

describe("leer hojas", () => {
  it("lee un xlsx con varias hojas, textos compartidos, números y filas vacías", () => {
    const sheets = readXlsx(xlsx([
      { name: "Resumen", rows: [["Total", 3]] },
      { name: "Detalle", rows: [["Código", "Concepto", "Importe"], [], ["01", "Guion & música", 1234.5]] },
    ]));
    expect(sheets.map((s) => s.name)).toEqual(["Resumen", "Detalle"]);
    expect(sheets[1].rows[2]).toEqual(["01", "Guion & música", 1234.5]);
    expect(sheets[1].rows[1]).toEqual([]);
  });
  it("lee CSV con punto y coma y comillas", () => {
    const [s] = readCsv('Código;Concepto;Importe\n01;"Guion; derechos";"1.000,50"\r\n02;Música;300\n');
    expect(s.rows[1]).toEqual(["01", "Guion; derechos", "1.000,50"]);
    expect(s.rows[2]).toEqual(["02", "Música", "300"]);
  });
});

describe("importes", () => {
  it("entiende formatos español e inglés", () => {
    expect(parseAmount("10.000,50")).toBe(10000.5);
    expect(parseAmount("10,000.50")).toBe(10000.5);
    expect(parseAmount("1.234")).toBe(1234);
    expect(parseAmount("1.234.567")).toBe(1234567);
    expect(parseAmount("1,5")).toBe(1.5);
    expect(parseAmount("1.5")).toBe(1.5);
    expect(parseAmount("€ 300")).toBe(300);
    expect(parseAmount("(1.000)")).toBe(-1000);
    expect(parseAmount("-250,25")).toBe(-250.25);
    expect(parseAmount(1.234)).toBe(1.234);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("-")).toBeNull();
  });
});

describe("mapeo", () => {
  it("encuentra la cabecera aunque haya filas de título", () => {
    const m = guessMapping([["PRESUPUESTO"], ["Película X"], ["Código", "Descripción", "Cant.", "Precio", "Total"], ["01", "A", 1, 2, 2]]);
    expect(m.headerRow).toBe(2);
    expect(m.columns).toEqual(["code", "description", "quantity", "price", "amount"]);
  });
  it("reconoce la plantilla de Filma (cuenta y subcuenta)", () => {
    const m = guessMapping([["CUENTA", "SUBCUENTA", "DESCRIPCIÓN", "PRESUPUESTO"]]);
    expect(m.columns).toEqual(["account", "subaccount", "description", "amount"]);
  });
  it("con una sola columna 'cuenta' la trata como código", () => {
    expect(guessMapping([["Cuenta", "Concepto", "Importe"]]).columns).toEqual(["code", "description", "amount"]);
  });
});

describe("armar el presupuesto", () => {
  it("tres niveles de código: la cuenta arriba y las partidas como subcuentas", () => {
    const rows = [
      ["Código", "Descripción", "Total"],
      ["01", "GUION", 15000],
      ["01-01", "Derechos", 15000],
      ["01-01-001", "Novela", 10000],
      ["01-01-002", "Guionista", 5000],
      ["02", "EQUIPO", 7000],
      ["02-01-001", "Director", 7000],
      ["TOTAL", "", 22000],
    ];
    const p = parseBudget(rows, guessMapping(rows));
    expect(p.accounts.map((a) => a.code)).toEqual(["01", "02"]);
    expect(p.accounts[0].subs.map((s) => [s.code, s.budgeted])).toEqual([["01-01-001", 10000], ["01-01-002", 5000]]);
    expect(p.total).toBe(22000);
    expect(p.issues.filter((i) => i.level !== "info")).toEqual([]);
  });
  it("avisa si los subtotales no cuadran y de los códigos repetidos", () => {
    const rows = [["Cod", "Concepto", "Importe"], ["01", "A", 100], ["01.01", "x", 60], ["01.02", "y", 30], ["01.02", "z", 5]];
    const p = parseBudget(rows, guessMapping(rows));
    expect(p.issues.some((i) => i.level === "error" && /repetido 01\.02/.test(i.message))).toBe(true);
    expect(p.issues.some((i) => /dice 100,00 pero sus subcuentas suman 90,00/.test(i.message))).toBe(true);
  });
  it("calcula el importe con cantidad × unidades × precio", () => {
    const rows = [["Código", "Descripción", "Cantidad", "Días", "Precio"], ["03", "CÁMARA", "", "", ""], ["03.01", "Alquiler", 2, 10, "150,5"]];
    const p = parseBudget(rows, guessMapping(rows));
    expect(p.accounts[0].subs[0].budgeted).toBe(3010);
  });
  it("todas las filas al mismo nivel: la cuenta sale del primer segmento", () => {
    const rows = [["Código", "Descripción", "Total"], ["01.01", "a", 1], ["01.02", "b", 2], ["02.01", "c", 3]];
    const p = parseBudget(rows, guessMapping(rows));
    expect(p.accounts.map((a) => [a.code, a.synthetic, a.subs.length])).toEqual([["01", true, 2], ["02", true, 1]]);
  });
  it("códigos sin separador: la cuenta son los primeros dígitos", () => {
    const rows = [["Código", "Descripción", "Total"], ["01", "GUION", ""], ["010001", "Novela", 10], ["020001", "Director", 5]];
    const p = parseBudget(rows, guessMapping(rows));
    expect(p.accounts.map((a) => a.code)).toEqual(["01", "02"]);
    expect(p.accounts[1].synthetic).toBe(true);
  });
  it("plantilla de Filma con dos columnas", () => {
    const rows = [["CUENTA", "SUBCUENTA", "DESCRIPCIÓN", "PRESUPUESTO"], ["01", "", "GUION", ""], ["01", "01-01-0100", "Derechos", "10.000"]];
    const p = parseBudget(rows, guessMapping(rows));
    expect(p.accounts).toHaveLength(1);
    expect(p.accounts[0].subs[0]).toMatchObject({ code: "01-01-0100", budgeted: 10000 });
  });
  it("cuenta sin subcuentas pero con importe: crea una subcuenta -00", () => {
    const rows = [["Código", "Descripción", "Total"], ["01", "A", 50], ["02", "B", ""], ["02.01", "b", 5]];
    const p = parseBudget(rows, guessMapping(rows));
    expect(p.accounts[0].subs).toEqual([{ code: "01-00", description: "A", budgeted: 50, row: 2 }]);
  });
  it("sin columna de código no arma nada", () => {
    const p = parseBudget([["Descripción", "Total"], ["a", 1]], { headerRow: 0, columns: ["description", "amount"], accountDigits: 2 });
    expect(p.issues[0].level).toBe("error");
  });
});

describe("versiones", () => {
  it("prefijo de código con separadores originales", () => {
    expect(codePrefix("01-02-003", 2)).toBe("01-02");
    expect(codePrefix("01.02", 1)).toBe("01");
  });
  it("aplana, reconstruye y compara", () => {
    const a = flatten([{ code: "01", description: "A", subs: [{ code: "01.01", description: "x", budgeted: 10 }, { code: "01.02", description: "y", budgeted: 5 }] }]);
    const b = flatten([{ code: "01", description: "A", subs: [{ code: "01.01", description: "x", budgeted: 12 }, { code: "01.03", description: "z", budgeted: 1 }] }]);
    expect(unflatten(a)[0].subs).toHaveLength(2);
    const c = compareBudgets(a, b);
    expect(c.rows.map((r) => [r.code, r.status, r.diff])).toEqual([["01.01", "changed", 2], ["01.02", "removed", -5], ["01.03", "added", 1]]);
    expect([c.totalA, c.totalB]).toEqual([15, 13]);
  });
  it("limpia lo que llega del navegador", () => {
    const s = sanitizeAccounts([{ code: " 01 ", description: "", subs: [{ code: "01.01", budgeted: 1.006 }, { code: "", budgeted: 3 }, { code: "01.02", budgeted: "x" }] }, { code: "" }, "basura"]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ code: "01", description: "01" });
    expect(s[0].subs.map((x) => [x.code, x.budgeted])).toEqual([["01.01", 1.01], ["01.02", 0]]);
  });
});
