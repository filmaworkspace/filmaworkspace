// ─── Invitación a un proyecto de Slate ───────────────────────────────────────
// Plantilla propia de Slate (no la de Filma): cabecera negra con el nombre de
// Slate en texto (se ve aunque el cliente bloquee imágenes), filo de luz de
// tungsteno, tarjeta del proyecto y botón naranja. Todo dato del usuario pasa
// por esc()/safeUrl().

import { esc, safeUrl } from "./layout";

const ACCENT = "#E2762D";
const ACCENT_LIGHT = "#EE9A5E";
const INK = "#121212";
const TEXT = "#3F3F46";
const MUTED = "#71717A";
const LINE = "#E7E5E4";
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,'Helvetica Neue',Helvetica,Arial,sans-serif";

export interface SlateInviteProps {
  invitedByName: string;
  invitedByEmail: string;
  inviteeEmail: string;
  projectName: string;
  /** "Largometraje · Desarrollo" */
  projectMeta?: string;
  logline?: string;
  posterUrl?: string | null;
  acceptUrl: string;
  hasAccount: boolean;
}

export function slateInviteSubject({ invitedByName, projectName }: Pick<SlateInviteProps, "invitedByName" | "projectName">) {
  return `${invitedByName} te ha invitado a «${projectName}» en Slate`;
}

