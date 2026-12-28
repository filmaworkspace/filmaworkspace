// ─── Número de control de los documentos ─────────────────────────────────────
// Cada PDF que genera Filma lleva un número de control único, impreso al pie
// en texto y en código de barras (Code 128). Con él, cualquiera puede comprobar
// en /verificar que el documento es auténtico.
//
// Formato: 10 caracteres del alfabeto de Crockford (sin I, L, O ni U, para que
// no se confundan al teclearlo): 9 aleatorios (45 bits) y uno de control, que
// detecta casi cualquier error de un carácter o de dos caracteres cambiados de
// sitio. Se muestra en dos bloques: 7K3MQ-9XD2B.

export const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const LEN = 10;

function checkChar(body: string): string {
  let sum = 0;
  for (let i = 0; i < body.length; i++) sum += (i + 1) * ALPHABET.indexOf(body[i]);
  return ALPHABET[sum % 31];
}

/** Número nuevo (aleatorio criptográfico). */
export function newVerifyCode(): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const body = Array.from(bytes, (b) => ALPHABET[b & 31]).join("");
  return body + checkChar(body);
}

/** Limpia lo que escribe o escanea una persona: mayúsculas, sin guiones ni espacios, O→0, I/L→1, U→V. */
export function normalizeVerifyCode(input: string): string {
  return input.toUpperCase().replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0").replace(/[IL]/g, "1").replace(/U/g, "V");
}

export function isValidVerifyCode(input: string): boolean {
  const c = normalizeVerifyCode(input);
  if (c.length !== LEN || [...c].some((ch) => !ALPHABET.includes(ch))) return false;
  return checkChar(c.slice(0, -1)) === c[LEN - 1];
}

/** 7K3MQ-9XD2B */
export function formatVerifyCode(code: string): string {
  const c = normalizeVerifyCode(code);
  return `${c.slice(0, 5)}-${c.slice(5)}`;
}
