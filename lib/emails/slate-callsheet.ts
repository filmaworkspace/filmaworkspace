// ─── Hoja de rodaje por email ────────────────────────────────────────────────
// Un correo por persona con la plantilla de Slate: su citación en grande,
// dónde, la luz, las secuencias del día y el botón para abrir la hoja en el
// móvil (y confirmar que la ha recibido). El PDF va adjunto. Todo dato del
// usuario pasa por esc()/safeUrl().

import { esc, safeUrl } from "./layout";
import type { CallSheet } from "@/lib/slate/callSheet";

const ACCENT = "#E2762D";
const ACCENT_LIGHT = "#EE9A5E";
const INK = "#121212";
const TEXT = "#3F3F46";
const MUTED = "#71717A";
const LINE = "#E7E5E4";
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,'Helvetica Neue',Helvetica,Arial,sans-serif";

export interface CallSheetEmailProps {
  sheet: CallSheet;
  name: string;
  /** Su citación (si no, la general). */
  call: string;
  /** Personaje o puesto. */
  role: string;
  url: string;
  sentByName: string;
  message?: string;
}

const longDate = (iso: string) => {
  if (!iso) return "Sin fecha";
  const d = new Date(`${iso}T12:00:00Z`);
  return isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(d);
};

export function callSheetSubject(p: Pick<CallSheetEmailProps, "sheet">) {
  return `Orden de rodaje · Día ${p.sheet.dayNumber} · ${p.sheet.project} · ${longDate(p.sheet.date)}`;
}

