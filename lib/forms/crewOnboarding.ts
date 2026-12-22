// Ficha de alta pública (crew_onboarding): tipos, validaciones, datos
// guardados en el dispositivo y paso de la respuesta a la ficha de Crew.

export interface UploadedFile { name: string; url: string; size: number; type?: string }

export interface CrewFormResponse {
  firstName: string; lastName1: string; lastName2: string; artisticName: string;
  birthDate: string; birthPlace: string; nationality: string;
  docType: "dni" | "nie" | "passport"; docNumber: string; docExpiry: string;
  email: string; phone: string;
  address: string; postalCode: string; city: string; province: string; country: string;
  ssNumber: string; ssRegime: string; irpfRate: string; contractReason: string;
  iban: string; bankName: string; accountHolder: string;
  drivingExpiry: string; sexOffencesIssued: string;
  docs: Record<string, UploadedFile>;
  photoUrl?: string;
  privacyAccepted: boolean;
}

export const CREW_EMPTY: CrewFormResponse = {
  firstName: "", lastName1: "", lastName2: "", artisticName: "",
  birthDate: "", birthPlace: "", nationality: "Española",
  docType: "dni", docNumber: "", docExpiry: "",
  email: "", phone: "",
  address: "", postalCode: "", city: "", province: "", country: "España",
  ssNumber: "", ssRegime: "", irpfRate: "", contractReason: "",
  iban: "", bankName: "", accountHolder: "",
  drivingExpiry: "", sexOffencesIssued: "",
  docs: {}, photoUrl: "", privacyAccepted: false,
};

// ── Validaciones ─────────────────────────────────────────────────────────────

const DNI_LETTERS = "TRWAGMYFPDXBNJZSQVHLCKE";
export const cleanId = (v: string) => v.toUpperCase().replace(/[\s.-]/g, "");

/** DNI (8 cifras + letra) o NIE (X/Y/Z + 7 cifras + letra) con letra de control. */
export function validDocId(v: string, type: CrewFormResponse["docType"]) {
  const s = cleanId(v);
  if (type === "passport") return /^[A-Z0-9]{5,12}$/.test(s);
  const m = type === "nie" ? /^([XYZ])(\d{7})([A-Z])$/.exec(s) : /^(\d{8})([A-Z])$/.exec(s);
  if (!m) return false;
  const num = type === "nie" ? Number("XYZ".indexOf(m[1]) + m[2]) : Number(m[1]);
  return DNI_LETTERS[num % 23] === (type === "nie" ? m[3] : m[2]);
}

export const cleanIban = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "");
/** IBAN en grupos de 4: "ES91 2100 0418 4502 0005 1332". */
export const formatIban = (v: string) => cleanIban(v).replace(/(.{4})(?=.)/g, "$1 ");

/** Comprobación ISO 13616 (módulo 97). */
export function validIban(v: string) {
  const s = cleanIban(v);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  if (s.startsWith("ES") && s.length !== 24) return false;
  const moved = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rem = 0;
  for (const ch of moved) rem = (rem * 10 + Number(ch)) % 97;
  return rem === 1;
}

/** Nº de Seguridad Social español: 12 cifras, las 2 últimas de control. */
export function validSs(v: string) {
  const s = v.replace(/\D/g, "");
  if (s.length !== 12) return false;
  const prov = s.slice(0, 2), num = s.slice(2, 10), dc = Number(s.slice(10));
  const base = Number(num) < 10000000 ? Number(prov) * 10000000 + Number(num) : Number(prov + num.replace(/^0+/, ""));
  return base % 97 === dc;
}
export const formatSs = (v: string) => {
  const s = v.replace(/\D/g, "").slice(0, 12);
  return [s.slice(0, 2), s.slice(2, 10), s.slice(10)].filter(Boolean).join("/");
};

export const validEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
export const validPhone = (v: string) => v.replace(/\D/g, "").length >= 9;
export const validPostal = (v: string, country = "España") => (/espa/i.test(country || "España") ? /^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(v.trim()) : v.trim().length >= 3);

// ── Datos guardados en el dispositivo ────────────────────────────────────────
// Solo con permiso de la persona y solo en su navegador: sirve para rellenar
// la siguiente ficha de alta de Filma. Nunca se sube a ningún sitio.

