import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/firebase", () => ({ db: {} }));
import { fmtEighths, parseEighths } from "@/lib/slate/production";

describe("octavos de página", () => {
  it("formatea", () => {
    expect(fmtEighths(11)).toBe("1 3/8");
    expect(fmtEighths(4)).toBe("4/8");
    expect(fmtEighths(16)).toBe("2");
    expect(fmtEighths(0)).toBe("");
  });
  it("lee lo que se escribe", () => {
    expect(parseEighths("1 3/8")).toBe(11);
    expect(parseEighths("3/8")).toBe(3);
    expect(parseEighths("2")).toBe(16);
    expect(parseEighths("1,5")).toBe(12);
    expect(parseEighths("")).toBe(0);
    expect(parseEighths("abc")).toBeNull();
  });
});