export function slateInviteHtml(p: SlateInviteProps): string {
  const initial = esc((p.projectName || "S").trim().charAt(0).toUpperCase());
  const poster = p.posterUrl && /^https:\/\//.test(p.posterUrl)
    ? `<img src="${safeUrl(p.posterUrl)}" width="76" height="108" alt="" style="display:block;width:76px;height:108px;object-fit:cover;border-radius:8px;border:0;" />`
    : `<div style="width:76px;height:108px;border-radius:8px;background-color:#5C2811;background-image:linear-gradient(160deg,#F4BA80 0%,#8A3C17 45%,#3A1D10 100%);text-align:center;line-height:108px;font-size:34px;font-weight:700;color:#FFFFFF;">${initial}</div>`;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <title>${esc(slateInviteSubject(p))}</title>
</head>
<body style="margin:0;padding:0;background:#EEECE9;font-family:${FONT};-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(p.invitedByName)} quiere trabajar contigo en ${esc(p.projectName)}.</div>
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#EEECE9;padding:36px 12px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:580px;background:#FFFFFF;border-radius:16px;overflow:hidden;">

        <!-- Cabecera -->
        <tr><td style="background:${INK};padding:26px 36px 0;">
          <table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr>
            <td style="font-size:24px;font-weight:800;letter-spacing:-0.5px;color:#FFFFFF;line-height:1;">SLATE</td>
            <td align="right" style="font-size:9px;font-weight:700;letter-spacing:1.6px;color:#8A8A8A;line-height:1.25;">BUILT ON<br/>FILMA</td>
          </tr></table>
          <p style="margin:34px 0 8px;font-size:11px;font-weight:700;letter-spacing:1.8px;text-transform:uppercase;color:${ACCENT_LIGHT};">Invitación a un proyecto</p>
          <h1 style="margin:0;font-size:27px;line-height:1.22;font-weight:700;letter-spacing:-0.4px;color:#FFFFFF;">${esc(p.invitedByName)} te ha invitado a trabajar en <span style="color:${ACCENT_LIGHT};">${esc(p.projectName)}</span></h1>
          <p style="margin:14px 0 30px;font-size:14.5px;line-height:1.6;color:#A1A1AA;">Guion, desglose, plan de rodaje y presupuesto en un mismo sitio. Lo que cambie uno lo ve el otro al momento.</p>
        </td></tr>
        <tr><td style="height:4px;line-height:4px;font-size:0;background-color:${ACCENT};background-image:linear-gradient(90deg,${ACCENT_LIGHT},${ACCENT});">&nbsp;</td></tr>

        <!-- Proyecto -->
        <tr><td style="padding:30px 36px 6px;">
          <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="border:1px solid ${LINE};border-radius:12px;">
            <tr>
              <td width="76" valign="top" style="padding:14px 0 14px 14px;">${poster}</td>
              <td valign="top" style="padding:16px 18px;">
                <p style="margin:0 0 3px;font-size:17px;font-weight:700;color:${INK};">${esc(p.projectName)}</p>
                ${p.projectMeta ? `<p style="margin:0 0 10px;font-size:12.5px;color:${MUTED};">${esc(p.projectMeta)}</p>` : ""}
                ${p.logline ? `<p style="margin:0;font-size:13.5px;line-height:1.55;color:${TEXT};font-style:italic;">${esc(p.logline)}</p>` : ""}
              </td>
            </tr>
          </table>
        </td></tr>

        <!-- Botón -->
        <tr><td style="padding:22px 36px 8px;">
          <table cellpadding="0" cellspacing="0" role="presentation"><tr>
            <td style="border-radius:10px;background-color:${ACCENT};background-image:linear-gradient(180deg,${ACCENT_LIGHT},${ACCENT});">
              <a href="${safeUrl(p.acceptUrl)}" style="display:inline-block;padding:14px 26px;font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:10px;">Unirme al proyecto &rarr;</a>
            </td>
          </tr></table>
          <p style="margin:14px 0 0;font-size:13px;line-height:1.6;color:${MUTED};">
            ${p.hasAccount
              ? "Entra con tu cuenta de Filma y acepta la invitación."
              : `Necesitas una cuenta de Filma con el email ${esc(p.inviteeEmail)}. Créala gratis y vuelve a este enlace.`}
          </p>
        </td></tr>

        <!-- Detalle -->
        <tr><td style="padding:22px 36px 28px;">
          <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="border-top:1px solid ${LINE};">
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid ${LINE};font-size:12.5px;color:${MUTED};width:34%;">Te invita</td>
              <td style="padding:10px 0;border-bottom:1px solid ${LINE};font-size:12.5px;color:${INK};">${esc(p.invitedByName)} <span style="color:${MUTED};">· ${esc(p.invitedByEmail)}</span></td>
            </tr>
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid ${LINE};font-size:12.5px;color:${MUTED};">Para</td>
              <td style="padding:10px 0;border-bottom:1px solid ${LINE};font-size:12.5px;color:${INK};">${esc(p.inviteeEmail)}</td>
            </tr>
          </table>
          <p style="margin:16px 0 0;font-size:11.5px;line-height:1.6;color:#A1A1AA;">Si el botón no funciona copia este enlace: <a href="${safeUrl(p.acceptUrl)}" style="color:${MUTED};word-break:break-all;">${esc(p.acceptUrl)}</a><br/>Si no esperabas esta invitación puedes ignorar este correo.</p>
        </td></tr>

        <!-- Pie -->
        <tr><td style="background:#FAFAF9;border-top:1px solid ${LINE};padding:16px 36px;">
          <p style="margin:0;font-size:11.5px;color:#A1A1AA;"><strong style="color:${INK};letter-spacing:-0.2px;">SLATE</strong> &nbsp;·&nbsp; Desarrollo y preproducción &nbsp;·&nbsp; Built on Filma</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export function slateInviteText(p: SlateInviteProps): string {
  return [
    `${p.invitedByName} (${p.invitedByEmail}) te ha invitado a trabajar en «${p.projectName}» en Slate.`,
    p.projectMeta || "",
    p.logline ? `\n${p.logline}\n` : "",
    `Unirme al proyecto: ${p.acceptUrl}`,
    p.hasAccount ? "Entra con tu cuenta de Filma y acepta la invitación." : `Necesitas una cuenta de Filma con el email ${p.inviteeEmail}.`,
    "",
    "Si no esperabas esta invitación puedes ignorar este correo.",
    "— Slate · Built on Filma",
  ].filter((l) => l !== undefined).join("\n");
}
