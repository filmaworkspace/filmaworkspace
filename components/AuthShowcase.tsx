"use client";

// Capturas de la app en el panel de acceso. Van pasando entre los
// entornos (Contabilidad, Equipo y Slate, con su plan y su presupuesto) y
// cada una lleva encima pequeñas acciones animadas (una aprobación, unas
// horas recibidas, una secuencia que se planifica, los exports) para que se vea la app en movimiento. Son ilustrativas.

import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
      <div className={`${card} as-pop left-[3%] top-[76%] flex items-center gap-2 px-3 py-2`} style={d(3)}>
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

// Luz de fondo de cada entorno: un tono principal y otro más suave.
const GLOW = [
  ["rgba(47,82,224,0.24)", "rgba(123,97,255,0.14)"],
  ["rgba(107,163,25,0.24)", "rgba(134,184,58,0.14)"],
  ["rgba(226,118,45,0.22)", "rgba(238,154,94,0.16)"],
] as const;

// Colores del degradado del titular («en un solo lugar.») en cada entorno.
const HUE = [
  ["#2F52E0", "#7B61FF"],
  ["#4E8A12", "#86B83A"],
  ["#D9651C", "#F0A060"],
] as const;

export default function AuthShowcase() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [cycle, setCycle] = useState(0);
  const [paused, setPaused] = useState(false);
  const env = SLIDES[active].env;

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPaused(true);
  }, []);

  useEffect(() => {
    if (paused) return;
    const t = window.setTimeout(() => { setActive((a) => (a + 1) % SLIDES.length); setCycle((c) => c + 1); }, STEP_MS);
    return () => window.clearTimeout(t);
  }, [active, paused]);

  // El titular vive en AuthShell: se le pasa el color por variables CSS del panel.
  useEffect(() => {
    const aside = rootRef.current?.closest("aside");
    if (!aside) return;
    aside.style.setProperty("--env-a", HUE[env][0]);
    aside.style.setProperty("--env-b", HUE[env][1]);
  }, [env]);

  const go = (e: number) => {
    const n = SLIDES.findIndex((s) => s.env === e);
    if (n === active || SLIDES[active].env === e) return;
    setActive(n);
    setCycle((c) => c + 1);
  };

  // Fondo del selector: se mide la etiqueta activa y se desliza hasta ella
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = tabs.current[env];
      if (el) setPill({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [env]);

  return (
    <>
      {/* Luz de fondo con el color del entorno */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-0">
        <div className="absolute -left-24 bottom-0 h-[420px] w-[520px] rounded-full blur-3xl transition-[background-color,transform] duration-[1400ms] ease-out" style={{ backgroundColor: GLOW[env][0], transform: `translateX(${env * 40}px)` }} />
        <div className="absolute -right-24 bottom-10 h-[380px] w-[460px] rounded-full blur-3xl transition-[background-color,transform] duration-[1400ms] ease-out" style={{ backgroundColor: GLOW[env][1], transform: `translateX(${-env * 30}px)` }} />
      </div>

      <div ref={rootRef} className="absolute inset-x-0 bottom-0 h-[34%] [perspective:1800px]">
        <style>{CSS}</style>

        {/* Selector de entorno: el fondo oscuro se desliza entre los nombres */}
        <div className="absolute left-1/2 top-0 z-10 flex -translate-x-1/2 -translate-y-[calc(100%+14px)] items-center rounded-full border border-slate-200 bg-white/80 p-1 backdrop-blur">
          {pill && (
            <span
              aria-hidden="true"
              className="absolute top-1 h-7 rounded-full transition-[left,width,background-color] duration-700 ease-[cubic-bezier(.65,0,.25,1)]"
              style={{ left: pill.left, width: pill.width, backgroundColor: ENVS[env].color }}
            />
          )}
          {ENVS.map((s, n) => (
            <button
              key={s.label}
              type="button"
              tabIndex={-1}
              ref={(el) => { tabs.current[n] = el; }}
              onClick={() => { go(n); setPaused(false); }}
              className={`relative z-10 flex h-7 items-center rounded-full px-3.5 text-xs font-medium transition-colors duration-500 ${n === env ? "text-white" : "text-slate-500 hover:text-slate-800"}`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-0 w-[86%] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_40px_80px_-30px_rgba(15,23,42,0.45)] [transform-origin:50%_0] [transform:translateX(-50%)_rotateX(16deg)]"
        >
          {SLIDES.map((s, n) => {
            const Layer = LAYERS[s.key];
            const on = n === active;
            return (
              <div
                key={s.key}
                className={`${n === 0 ? "relative" : "absolute inset-0"} transition-[opacity,transform,filter] duration-[1100ms] ease-[cubic-bezier(.22,1,.36,1)]`}
                style={{
                  opacity: on ? 1 : 0,
                  transform: on ? "none" : "translateY(14px) scale(0.975)",
                  filter: on ? "none" : "blur(6px)",
                  zIndex: on ? 2 : 1,
                }}
              >
                <Image src={s.src} alt="" width={1600} height={833} priority={n === 0} className="h-auto w-full" />
                {on && <Layer key={cycle} />}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
