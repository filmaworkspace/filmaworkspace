import { describe, expect, it } from "vitest";
import { BitArray, Code128Reader } from "@zxing/library";
import { code128Widths } from "@/lib/verify/code128";
import { formatVerifyCode, isValidVerifyCode, newVerifyCode, normalizeVerifyCode, ALPHABET } from "@/lib/verify/code";

function decode(text: string, px = 3) {
  const widths = code128Widths(text);
  const total = widths.reduce((a, b) => a + b, 0) + 20;
  const row = new BitArray(total * px);
  let x = 10 * px;
  widths.forEach((m, i) => { for (let k = 0; k < m * px; k++) { if (i % 2 === 0) row.set(x); x++; } });
  return new Code128Reader().decodeRow(0, row, new Map()).getText();
}

describe("número de control", () => {
  it("genera códigos válidos de 10 caracteres", () => {
    for (let i = 0; i < 5000; i++) {
      const c = newVerifyCode();
      expect(c).toHaveLength(10);
      expect([...c].every((ch) => ALPHABET.includes(ch))).toBe(true);
      expect(isValidVerifyCode(c)).toBe(true);
    }
  });
  it("acepta guiones, minúsculas y letras confundibles", () => {
    const c = newVerifyCode();
    expect(isValidVerifyCode(formatVerifyCode(c).toLowerCase())).toBe(true);
    expect(isValidVerifyCode(` ${c.slice(0, 5)} ${c.slice(5)} `)).toBe(true);
    // Un código que empieza por FW (o cualquier otra cosa) no se toca.
    const fw = "FW" + c.slice(2, 9);
    const sum = [...fw].reduce((a, ch, i) => a + (i + 1) * ALPHABET.indexOf(ch), 0);
    expect(isValidVerifyCode(fw + ALPHABET[sum % 31])).toBe(true);
    expect(normalizeVerifyCode("o1l-iu")).toBe("0111V");
  });
  it("detecta un carácter cambiado o dos intercambiados", () => {
    let missed = 0;
    for (let n = 0; n < 300; n++) {
      const c = newVerifyCode();
      const i = n % 10;
      const other = ALPHABET[(ALPHABET.indexOf(c[i]) + 1 + (n % 30)) % 32];
      if (isValidVerifyCode(c.slice(0, i) + other + c.slice(i + 1))) missed++;
      const j = n % 9;
      if (c[j] !== c[j + 1] && isValidVerifyCode(c.slice(0, j) + c[j + 1] + c[j] + c.slice(j + 2))) missed++;
    }
    expect(missed).toBeLessThan(6);
  });
});

describe("Code 128", () => {
  it("lo lee un decodificador estándar", () => {
    for (let n = 0; n < 50; n++) { const c = newVerifyCode(); expect(decode(c)).toBe(c); }
    expect(decode("Filma 2026-12")).toBe("Filma 2026-12");
  });
});
