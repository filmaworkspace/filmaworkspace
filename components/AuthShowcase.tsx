"use client";

// Capturas de la app en el panel de acceso. Van deslizándose entre los
// entornos (Contabilidad, Equipo y Slate, con su plan y su presupuesto) y
// cada una lleva encima pequeñas acciones animadas (una aprobación, unas
// horas recibidas, una secuencia que se planifica, los exports) para que se vea la app en movimiento. Son ilustrativas.

import Image from "next/image";
import { useEffect, useState } from "react";
import { CalendarDays, Check, Clock, GripVertical, MousePointer2, Sun } from "lucide-react";

const ENVS = [
  { label: "Contabilidad", color: "#2F52E0" },
  { label: "Equipo", color: "#6BA319" },
  { label: "Slate", color: "#E2762D" },
] as const;

// Slate pasa por dos pantallas: el plan de rodaje y el presupuesto.
const SLIDES = [
  { key: "accounting", src: "/auth/accounting.webp", env: 0 },
  { key: "team", src: "/auth/team.webp", env: 1 },
  { key: "plan", src: "/auth/slate.webp", env: 2 },
  { key: "budget", src: "/auth/slate-budget.webp", env: 2 },
] as const;

const STEP_MS = 5200;

const CSS = `
@keyframes as-pop{0%{opacity:0;transform:translateY(10px) scale(.96)}100%{opacity:1;transform:none}}
@keyframes as-in-r{0%{opacity:0;transform:translateX(24px)}100%{opacity:1;transform:none}}
@keyframes as-cursor{0%{opacity:0;transform:translate(0,0)}15%{opacity:1}55%{transform:translate(var(--dx),var(--dy))}62%{transform:translate(var(--dx),var(--dy)) scale(.85)}70%,100%{opacity:1;transform:translate(var(--dx),var(--dy))}}
@keyframes as-drag{0%{opacity:0;transform:translate(0,0) rotate(0)}12%{opacity:1;transform:translate(0,0) rotate(-2deg)}70%,100%{opacity:1;transform:translate(var(--dx),var(--dy)) rotate(0)}}
@keyframes as-bar{from{width:0}to{width:var(--w)}}
.as-pop{opacity:0;animation:as-pop .6s cubic-bezier(.2,.8,.2,1) forwards}
.as-in-r{opacity:0;animation:as-in-r .6s cubic-bezier(.2,.8,.2,1) forwards}
.as-cursor{opacity:0;animation:as-cursor 2.2s cubic-bezier(.4,0,.2,1) forwards}
.as-drag{opacity:0;animation:as-drag 2.4s cubic-bezier(.4,0,.2,1) forwards}
.as-bar{animation:as-bar 1.4s cubic-bezier(.2,.8,.2,1) forwards}
@media (prefers-reduced-motion: reduce){.as-pop,.as-in-r,.as-cursor,.as-drag{animation:none;opacity:1}.as-bar{animation:none;width:var(--w)}}
`;

const card = "absolute rounded-xl border border-slate-200 bg-white shadow-[0_18px_40px_-16px_rgba(15,23,42,0.45)]";
const d = (s: number) => ({ animationDelay: `${s}s` });

function AccountingLayer() {
  return (
    <>
      <MousePointer2 className="as-cursor absolute left-[48%] top-[58%] z-20 h-5 w-5 fill-slate-900 text-white" style={{ ...d(0.4), ["--dx" as string]: "70px", ["--dy" as string]: "-110px" }} />
      <div className={`${card} as-pop right-[6%] top-[40%] w-[46%] p-3`} style={d(1.8)}>
        <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-slate-400"><span>Aprobación</span><span>PO-0004</span></div>
        <p className="mt-1 text-[13px] font-semibold text-slate-900">Rental Norte · 4.850,00 €</p>
        <div className="mt-2 flex h-7 items-center justify-center gap-1.5 rounded-full bg-[#2F52E0] text-[11.5px] font-semibold text-white"><Check size={13} /> Aprobada</div>
      </div>
      <div className={`${card} as-pop left-[5%] top-[30%] flex items-center gap-2.5 px-3 py-2`} style={d(2.6)}>
        <span className="text-[11px] font-semibold text-slate-900">04 Equipo técnico</span>
        <span className="h-1.5 w-20 overflow-hidden rounded-full bg-[#EEF2FF]"><span className="as-bar block h-full bg-[#2F52E0]" style={{ ...d(2.8), ["--w" as string]: "68%" }} /></span>
        <span className="text-[11px] text-slate-500">68 %</span>
      </div>
    </>
  );
}

