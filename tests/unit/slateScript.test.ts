import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/firebase", () => ({ db: {} }));
import { planBreakdown, type CharacterItem, type LocationItem, type SceneItem } from "@/lib/slate/production";
import { cleanCharacter, parseFdx, parseFountain, parseHeading, parsePdfLines, parseScriptText, scriptScenes } from "@/lib/slate/script";

const FOUNTAIN = `Title: La última luz
Author: Alguien

INT. CINE ODEÓN - NOCHE

Tomás apaga el proyector. La sala está vacía.

TOMÁS
(en voz baja)
Última sesión.

LUCÍA (O.S.)
¿Sigues ahí?

CORTE A:

EXT. PLAZA DEL PUEBLO - DÍA

Lucía cuelga el cartel del cine.

LUCÍA
Mañana cerramos.

INT. CINE ODEÓN - CONTINUA

Tomás recoge las bobinas.
`;

describe("encabezados", () => {
  it("separa número, INT/EXT, localización y momento", () => {
    expect(parseHeading("12. INT. CASA DE LUCÍA. COCINA - NOCHE 12")).toMatchObject({ number: "12", setting: "INT", location: "CASA DE LUCÍA. COCINA", time: "NOCHE" });
    expect(parseHeading("EXT./INT. COCHE - DAY")).toMatchObject({ setting: "INT/EXT", location: "COCHE", time: "DÍA" });
    expect(parseHeading("INT. FARO - ATARDECER #4A#")).toMatchObject({ number: "4A", time: "ATARDECER" });
    expect(parseHeading("EXTERIOR. CALLE - AMANECER")).toMatchObject({ setting: "EXT", location: "CALLE", time: "AMANECER" });
    expect(parseHeading("INT. FARO - CONTINUA", "NOCHE")).toMatchObject({ time: "NOCHE", timeRaw: "CONTINUA" });
  });
  it("limpia extensiones del personaje", () => {
    expect(cleanCharacter("LUCÍA (O.S.)")).toBe("LUCÍA");
    expect(cleanCharacter("TOMÁS (CONT'D)")).toBe("TOMÁS");
    expect(cleanCharacter("ANA^")).toBe("ANA");
  });
});

describe("Fountain", () => {
  const els = parseFountain(FOUNTAIN);
  it("reconoce cada tipo de elemento y salta la portada", () => {
    expect(els[0]).toEqual({ t: "heading", x: "INT. CINE ODEÓN - NOCHE" });
    expect(els.map((e) => e.t)).toEqual([
      "heading", "action", "character", "parenthetical", "dialogue", "character", "dialogue", "transition",
      "heading", "action", "character", "dialogue", "heading", "action",
    ]);
  });
  it("parte en secuencias con personajes, momento heredado y extensión", () => {
    const sc = scriptScenes(els);
    expect(sc).toHaveLength(3);
    expect(sc[0]).toMatchObject({ number: "1", location: "CINE ODEÓN", time: "NOCHE", characters: ["TOMÁS", "LUCÍA"], summary: "Tomás apaga el proyector. La sala está vacía." });
    expect(sc[1]).toMatchObject({ number: "2", setting: "EXT", time: "DÍA", characters: ["LUCÍA"] });
    expect(sc[2]).toMatchObject({ time: "DÍA", timeRaw: "CONTINUA" });
    expect(sc.every((s) => s.eighths >= 1 && s.eighths <= 8)).toBe(true);
  });
  it("toma el título de la portada", () => {
    expect(parseScriptText("x.fountain", FOUNTAIN)).toMatchObject({ title: "La última luz", format: "fountain" });
  });
});

describe("Final Draft", () => {
  it("lee párrafos, tipos y números de secuencia", () => {
    const xml = `<?xml version="1.0"?><FinalDraft DocumentType="Script"><Content>
      <Paragraph Number="7" Type="Scene Heading"><Text>INT. FARO - NOCHE</Text></Paragraph>
      <Paragraph Type="Action"><Text>La luz gira. </Text><Text Style="Bold">Nadie</Text></Paragraph>
      <Paragraph Type="Character"><Text>FARERO</Text></Paragraph>
      <Paragraph Type="Dialogue"><Text>Ya viene &amp; no para.</Text></Paragraph>
    </Content></FinalDraft>`;
    const { elements } = parseFdx(xml);
    expect(elements).toEqual([
      { t: "heading", x: "INT. FARO - NOCHE", n: "7" },
      { t: "action", x: "La luz gira. Nadie" },
      { t: "character", x: "FARERO" },
      { t: "dialogue", x: "Ya viene & no para." },
    ]);
    expect(scriptScenes(elements)[0]).toMatchObject({ number: "7", characters: ["FARERO"] });
  });
});

describe("PDF", () => {
  it("clasifica por sangría", () => {
    const L = (x: number, text: string) => ({ x, text, page: 1 });
    const els = parsePdfLines([
      L(108, "1. INT. CINE ODEÓN - NOCHE"), L(108, "Tomás apaga el proyector."), L(108, "La sala está vacía."),
      L(266, "TOMÁS"), L(223, "(en voz baja)"), L(180, "Última sesión."),
      L(108, "Se va."), L(500, "2"),
    ]);
    expect(els.map((e) => e.t)).toEqual(["heading", "action", "character", "parenthetical", "dialogue", "action"]);
    expect(els[0].n).toBe("1");
    expect(els[1].x).toBe("Tomás apaga el proyector.\nLa sala está vacía.");
  });
});


describe("del guion al desglose", () => {
  const sc = scriptScenes(parseFountain(FOUNTAIN));
  it("propone localizaciones, personajes con papel y secuencias nuevas", () => {
    const plan = planBreakdown(sc, { scenes: [], characters: [], locations: [] });
    expect(plan.newLocations).toEqual(["CINE ODEÓN", "PLAZA DEL PUEBLO"]);
    expect(plan.newCharacters).toEqual([{ name: "LUCÍA", role: "Protagonista" }, { name: "TOMÁS", role: "Reparto" }]);
    expect(plan.creates).toHaveLength(3);
    expect(plan.updates).toHaveLength(0);
  });
  it("casa por número y no duplica lo que ya existe", () => {
    const loc = { id: "l1", kind: "location", order: 1, name: "Cine Odeón", address: "", status: "Buscando", contact: "", notes: "" } as LocationItem;
    const ch = { id: "c1", kind: "character", order: 1, name: "TOMÁS", role: "Principal", actor: "", notes: "" } as CharacterItem;
    const s1 = { id: "s1", kind: "scene", order: 1, number: "1", setting: "INT", locationId: "l1", time: "DÍA", eighths: 8, summary: "x", characterIds: ["c1"], dayId: "d1" } as SceneItem;
    const plan = planBreakdown(sc, { scenes: [s1], characters: [ch], locations: [loc] });
    expect(plan.newLocations).toEqual(["PLAZA DEL PUEBLO"]);
    expect(plan.newCharacters.map((c) => c.name)).toEqual(["LUCÍA"]);
    expect(plan.updates.map((u) => u.id)).toEqual(["s1"]);
    expect(plan.creates.map((c) => c.scene.number)).toEqual(["2", "3"]);
  });
});
