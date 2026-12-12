"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Loader2, Mail } from "lucide-react";
import { LandingFooter, LandingNav } from "./Chrome";
import "./landing.css";

const EMAIL = "ventas@filmaworkspace.com";

const input =
  "h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[15px] text-slate-900 placeholder:text-slate-400 transition focus:border-[#2F52E0] focus:outline-none focus:ring-4 focus:ring-[#2F52E0]/15";
const label = "mb-1.5 block text-sm font-medium text-slate-700";

export default function ContactPage() {
  const [form, setForm] = useState({ name: "", email: "", company: "", phone: "", message: "", website: "" });
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setState("sending");
    try {
      const res = await fetch("/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `No hemos podido enviarlo. Escríbenos a ${EMAIL}.`);
      setState("sent");
    } catch (err) {
      setError((err as Error).message);
      setState("idle");
    }
  };

  return (
    <>
      <div className="lp"><LandingNav /></div>

      <main id="contenido" className="relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute -left-40 top-40 h-[480px] w-[560px] rounded-full bg-[rgba(47,82,224,0.16)] blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -right-40 top-72 h-[420px] w-[480px] rounded-full bg-[rgba(226,118,45,0.12)] blur-3xl" />

        <div className="relative mx-auto grid max-w-[1100px] gap-12 px-5 pb-24 pt-20 sm:px-8 lg:grid-cols-[1fr_480px] lg:gap-20 lg:pt-28">
          <div className="lg:pt-6">
            <h1 className="text-balance text-[40px] font-bold leading-[1.02] tracking-[-0.04em] text-slate-950 sm:text-[56px]">
              Hablemos de tu{" "}
              <span className="bg-gradient-to-r from-[#2F52E0] via-[#7B61FF] to-[#E2762D] bg-clip-text text-transparent">producción.</span>
            </h1>
            <p className="mt-5 max-w-[420px] text-balance text-lg leading-relaxed text-slate-600">
              Te enseñamos Filma con un proyecto como el tuyo y resolvemos tus dudas.
            </p>
            <a
              href={`mailto:${EMAIL}`}
              className="mt-10 inline-flex items-center gap-3 rounded-2xl border border-slate-200 bg-white/80 py-3 pl-3 pr-5 backdrop-blur transition hover:border-slate-300"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#2F52E0]"><Mail size={18} /></span>
              <span>
                <span className="block text-xs text-slate-500">Escríbenos</span>
                <span className="block text-[15px] font-semibold text-slate-900">{EMAIL}</span>
              </span>
            </a>
          </div>

          <div className="rounded-[28px] border border-slate-200/80 bg-white p-6 shadow-[0_40px_80px_-40px_rgba(15,23,42,0.35)] sm:p-8">
            {state === "sent" ? (
              <div className="flex min-h-[420px] flex-col items-center justify-center text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#2F52E0] text-white"><Check size={26} /></span>
                <h2 className="mt-5 text-2xl font-bold tracking-tight text-slate-950">Mensaje enviado</h2>
                <p className="mt-2 max-w-[300px] text-balance text-slate-600">Te escribimos a {form.email} muy pronto.</p>
                <Link href="/" className="mt-8 inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-100">
                  <ArrowLeft size={15} /> Volver al inicio
                </Link>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="c-name" className={label}>Nombre</label>
                    <input id="c-name" required autoComplete="name" className={input} value={form.name} onChange={set("name")} />
                  </div>
                  <div>
                    <label htmlFor="c-email" className={label}>Email</label>
                    <input id="c-email" type="email" required autoComplete="email" className={input} value={form.email} onChange={set("email")} />
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="c-company" className={label}>Productora</label>
                    <input id="c-company" autoComplete="organization" className={input} value={form.company} onChange={set("company")} />
                  </div>
                  <div>
                    <label htmlFor="c-phone" className={label}>Teléfono <span className="font-normal text-slate-400">(opcional)</span></label>
                    <input id="c-phone" type="tel" autoComplete="tel" className={input} value={form.phone} onChange={set("phone")} />
                  </div>
                </div>
                <div>
                  <label htmlFor="c-msg" className={label}>¿En qué estás trabajando?</label>
                  <textarea id="c-msg" required rows={5} className={`${input} h-auto resize-none py-3`} value={form.message} onChange={set("message")} />
                </div>
                {/* Trampa para bots: oculta a las personas */}
                <input tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" value={form.website} onChange={set("website")} />

                {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}

                <button
                  type="submit"
                  disabled={state === "sending"}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[#2F52E0] text-sm font-semibold text-white shadow-[0_10px_24px_-12px_rgba(47,82,224,0.8)] transition hover:-translate-y-px hover:bg-[#2846C4] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#2F52E0]/25 disabled:translate-y-0 disabled:opacity-60"
                >
                  {state === "sending" ? <><Loader2 size={16} className="animate-spin" /> Enviando</> : "Pedir una demo"}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>

      <div className="lp"><LandingFooter /></div>
    </>
  );
}