function TeamLayer() {
  return (
    <>
      <div className={`${card} as-in-r right-[5%] top-[30%] w-[50%] p-3`} style={d(0.6)}>
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#6BA319] text-[11px] font-semibold text-white">S</span>
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold text-slate-900">Sara Molina</p>
            <p className="text-[10.5px] text-slate-500">Ha enviado sus horas</p>
          </div>
        </div>
        <div className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-slate-800"><Clock size={12} className="text-[#6BA319]" /> 07:30 a 19:30</div>
        <div className="as-pop mt-2 inline-flex rounded-full bg-[#FFF5EE] px-2 py-0.5 text-[10.5px] font-semibold text-[#C2561A]" style={d(1.6)}>+1 h extra de cámara</div>
      </div>
      <div className={`${card} as-pop left-[6%] top-[34%] flex items-center gap-2 px-3 py-2`} style={d(2.4)}>
        <span className="text-[11px] text-slate-500">Respondieron</span>
        <span className="text-[13px] font-semibold text-slate-900">10 de 12</span>
        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-[#EEF5E3]"><span className="as-bar block h-full bg-[#6BA319]" style={{ ...d(2.6), ["--w" as string]: "83%" }} /></span>
      </div>
    </>
  );
}

function PlanLayer() {
  return (
    <>
      <div className={`${card} as-pop right-[5%] top-[6%] flex items-center gap-2 px-3 py-2`} style={d(0.4)}>
        <CalendarDays size={13} className="text-[#E2762D]" />
        <span className="text-[11.5px] font-semibold text-slate-900">5 días de rodaje</span>
        <span className="text-[11px] text-slate-500">15 a 19 mar</span>
      </div>
      <div className="as-drag absolute left-[20%] top-[38%] z-20 flex w-[36%] items-center gap-1.5 whitespace-nowrap rounded-md border-l-[3px] border-[#E2762D] bg-[#FFF3EA] px-2 py-1.5 text-[10.5px] font-semibold text-slate-900 shadow-[0_14px_30px_-10px_rgba(15,23,42,0.5)]" style={{ ...d(0.9), ["--dx" as string]: "140px", ["--dy" as string]: "92px" }}>
        <GripVertical size={11} className="text-slate-400" /> 12 · EXT. PUERTO · AMANECER <span className="ml-auto font-medium text-slate-500">5/8</span>
      </div>
      <div className={`${card} as-pop left-[24%] top-[62%] flex items-center gap-2 px-3 py-2`} style={d(3)}>
        <Sun size={13} className="text-[#E2762D]" />
        <span className="text-[11px] text-slate-700">Día 3 · luz de 07:24 a 19:23</span>
      </div>
    </>
  );
}

function BudgetLayer() {
  return (
    <>
      <div className={`${card} as-pop right-[5%] top-[8%] w-[36%] p-3`} style={d(0.4)}>
        <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">Total presupuesto</p>
        <p className="mt-0.5 text-[20px] font-bold tracking-tight text-slate-900">636.950 €</p>
        <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[#FDEBDD]"><span className="as-bar block h-full bg-[#E2762D]" style={{ ...d(0.8), ["--w" as string]: "72%" }} /></span>
      </div>
      <div className="absolute bottom-[10%] right-[5%] flex gap-1.5">
        {[["PDF", "Presupuesto.pdf", "#E2762D"], ["XLS", "Presupuesto.xlsx", "#EE9A5E"], ["FWB", "El último faro.fwb", "#525252"]].map(([t, n, c], k) => (
          <span key={t} className={`${card} as-pop relative flex items-center gap-1.5 py-1 pl-1 pr-2.5 text-[10.5px] font-medium text-slate-800`} style={d(1.6 + k * 0.35)}>
            <span className="rounded-md px-1.5 py-1 text-[9px] font-bold text-white" style={{ backgroundColor: c }}>{t}</span>
            {n}
          </span>
        ))}
      </div>
    </>
  );
}

const LAYERS = { accounting: AccountingLayer, team: TeamLayer, plan: PlanLayer, budget: BudgetLayer };

export default function AuthShowcase() {
  // pos va de 0 a SLIDES.length; la última posición es una copia de la
  // primera para que el deslizamiento siempre vaya hacia la izquierda.
  const [pos, setPos] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [cycle, setCycle] = useState(0);
  const active = pos % SLIDES.length;

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => { setAnimate(true); setPos((p) => p + 1); setCycle((c) => c + 1); }, STEP_MS);
    return () => window.clearInterval(t);
  }, []);

  // Al llegar a la copia, salta sin animación a la primera de verdad
  useEffect(() => {
    if (pos !== SLIDES.length) return;
    const t = window.setTimeout(() => { setAnimate(false); setPos(0); }, 900);
    return () => window.clearTimeout(t);
  }, [pos]);

  const track = [...SLIDES, SLIDES[0]];

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[34%] [perspective:1800px]">
      <style>{CSS}</style>

      {/* Entorno que se está viendo */}
      <div className="absolute left-1/2 top-0 z-10 flex -translate-x-1/2 -translate-y-[calc(100%+14px)] items-center gap-1 rounded-full border border-slate-200 bg-white/80 p-1 backdrop-blur">
        {ENVS.map((s, n) => (
          <span
            key={s.label}
            className={`flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors duration-500 ${n === SLIDES[active].env ? "bg-slate-900 text-white" : "text-slate-500"}`}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: s.color }} />
            {s.label}
          </span>
        ))}
      </div>

      <div
        aria-hidden="true"
        className="absolute left-1/2 top-0 w-[86%] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_40px_80px_-30px_rgba(15,23,42,0.45)] [transform-origin:50%_0] [transform:translateX(-50%)_rotateX(16deg)]"
      >
        <div
          className={`flex ${animate ? "transition-transform duration-[900ms] ease-[cubic-bezier(.65,0,.25,1)]" : ""}`}
          style={{ transform: `translateX(-${pos * 100}%)` }}
        >
          {track.map((s, n) => {
            const Layer = LAYERS[s.key];
            return (
              <div key={n} className="relative w-full shrink-0">
                <Image src={s.src} alt="" width={1600} height={833} priority={n === 0} className="h-auto w-full" />
                {n === pos && <Layer key={cycle} />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
