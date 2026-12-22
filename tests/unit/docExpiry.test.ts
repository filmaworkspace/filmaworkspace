import { describe, expect, it } from "vitest";
import { expiryIssues, expiryText } from "@/lib/team/docExpiry";

describe("expiryIssues", () => {
  const today = "2026-12-22";
  it("sin fechas no avisa", () => {
    expect(expiryIssues({}, today)).toEqual([]);
  });
  it("caducado", () => {
    const [i] = expiryIssues({ dniExpiry: "2026-12-01" }, today);
    expect(i.kind).toBe("expired");
    expect(i.days).toBe(-21);
    expect(expiryText(i)).toBe("DNI / NIE caducado");
  });
  it("caduca antes de la baja", () => {
    const [i] = expiryIssues({ dniExpiry: "2027-03-01", endDateApprox: "2027-04-01" }, today);
    expect(i.kind).toBe("during");
  });
  it("caduca después de la baja y lejos: sin aviso", () => {
    expect(expiryIssues({ dniExpiry: "2027-06-01", endDateApprox: "2027-01-10" }, today)).toEqual([]);
  });
  it("sin baja: aviso a 30 días", () => {
    expect(expiryIssues({ drivingExpiry: "2027-01-15" }, today)[0].kind).toBe("soon");
    expect(expiryIssues({ drivingExpiry: "2027-02-15" }, today)).toEqual([]);
  });
  it("ordena por gravedad", () => {
    const r = expiryIssues({ dniExpiry: "2027-01-05", drivingExpiry: "2026-11-01" }, today);
    expect(r.map((x) => x.kind)).toEqual(["expired", "soon"]);
  });
});

import { certValidUntil } from "@/lib/team/docExpiry";
describe("certificado de delitos sexuales", () => {
  it("vale 3 meses desde la expedición por defecto", () => {
    expect(certValidUntil("2026-09-10")).toBe("2026-12-10");
    expect(certValidUntil("2026-11-30")).toBe("2027-02-28");
    expect(certValidUntil("2026-09-10", 6)).toBe("2027-03-10");
  });
  it("avisa cuando vence", () => {
    const [i] = expiryIssues({ sexOffencesIssued: "2026-09-01" }, "2026-12-22");
    expect(i.kind).toBe("expired");
    expect(expiryText(i)).toBe("Certificado de delitos sexuales vencido");
    expect(expiryIssues({ sexOffencesIssued: "2026-09-01" }, "2026-12-22", 12)).toEqual([]);
  });
});
