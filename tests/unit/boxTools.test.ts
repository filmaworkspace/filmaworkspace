import { describe, expect, it } from "vitest";
import { parseTicketText, isPersonTaxId, isForeignTaxId } from "@/lib/box/ticket";
import { checkExpense, findDuplicates } from "@/lib/box/checks";
import { csvRows, guessMapping, parseCharges, reconcile, excelDate } from "@/lib/box/statement";

const TICKET = `RESTAURANTE EL FARO
C/ Mayor 12, Madrid
CIF B12345674
FACTURA SIMPLIFICADA Nº T-2024-0381
Fecha: 14/03/2026 13:42
2 Menú del día 28,00
1 Agua 2,50
BASE IMPONIBLE  IVA 10%  CUOTA
27,73  10%  2,77
TOTAL 30,50
TARJETA **** 4821`;

describe("lectura de tickets", () => {
  it("lee CIF, nombre, nº, fecha, total, desglose y tarjeta", () => {
    const r = parseTicketText(TICKET);
    expect(r.supplierTaxId).toBe("B12345674");
    expect(r.supplierName).toBe("RESTAURANTE EL FARO");
    expect(r.number).toBe("T-2024-0381");
    expect(r.date).toBe("2026-03-14");
    expect(r.total).toBe(30.5);
    expect(r.vatLines).toEqual([{ rate: 10, base: 27.73, vat: 2.77 }]);
    expect(r.cardLast4).toBe("4821");
    expect(r.documentType).toBe("ticket");
    expect(r.currency).toBe("EUR");
  });

  it("varios tipos de IVA", () => {
    const r = parseTicketText(`SUPERMERCADO SOL\nB12345674\n21% 10,00 2,10\n10% 5,00 0,50\nTOTAL 17,60`);
    expect(r.vatLines).toEqual([{ rate: 21, base: 10, vat: 2.1 }, { rate: 10, base: 5, vat: 0.5 }]);
    expect(r.base).toBe(15);
    expect(r.total).toBe(17.6);
  });

  it("deduce base de un único tipo", () => {
    const r = parseTicketText(`GASOLINERA NORTE\nB12345674\nIVA 21% incluido\nTOTAL 60,50`);
    expect(r.total).toBe(60.5);
  });

  it("detecta moneda extranjera", () => {
    expect(parseTicketText("CAFE LISBOA\nTotal $ 12.40").currency).toBe("USD");
  });

  it("tipos de NIF", () => {
    expect(isPersonTaxId("12345678Z")).toBe(true);
    expect(isPersonTaxId("B12345674")).toBe(false);
    expect(isForeignTaxId("PT123456789")).toBe(true);
    expect(isForeignTaxId("B12345674")).toBe(false);
  });
});

