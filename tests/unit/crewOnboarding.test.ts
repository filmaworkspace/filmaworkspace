import { describe, expect, it } from "vitest";
import { CREW_EMPTY, applyProfile, crewPatchFromResponse, formatIban, formatSs, pickProfile, validDocId, validIban, validPostal, validSs } from "@/lib/forms/crewOnboarding";

describe("validaciones", () => {
  it("DNI y NIE con letra de control", () => {
    expect(validDocId("12345678Z", "dni")).toBe(true);
    expect(validDocId("12345678A", "dni")).toBe(false);
    expect(validDocId("x1234567l", "nie")).toBe(true);
    expect(validDocId("AB123456", "passport")).toBe(true);
  });
  it("IBAN", () => {
    expect(validIban("ES91 2100 0418 4502 0005 1332")).toBe(true);
    expect(validIban("ES91 2100 0418 4502 0005 1333")).toBe(false);
    expect(formatIban("es9121000418450200051332")).toBe("ES91 2100 0418 4502 0005 1332");
  });
  it("Seguridad Social", () => {
    expect(validSs("281234567840")).toBe(true);
    expect(validSs("281234567841")).toBe(false);
    expect(formatSs("281234567840")).toBe("28/12345678/40");
  });
  it("código postal", () => {
    expect(validPostal("28001")).toBe(true);
    expect(validPostal("60001")).toBe(false);
  });
});

describe("datos guardados", () => {
  it("no guarda consentimiento ni vacíos", () => {
    const p = pickProfile({ ...CREW_EMPTY, firstName: "Ana", privacyAccepted: true });
    expect(p).toEqual({ firstName: "Ana", nationality: "Española", docType: "dni", country: "España" });
  });
  it("no pisa lo que viene de producción", () => {
    const cur = { ...CREW_EMPTY, email: "ana@prod.es" };
    const { data, filled } = applyProfile(cur, { email: "ana@casa.es", iban: "ES91" }, ["email"]);
    expect(data.email).toBe("ana@prod.es");
    expect(data.iban).toBe("ES91");
    expect(filled).toEqual(["iban"]);
  });
});

describe("paso a la ficha de Crew", () => {
  it("mapea campos y documentos", () => {
    const p = crewPatchFromResponse({ city: "Madrid", docNumber: "12345678-z", iban: "es9121000418450200051332", docs: { id_front: "u1", sex_offences: { name: "c.pdf", url: "u2", size: 1 } }, photoUrl: "ph" });
    expect(p).toMatchObject({ municipality: "Madrid", dni: "12345678Z", bankAccount: "ES91 2100 0418 4502 0005 1332", documents: { dniFront: "u1", sexOffencesCert: "u2", photoAccreditation: "ph" } });
  });
});