export const PROFILE_KEY = "filma.fichaAlta.v1";
/** Lo que se recuerda: datos y documentos, no el consentimiento ni los datos del puesto. */
const REMEMBER: (keyof CrewFormResponse)[] = [
  "firstName", "lastName1", "lastName2", "artisticName", "birthDate", "birthPlace", "nationality",
  "docType", "docNumber", "docExpiry", "email", "phone", "address", "postalCode", "city", "province", "country",
  "ssNumber", "ssRegime", "iban", "bankName", "accountHolder", "drivingExpiry", "sexOffencesIssued", "docs", "photoUrl",
];

export interface SavedProfile { savedAt: string; data: Partial<CrewFormResponse> }

export function pickProfile(d: CrewFormResponse): Partial<CrewFormResponse> {
  const out: Record<string, unknown> = {};
  for (const k of REMEMBER) {
    const v = d[k];
    if (v !== "" && v !== undefined && !(typeof v === "object" && v && !Object.keys(v).length)) out[k] = v;
  }
  return out as Partial<CrewFormResponse>;
}

export function loadProfile(): SavedProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as SavedProfile;
    return p && p.data && typeof p.data === "object" ? p : null;
  } catch { return null; }
}
export function saveProfile(d: CrewFormResponse) {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify({ savedAt: new Date().toISOString(), data: pickProfile(d) } satisfies SavedProfile)); return true; }
  catch { return false; }
}
export function clearProfile() { try { localStorage.removeItem(PROFILE_KEY); } catch { /* sin almacenamiento */ } }

/** Mezcla los datos guardados sin pisar lo que producción ya ha rellenado (nombre, email…). */
export function applyProfile(current: CrewFormResponse, saved: Partial<CrewFormResponse>, locked: (keyof CrewFormResponse)[] = []) {
  const next = { ...current } as Record<string, unknown>;
  const filled: string[] = [];
  for (const [k, v] of Object.entries(saved)) {
    if (locked.includes(k as keyof CrewFormResponse) && current[k as keyof CrewFormResponse]) continue;
    next[k] = k === "docs" ? { ...(current.docs || {}), ...(v as object) } : v;
    filled.push(k);
  }
  return { data: next as unknown as CrewFormResponse, filled };
}

// ── De la respuesta a la ficha de Crew ───────────────────────────────────────

/** Subidas del formulario → claves de documentos de la ficha de Crew. */
export const DOC_TO_CREW: Record<string, string> = {
  id_front: "dniFront", id_back: "dniBack", driving_front: "drivingFront", driving_back: "drivingBack",
  bank_cert: "bankCertificate", sex_offences: "sexOffencesCert", cv: "cv",
};

/** Campos de la ficha de Crew que salen de la respuesta (solo los que tienen valor). */
export function crewPatchFromResponse(r: Partial<Omit<CrewFormResponse, "docs">> & { docs?: Record<string, string | UploadedFile> }) {
  const p: Record<string, unknown> = {
    phone: r.phone, email: r.email, address: r.address, postalCode: r.postalCode, municipality: r.city,
    birthDate: r.birthDate, birthPlace: r.birthPlace, nationality: r.nationality,
    dni: r.docNumber ? cleanId(r.docNumber) : "", socialSecurityNumber: r.ssNumber,
    bankAccount: r.iban ? formatIban(r.iban) : "", iban: r.iban ? cleanIban(r.iban) : "",
    dniExpiry: r.docExpiry, drivingExpiry: r.drivingExpiry, sexOffencesIssued: r.sexOffencesIssued,
    photoUrl: r.photoUrl, regime: r.ssRegime,
  };
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) if (v) out[k] = v;
  const docs: Record<string, string> = {};
  for (const [k, v] of Object.entries(r.docs || {})) {
    const url = typeof v === "string" ? v : v?.url;
    if (url && DOC_TO_CREW[k]) docs[DOC_TO_CREW[k]] = url;
  }
  if (r.photoUrl) docs.photoAccreditation = r.photoUrl;
  if (Object.keys(docs).length) out.documents = docs;
  return out;
}