export function callSheetHtml(p: CallSheetEmailProps): string {
  const s = p.sheet;
  const call = p.call || s.callTime;
  const fact = (label: string, value: string) => value
    ? `<td valign="top" style="padding:0 18px 0 0;"><p style="margin:0 0 3px;font-size:10px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#8A8A8A;">${esc(label)}</p><p style="margin:0;font-size:15px;font-weight:700;color:#FFFFFF;">${esc(value)}</p></td>`
    : "";
  const scenes = s.scenes.map((x) => `
    <tr>
      <td style="padding:9px 10px 9px 0;border-bottom:1px solid ${LINE};font-size:13px;font-weight:700;color:${INK};white-space:nowrap;vertical-align:top;">${esc(x.code)}</td>
      <td style="padding:9px 10px 9px 0;border-bottom:1px solid ${LINE};font-size:13px;color:${INK};vertical-align:top;">${esc(`${x.setting}. ${x.location} · ${x.time}`)}${x.summary ? `<br/><span style="font-size:12px;color:${MUTED};">${esc(x.summary.length > 110 ? `${x.summary.slice(0, 108)}…` : x.summary)}</span>` : ""}</td>
      <td align="right" style="padding:9px 0;border-bottom:1px solid ${LINE};font-size:12.5px;color:${TEXT};white-space:nowrap;vertical-align:top;">${esc(x.pages)}</td>
    </tr>`).join("");
  const where = [s.place, ...s.locations.map((l) => `${l.name}${l.address ? ` · ${l.address}` : ""}`)].filter(Boolean);

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <title>${esc(callSheetSubject(p))}</title>
</head>
<body style="margin:0;padding:0;background:#EEECE9;font-family:${FONT};-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">Tu citación: ${esc(call || "por confirmar")}${s.place ? ` en ${esc(s.place)}` : ""}.</div>
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#EEECE9;padding:36px 12px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:580px;background:#FFFFFF;border-radius:16px;overflow:hidden;">

        <tr><td style="background:${INK};padding:26px 36px 28px;">
          <table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr>
            <td style="font-size:24px;font-weight:800;letter-spacing:-0.5px;color:#FFFFFF;line-height:1;">SLATE</td>
            <td align="right" style="font-size:12px;color:#8A8A8A;">${esc(s.project)}</td>
          </tr></table>
          <p style="margin:30px 0 6px;font-size:11px;font-weight:700;letter-spacing:1.8px;text-transform:uppercase;color:${ACCENT_LIGHT};">Orden de rodaje · Día ${s.dayNumber} de ${s.totalDays}</p>
          <h1 style="margin:0;font-size:26px;line-height:1.2;font-weight:700;letter-spacing:-0.4px;color:#FFFFFF;text-transform:capitalize;">${esc(longDate(s.date))}</h1>
          <p style="margin:18px 0 0;font-size:14px;color:#A1A1AA;">Hola ${esc(p.name)}${p.role ? ` <span style="color:#71717A;">· ${esc(p.role)}</span>` : ""}, tu citación es a las</p>
          <p style="margin:4px 0 22px;font-size:46px;line-height:1;font-weight:800;letter-spacing:-1px;color:${ACCENT_LIGHT};">${esc(call || "—")}</p>
          <table cellpadding="0" cellspacing="0" role="presentation"><tr>
            ${fact("General", s.callTime)}${fact("Fin", s.wrapTime)}${s.sun ? fact("Luz", `${s.sun.sunrise}–${s.sun.sunset}`) : ""}${fact("Páginas", s.pages)}
          </tr></table>
        </td></tr>
        <tr><td style="height:4px;line-height:4px;font-size:0;background-color:${ACCENT};background-image:linear-gradient(90deg,${ACCENT_LIGHT},${ACCENT});">&nbsp;</td></tr>

        ${p.message ? `<tr><td style="padding:24px 36px 0;"><p style="margin:0;padding:12px 14px;border-left:3px solid ${ACCENT};background:#FAFAF9;font-size:13.5px;line-height:1.6;color:${TEXT};white-space:pre-line;">${esc(p.message)}<br/><span style="font-size:12px;color:${MUTED};">${esc(p.sentByName)}</span></p></td></tr>` : ""}

        ${where.length ? `<tr><td style="padding:24px 36px 0;">
          <p style="margin:0 0 6px;font-size:10.5px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:${MUTED};">Dónde</p>
          ${where.map((w) => `<p style="margin:0 0 3px;font-size:14px;color:${INK};">${esc(w)}</p>`).join("")}
        </td></tr>` : ""}

        <tr><td style="padding:24px 36px 0;">
          <p style="margin:0 0 4px;font-size:10.5px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:${MUTED};">Secuencias del día</p>
          <table width="100%" cellpadding="0" cellspacing="0" role="presentation">${scenes || `<tr><td style="padding:9px 0;font-size:13px;color:${MUTED};">Sin secuencias.</td></tr>`}</table>
        </td></tr>

        <tr><td style="padding:26px 36px 8px;">
          <table cellpadding="0" cellspacing="0" role="presentation"><tr>
            <td style="border-radius:10px;background-color:${ACCENT};background-image:linear-gradient(180deg,${ACCENT_LIGHT},${ACCENT});">
              <a href="${safeUrl(p.url)}" style="display:inline-block;padding:14px 26px;font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:10px;">Ver la orden y confirmar &rarr;</a>
            </td>
          </tr></table>
          <p style="margin:14px 0 0;font-size:13px;line-height:1.6;color:${MUTED};">Lleva el reparto, el equipo, el mapa y el avance de mañana. Desde ahí también puedes descargarla en PDF.</p>
        </td></tr>

        <tr><td style="padding:18px 36px 28px;">
          <p style="margin:0;font-size:11.5px;line-height:1.6;color:#A1A1AA;">Te la envía ${esc(p.sentByName)}. Si el botón no funciona copia este enlace: <a href="${safeUrl(p.url)}" style="color:${MUTED};word-break:break-all;">${esc(p.url)}</a></p>
        </td></tr>

        <tr><td style="background:#FAFAF9;border-top:1px solid ${LINE};padding:16px 36px;">
          <p style="margin:0;font-size:11.5px;color:#A1A1AA;"><strong style="color:${INK};letter-spacing:-0.2px;">SLATE</strong> &nbsp;·&nbsp; Built on Filma</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export function callSheetText(p: CallSheetEmailProps): string {
  const s = p.sheet;
  return [
    `Orden de rodaje · ${s.project} · Día ${s.dayNumber} de ${s.totalDays} · ${longDate(s.date)}`,
    "",
    `Hola ${p.name}, tu citación es a las ${p.call || s.callTime || "—"}.`,
    s.place ? `Lugar: ${s.place}` : "",
    s.sun ? `Luz: ${s.sun.sunrise}–${s.sun.sunset}` : "",
    p.message ? `\n${p.message}\n— ${p.sentByName}` : "",
    "",
    "Secuencias:",
    ...s.scenes.map((x) => `  ${x.code}  ${x.setting}. ${x.location} · ${x.time}  (${x.pages})`),
    "",
    `Ver la orden y confirmar: ${p.url}`,
    "— Slate · Built on Filma",
  ].filter((l) => l !== "").join("\n");
}
