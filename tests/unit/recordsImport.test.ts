import { describe, expect, it } from "vitest";
import { guessRecordMapping, parseRecords, sanitizeRecords, validateSpanishTaxId } from "@/lib/admin/records";

describe("proveedores", () => {
  const rows = [
    ["Listado de proveedores"],
    ["Razón social", "CIF", "Población", "Email", "IBAN", "Forma de pago"],
    ["Mariano Cárdenas SL", "B-12345678", "Madrid", "a@b.es", "ES91 2100 0418 4502 0005 1332", "Transferencia 30 días"],
    ["Otra SL", "B12345678", "Toledo", "", "", ""],
    ["", "", "", "", "", ""],
    ["Sin NIF SA", "", "Jaén", "", "", "tarjeta"],
  ];
  it("encuentra la cabecera y las columnas", () => {
    const m = guessRecordMapping("suppliers", rows);
    expect(m.headerRow).toBe(1);
    expect(m.columns).toEqual(["fiscalName", "taxId", "city", "email", "iban", "paymentMethod"]);
  });
  it("normaliza NIF e IBAN, detecta repetidos y avisa sin NIF", () => {
    const p = parseRecords("suppliers", rows, guessRecordMapping("suppliers", rows));
    expect(p.records.map((r) => r.fiscalName)).toEqual(["Mariano Cárdenas SL", "Sin NIF SA"]);
    expect(p.records[0]).toMatchObject({ taxId: "B12345678", iban: "ES9121000418450200051332", paymentMethod: "tb30", country: "ES" });
    expect(p.records[1].paymentMethod).toBe("tarjeta");
    expect(p.issues.some((i) => i.level === "error" && /repetido/.test(i.message))).toBe(true);
    expect(p.issues.some((i) => /Sin NIF SA: sin NIF/.test(i.message))).toBe(true);
  });
  it("valida NIF y CIF españoles", () => {
    expect(validateSpanishTaxId("12345678Z")).toBe(true);
    expect(validateSpanishTaxId("12345678A")).toBe(false);
    expect(validateSpanishTaxId("X1234567L")).toBe(true);
    expect(validateSpanishTaxId("B12345678")).toBe(true);
  });
});

describe("equipo", () => {
  it("separa nombre completo y reconoce reparto", () => {
    const rows = [["Nombre completo", "Cargo", "Tipo", "Email"], ["Ana López García", "Directora", "Técnico", "ana@x.es"], ["Luis Pérez", "Protagonista", "Reparto", ""], ["Ana López García", "Otra", "", "ana@x.es"]];
    const p = parseRecords("crew", rows, guessRecordMapping("crew", rows));
    expect(p.records.map((r) => [r.firstName, r.lastName1, r.lastName2, r.section])).toEqual([["Ana", "López", "García", "technical"], ["Luis", "Pérez", "", "cast"]]);
    expect(p.issues.some((i) => /repetido/.test(i.message))).toBe(true);
  });
  it("limpia lo que llega del navegador", () => {
    expect(sanitizeRecords("crew", [{ firstName: "A", lastName1: "B", evil: "x", salaryAmount: 100 }, { firstName: "solo" }])).toEqual([{ firstName: "A", lastName1: "B", salaryAmount: 100 }]);
  });
});
