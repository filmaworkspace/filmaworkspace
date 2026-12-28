import { describe, expect, it } from "vitest";
import { buildSignedPdf } from "@/lib/sign/render";
import { newVerifyCode, formatVerifyCode } from "@/lib/verify/code";

describe("sello en Filma Sign", () => {
  it("todas las páginas llevan el número de control", async () => {
    const code = newVerifyCode();
    const r = {
      id: "x", kind: "document", status: "completed", title: "Cesión de derechos", reference: "DOC-1",
      payload: { title: "Cesión de derechos", body: "Texto.\n\nOtro párrafo.", docType: "other", issuerName: "Producciones Faro", reference: "DOC-1" },
      docHash: "a".repeat(64), parties: [], events: [], createdAt: 0, expiresAt: 0, verifyCode: code,
    } as never;
    const pdf = await buildSignedPdf(r, { header: null });
    const n = pdf.getNumberOfPages();
    const text = new TextDecoder("latin1").decode(pdf.output("arraybuffer"));
    const hits = text.split(formatVerifyCode(code)).length - 1;
    expect(n).toBeGreaterThanOrEqual(2);
    expect(hits).toBe(n);
  });
});
