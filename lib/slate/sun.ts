// ─── Luz del día ─────────────────────────────────────────────────────────────
// Salida y puesta de sol (y crepúsculo civil) para una fecha y un punto, con
// el algoritmo de la NOAA. Se calcula en local, sin servicios externos; el
// error es de un minuto o dos, de sobra para planificar un rodaje.

export interface Coords { lat: number; lng: number }

/**
 * Lee unas coordenadas escritas a mano ("40.4168, -3.7038") o pegadas desde
 * un enlace de mapas (…/@40.4168,-3.7038,15z o …?q=40.4168,-3.7038).
 */
export function parseCoords(raw: string | null | undefined): Coords | null {
  if (!raw) return null;
  const s = raw.trim();
  const m = s.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/)
    || s.match(/[?&](?:q|query|ll|destination)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i)
    || s.match(/^(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)$/);
  if (!m) return null;
  const lat = parseFloat(m[1].replace(",", ".")), lng = parseFloat(m[2].replace(",", "."));
  if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Minutos UTC desde la medianoche del día en que el sol pasa por `zenith` (subiendo o bajando). */
function eventUtcMinutes(iso: string, { lat, lng }: Coords, zenith: number, rising: boolean): number | null {
  const [y, mo, d] = iso.split("-").map(Number);
  // Posición del sol al mediodía solar del lugar (más preciso que a medianoche UTC)
  const jd = Date.UTC(y, mo - 1, d) / 86400000 + 2440587.5 + (720 - 4 * lng) / 1440;
  const t = (jd - 2451545) / 36525;
  const L0 = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;
  const M = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const C = Math.sin(rad(M)) * (1.914602 - t * (0.004817 + 0.000014 * t)) + Math.sin(rad(2 * M)) * (0.019993 - 0.000101 * t) + Math.sin(rad(3 * M)) * 0.000289;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(rad(125.04 - 1934.136 * t));
  const eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(rad(125.04 - 1934.136 * t));
  const decl = deg(Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lambda))));
  const yv = Math.tan(rad(eps / 2)) ** 2;
  const eqTime = 4 * deg(yv * Math.sin(2 * rad(L0)) - 2 * e * Math.sin(rad(M)) + 4 * e * yv * Math.sin(rad(M)) * Math.cos(2 * rad(L0))
    - 0.5 * yv * yv * Math.sin(4 * rad(L0)) - 1.25 * e * e * Math.sin(2 * rad(M)));
  const cosH = (Math.cos(rad(zenith)) - Math.sin(rad(lat)) * Math.sin(rad(decl))) / (Math.cos(rad(lat)) * Math.cos(rad(decl)));
  if (cosH > 1 || cosH < -1) return null; // sol de medianoche o noche polar
  const H = deg(Math.acos(cosH));
  return 720 - 4 * (lng + (rising ? H : -H)) - eqTime;
}

export interface SunTimes { dawn: Date | null; sunrise: Date | null; sunset: Date | null; dusk: Date | null }

/** Horas de luz de un día (AAAA-MM-DD) en un punto. */
export function sunTimes(iso: string, c: Coords): SunTimes {
  const at = (min: number | null) => (min === null ? null : new Date(Date.parse(`${iso}T00:00:00Z`) + Math.round(min * 60000)));
  return {
    dawn: at(eventUtcMinutes(iso, c, 96, true)),
    sunrise: at(eventUtcMinutes(iso, c, 90.833, true)),
    sunset: at(eventUtcMinutes(iso, c, 90.833, false)),
    dusk: at(eventUtcMinutes(iso, c, 96, false)),
  };
}

/** "07:42" en la zona horaria del rodaje. */
export const fmtClock = (d: Date | null, timeZone = "Europe/Madrid") =>
  d ? new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(d) : "";

/** Instante de una hora local ("08:30") en una fecha de una zona horaria. */
export function localInstant(iso: string, hhmm: string, timeZone = "Europe/Madrid"): Date | null {
  const m = hhmm.trim().match(/^(\d{1,2})[:.h]?(\d{2})?$/);
  if (!m || !iso) return null;
  const h = Number(m[1]), min = Number(m[2] || 0);
  if (h > 29 || min > 59) return null;
  // Se ajusta con el desfase de la zona en ese día (horas > 23 = madrugada del día siguiente).
  const guess = Date.parse(`${iso}T00:00:00Z`) + (h * 60 + min) * 60000;
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(new Date(guess));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"));
  return new Date(guess - (shown - guess));
}
