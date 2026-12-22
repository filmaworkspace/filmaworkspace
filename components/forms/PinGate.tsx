"use client";

// Pantalla de código de acceso de los formularios públicos. Mismo lenguaje
// que la ficha de alta: tarjeta de móvil, cabecera de color y casillas grandes.
// Un único input real (pegar, autocompletar del SMS/email y teclado numérico
// funcionan solos) dibujado como cuatro casillas.

import { useEffect, useRef, useState } from "react";

const LEN = 4;

export default function PinGate({ kicker, title, subtitle, from, accent = "green", onCheck }: {
  kicker: string;          // "Ficha de alta · El último faro"
  title: string;           // "Hola, Nerea"
  subtitle?: string;       // "Maquilladora · Maquillaje"
  from?: string;           // quién envió el código
  accent?: "green" | "dark";
  onCheck: (pin: string) => boolean;
}) {
  const [pin, setPin] = useState("");
  const [state, setState] = useState<"idle" | "error" | "ok">("idle");
  const [shake, setShake] = useState(0);
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { const t = setTimeout(() => input.current?.focus(), 350); return () => clearTimeout(t); }, []);

  const submit = (v: string) => {
    if (v.length < LEN) return;
    if (onCheck(v)) { setState("ok"); return; }
    setState("error"); setShake((n) => n + 1);
    setTimeout(() => { setPin(""); input.current?.focus(); }, 450);
  };

  const change = (raw: string) => {
    if (state === "ok") return;
    const v = raw.replace(/\D/g, "").slice(0, LEN);
    setPin(v);
    if (state === "error" && v) setState("idle");
    if (v.length === LEN) setTimeout(() => submit(v), 120);
  };

  const header = accent === "green"
    ? "bg-[linear-gradient(150deg,#4E7E0F,#6BA319_65%,#86B83A)]"
    : "bg-[linear-gradient(150deg,#0B0F1A,#1E2638_70%,#2B3550)]";

  return (
    <div className="min-h-[100dvh] bg-[#E9EBF0] sm:py-8">
      <style>{CSS}</style>
      <div className="pg relative mx-auto flex min-h-[100dvh] max-w-[480px] flex-col overflow-hidden bg-[#F4F5F8] sm:min-h-[720px] sm:rounded-[32px] sm:shadow-[0_30px_80px_-30px_rgba(15,23,42,.35)]">
        <header className={`relative overflow-hidden px-6 pb-7 pt-9 text-white ${header}`}>
          <div className="pg-glow" />
          <p className="relative text-[12px] font-medium uppercase tracking-[.08em] text-white/70">{kicker}</p>
          <h1 className="relative mt-1 text-[26px] font-bold leading-tight">{title}</h1>
          {subtitle && <p className="relative mt-0.5 text-[14px] text-white/85">{subtitle}</p>}
        </header>

        <main className="flex flex-1 flex-col px-4 pt-4">
          <section className="pg-in rounded-[22px] bg-white px-5 pb-6 pt-6 text-center">
            <h2 className="text-[20px] font-bold text-[#0B0F1A]">Código de acceso</h2>
            <p className="mx-auto mt-1 max-w-[280px] text-[14px] leading-relaxed text-slate-500">
              {from ? <>Escribe los 4 dígitos que te ha enviado <span className="font-semibold text-slate-700">{from}</span></> : "Escribe los 4 dígitos que te han enviado"}
            </p>

            <label key={shake} className={`relative mx-auto mt-6 flex w-fit cursor-text gap-2.5 ${state === "error" ? "pg-shake" : ""}`}>
              <input ref={input} value={pin} onChange={(e) => change(e.target.value)}
                onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                onKeyDown={(e) => { if (e.key === "Enter") submit(pin); }}
                inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={LEN}
                aria-label="Código de acceso de 4 dígitos" aria-invalid={state === "error"}
                className="absolute inset-0 h-full w-full cursor-text opacity-0" />
              {Array.from({ length: LEN }).map((_, i) => {
                const ch = pin[i];
                const active = focused && state !== "ok" && (i === pin.length || (i === LEN - 1 && pin.length === LEN));
                const tone = state === "ok" ? "border-[#6BA319] bg-[#F6FAEE] text-[#3F6A0B]"
                  : state === "error" ? "border-rose-300 bg-rose-50 text-rose-600"
                  : active ? "border-[#0B0F1A] bg-white text-[#0B0F1A]"
                  : ch ? "border-[#E3E6EB] bg-white text-[#0B0F1A]" : "border-[#EEF0F3] bg-[#F8F9FB] text-[#0B0F1A]";
                return (
                  <span key={i} aria-hidden style={state === "ok" ? { animationDelay: `${i * 60}ms` } : undefined}
                    className={`relative flex h-[68px] w-[58px] items-center justify-center rounded-[16px] border-2 text-[28px] font-bold tabular-nums transition-colors duration-150 ${tone} ${state === "ok" ? "pg-ok" : ""}`}>
                    {ch ? <span className="pg-tick">{ch}</span> : active ? <span className="pg-caret h-7 w-[2px] rounded-full bg-[#0B0F1A]" /> : null}
                  </span>
                );
              })}
            </label>

            <p className={`mt-3 h-5 text-[13px] ${state === "error" ? "text-rose-600" : state === "ok" ? "text-[#4E7E0F]" : "text-slate-400"}`} role="status" aria-live="polite">
              {state === "error" ? "Código incorrecto. Prueba otra vez." : state === "ok" ? "Correcto" : ""}
            </p>

            <button type="button" onClick={() => submit(pin)} disabled={pin.length < LEN || state === "ok"}
              className={`mt-3 flex h-[54px] w-full items-center justify-center rounded-[14px] text-[15px] font-semibold text-white transition-[transform,opacity,background-color] active:scale-[.97] ${state === "ok" ? "bg-[#6BA319]" : "bg-[#0B0F1A] disabled:opacity-35"}`}>
              {state === "ok" ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : "Entrar"}
            </button>
          </section>

          <p className="mx-auto mt-4 max-w-[300px] text-center text-[12.5px] leading-relaxed text-slate-500">
            El código está en el mismo email o mensaje que el enlace. Si no lo encuentras, pídeselo a {from || "quien te lo envió"}.
          </p>
          <p className="mt-auto pb-5 pt-8 text-center text-[11px] text-slate-400">Conexión segura · Este enlace es personal</p>
        </main>
      </div>
    </div>
  );
}

const CSS = `
.pg .pg-glow{position:absolute;inset:-40% -20% auto auto;width:320px;height:320px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.22),transparent 65%);animation:pg-drift 12s ease-in-out infinite alternate;pointer-events:none}
@keyframes pg-drift{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(-40px,30px,0) scale(1.15)}}
.pg .pg-in{animation:pg-in .4s cubic-bezier(.2,.8,.2,1) both}
@keyframes pg-in{from{opacity:0;transform:translateY(10px) scale(.98)}}
.pg .pg-tick{animation:pg-tick .18s cubic-bezier(.3,1.6,.5,1)}
@keyframes pg-tick{from{transform:scale(.5);opacity:0}}
.pg .pg-caret{animation:pg-blink 1s steps(1) infinite}
@keyframes pg-blink{50%{opacity:0}}
.pg .pg-shake{animation:pg-shake .4s}
@keyframes pg-shake{20%,60%{transform:translateX(-7px)}40%,80%{transform:translateX(7px)}}
.pg .pg-ok{animation:pg-ok .35s cubic-bezier(.3,1.6,.5,1) both}
@keyframes pg-ok{50%{transform:translateY(-5px)}}
@media (prefers-reduced-motion:reduce){.pg *{animation:none!important;transition:none!important}}
`;
