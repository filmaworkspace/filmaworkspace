// Caducidad de documentos del equipo: DNI/NIE y carné de conducir (fecha de
// caducidad) y certificado de delitos sexuales (no caduca de forma oficial:
// se guarda la fecha de expedición y vale los meses que fije la producción).
// Avisa si ya ha caducado, si caduca antes de que termine el contrato o si
// caduca pronto.

export const EXPIRING_DOCS = [
  { key: "dniExpiry", label: "DNI / NIE" },
  { key: "drivingExpiry", label: "Carné de conducir" },
] as const;

/** Certificado de delitos sexuales: se guarda la fecha de expedición. */
export const CERT = { key: "sexOffencesIssued", label: "Certificado de delitos sexuales" } as const;
export const DEFAULT_CERT_MONTHS = 3;

export type ExpiryKey = (typeof EXPIRING_DOCS)[number]["key"] | typeof CERT.key;

/** Fecha en que deja de valer un certificado expedido en `issuedISO`. */
export function certValidUntil(issuedISO: string, months = DEFAULT_CERT_MONTHS) {
  const [y, mo, d] = issuedISO.slice(0, 10).split("-").map(Number);
  if (!y || !mo || !d) return "";
  const last = new Date(Date.UTC(y, mo - 1 + months + 1, 0)).getUTCDate();
  const t = new Date(Date.UTC(y, mo - 1 + months, Math.min(d, last)));
  return t.toISOString().slice(0, 10);
}
export type ExpiryKind = "expired" | "during" | "soon";

export interface ExpiryIssue {
  key: ExpiryKey;
  label: string;
  date: string;
  kind: ExpiryKind;
  /** Días hasta la caducidad (negativo si ya ha caducado). */
  days: number;
}

/** Margen de aviso cuando la caducidad cae después del contrato o no hay fecha de baja. */
export const SOON_DAYS = 30;

const dayNumber = (iso: string) => {
  const d = new Date(iso.slice(0, 10) + "T12:00:00Z");
  return isNaN(d.getTime()) ? null : Math.round(d.getTime() / 86400000);
};

/** Problemas de caducidad de una persona, del más grave al más leve. */
export function expiryIssues(
  m: { endDateApprox?: string } & Partial<Record<ExpiryKey, string>>,
  todayISO: string,
  certMonths: number = DEFAULT_CERT_MONTHS,
): ExpiryIssue[] {
  const today = dayNumber(todayISO);
  if (today === null) return [];
  const end = m.endDateApprox ? dayNumber(m.endDateApprox) : null;
  const out: ExpiryIssue[] = [];
  const entries: { key: ExpiryKey; label: string; iso?: string }[] = [
    ...EXPIRING_DOCS.map((d) => ({ key: d.key, label: d.label, iso: m[d.key] })),
    { key: CERT.key, label: CERT.label, iso: m[CERT.key] ? certValidUntil(m[CERT.key]!, certMonths) : "" },
  ];
  for (const d of entries) {
    const iso = d.iso;
    const at = iso ? dayNumber(iso) : null;
    if (!iso || at === null) continue;
    const days = at - today;
    const kind: ExpiryKind | null =
      days < 0 ? "expired" : end !== null && at <= end ? "during" : days <= SOON_DAYS ? "soon" : null;
    if (kind) out.push({ key: d.key, label: d.label, date: iso.slice(0, 10), kind, days });
  }
  const rank: Record<ExpiryKind, number> = { expired: 0, during: 1, soon: 2 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || a.days - b.days);
}

/** Texto corto: "DNI / NIE caducado", "Carné de conducir caduca durante el rodaje"… */
export function expiryText(i: ExpiryIssue) {
  if (i.kind === "expired") return i.key === CERT.key ? `${i.label} vencido` : `${i.label} caducado`;
  if (i.kind === "during") return `${i.label} ${i.key === CERT.key ? "vence" : "caduca"} durante el contrato`;
  return `${i.label} ${i.key === CERT.key ? "vence" : "caduca"} en ${i.days} ${i.days === 1 ? "día" : "días"}`;
}