describe("detección", () => {
  const line = (b: number, r: number, v?: number) => ({ baseAmount: b, vatRate: r, vatAmount: v ?? Math.round(b * r) / 100 });
  const codes = (e: Parameters<typeof checkExpense>[0], ctx = {}) => checkExpense(e, { today: "2026-06-01", ...ctx }).map((i) => i.code);

  it("sin problemas", () => {
    expect(codes({ supplierTaxId: "B12345674", lines: [line(100, 21)], total: 121, date: "2026-03-01" })).toEqual([]);
  });
  it("NIF inválido", () => { expect(codes({ supplierTaxId: "B12345670", lines: [line(10, 21)] })).toContain("invalid_tax_id"); });
  it("sin NIF con IVA", () => { expect(codes({ lines: [line(10, 21)] })).toContain("no_tax_id_vat"); });
  it("ticket de más de 400", () => { expect(codes({ supplierTaxId: "B12345674", documentType: "ticket", lines: [line(400, 21)] })).toContain("ticket_over_400"); });
  it("factura completa de más de 400 no avisa", () => { expect(codes({ supplierTaxId: "B12345674", documentType: "invoice", lines: [line(400, 21)] })).not.toContain("ticket_over_400"); });
  it("extranjero con IVA", () => { expect(codes({ supplierTaxId: "B12345674", currency: "USD", lines: [line(10, 21)] })).toContain("foreign_vat"); });
  it("profesional sin IRPF", () => { expect(codes({ supplierTaxId: "12345678Z", documentType: "invoice", lines: [line(500, 21)] })).toContain("irpf_missing"); });
  it("IVA que no cuadra", () => { expect(codes({ supplierTaxId: "B12345674", lines: [line(100, 21, 10)] })).toContain("vat_mismatch"); });
  it("total que no cuadra", () => { expect(codes({ supplierTaxId: "B12345674", lines: [line(100, 21)], total: 130 })).toContain("total_mismatch"); });
  it("fechas", () => {
    expect(codes({ date: "2026-07-01" })).toContain("future_date");
    expect(codes({ date: "2025-01-01" }, { from: "2026-01-01", to: "2026-12-31" })).toContain("out_of_dates");
  });
  it("límite de efectivo", () => {
    expect(codes({ supplierTaxId: "B12345674", paidInCash: true, lines: [line(1000, 0)] })).toContain("cash_limit");
    expect(codes({ supplierTaxId: "B12345674", paidInCash: true, lines: [line(999, 0)] })).not.toContain("cash_limit");
  });
  it("duplicados por clave y por archivo", () => {
    const d = findDuplicates([
      { id: "a", supplierTaxId: "B12345674", number: "1", total: 10 },
      { id: "b", supplierTaxId: "b-12345674", number: "1", total: 10 },
      { id: "c", supplierTaxId: "B12345674", number: "2", total: 10, fileHash: "h" },
      { id: "d", fileHash: "h" },
    ]);
    expect(d.get("a")?.[0].code).toBe("duplicate");
    expect(d.get("b")?.[0].code).toBe("duplicate");
    expect(d.get("c")?.[0].code).toBe("duplicate_file");
    expect(d.has("e")).toBe(false);
  });
});

describe("extractos", () => {
  it("CSV con punto y coma, comillas y cabecera", () => {
    const rows = csvRows('Fecha;Comercio;Importe\n14/03/2026;"Restaurante El Faro; Madrid";-30,50\n15/03/2026;Repsol;-60,00\n');
    expect(rows[1][1]).toBe("Restaurante El Faro; Madrid");
    const m = guessMapping(rows)!;
    expect(m).toEqual({ date: 0, amount: 2, merchant: 1, header: true });
    expect(parseCharges(rows, m)).toEqual([
      { row: 2, date: "2026-03-14", amount: 30.5, merchant: "Restaurante El Faro; Madrid" },
      { row: 3, date: "2026-03-15", amount: 60, merchant: "Repsol" },
    ]);
  });

  it("sin cabecera adivina por contenido", () => {
    const m = guessMapping([["14/03/2026", "Faro", "30,50"], ["15/03/2026", "Repsol", "60,00"]])!;
    expect(m).toMatchObject({ date: 0, amount: 2, merchant: 1, header: false });
  });

  it("fecha serial de Excel", () => { expect(excelDate(46095)).toBe("2026-03-14"); });

  it("concilia exactos, con propina y sueltos", () => {
    const r = reconcile(
      [
        { row: 1, date: "2026-03-14", amount: 30.5, merchant: "REST EL FARO" },
        { row: 2, date: "2026-03-15", amount: 62, merchant: "Taxi Madrid" },
        { row: 3, date: "2026-03-16", amount: 9.9, merchant: "Parking" },
      ],
      [
        { id: "t1", date: "2026-03-14", total: 30.5, supplier: "Restaurante El Faro", label: "" },
        { id: "t2", date: "2026-03-15", total: 60, supplier: "Taxi Madrid SL", label: "" },
        { id: "t3", date: "2026-03-20", total: 15, supplier: "Otro", label: "" },
      ],
    );
    expect(r.matched.map((m) => [m.charge.row, m.ticket.id, m.diff])).toEqual([[1, "t1", 0], [2, "t2", 2]]);
    expect(r.chargesWithoutTicket.map((c) => c.row)).toEqual([3]);
    expect(r.ticketsWithoutCharge.map((t) => t.id)).toEqual(["t3"]);
  });
});

describe("números partidos", () => {
  it("une el nº de ticket", () => {
    expect(parseTicketText("BAR SOL\nFACTURA SIMPLIFICADA Nº T-2026-  0381\nTOTAL 3,00").number).toBe("T-2026-0381");
  });
});
