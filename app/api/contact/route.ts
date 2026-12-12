import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/firebase-admin";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/emails/send";
import { emailLayout, esc } from "@/lib/emails/layout";

// Formulario público de contacto (/contacto): guarda la solicitud y la envía
// a ventas, con respuesta directa a quien escribe.
const TO = "ventas@filmaworkspace.com";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));

  // Campo trampa: las personas no lo ven; si llega relleno, se da por bueno sin hacer nada.
  if (clean(body.website, 200)) return NextResponse.json({ ok: true });

  const name = clean(body.name, 120);
  const email = clean(body.email, 200).toLowerCase();
  const company = clean(body.company, 160);
  const phone = clean(body.phone, 40);
  const message = clean(body.message, 4000);

  if (!name || !EMAIL_RE.test(email) || !message) {
    return NextResponse.json({ error: "Revisa el nombre, el email y el mensaje." }, { status: 400 });
  }

  if (!(await rateLimit(`contact:${clientIp(req)}`, 5, 60 * 60 * 1000))) {
    return NextResponse.json({ error: `Has enviado varias solicitudes seguidas. Escríbenos a ${TO}.` }, { status: 429 });
  }

  const ref = await db.collection("contactRequests").add({
    name, email, company, phone, message,
    status: "new",
    createdAt: FieldValue.serverTimestamp(),
  });

  const rows = [["Nombre", name], ["Email", email], ["Productora", company], ["Teléfono", phone]]
    .filter(([, v]) => v)
    .map(([k, v]) => `<tr><td style="padding:4px 16px 4px 0;color:#64748b">${k}</td><td style="padding:4px 0;color:#0f172a">${esc(v)}</td></tr>`)
    .join("");
  const html = emailLayout({
    title: "Nueva solicitud de demo",
    heading: "Nueva solicitud de demo",
    body: `<table style="font-size:14px;border-collapse:collapse">${rows}</table>
      <p style="margin:20px 0 0;font-size:14px;line-height:1.6;color:#0f172a;white-space:pre-wrap">${esc(message)}</p>`,
  });
  const text = `Nombre: ${name}\nEmail: ${email}\nProductora: ${company || "-"}\nTeléfono: ${phone || "-"}\n\n${message}`;

  try {
    const res = await sendEmail(
      { to: TO, subject: `Solicitud de demo · ${company || name}`, html, text, replyTo: email, tags: [{ name: "type", value: "contact" }] },
      undefined,
      { contactRequestId: ref.id },
    );
    if (res.error) throw new Error(res.error.message);
  } catch (err) {
    console.error("[contact]", (err as Error)?.message);
    await ref.update({ status: "email_failed" }).catch(() => {});
    return NextResponse.json({ error: `No hemos podido enviarlo. Escríbenos a ${TO}.` }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}
