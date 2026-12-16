"use client";

// ─── Pantalla de bienvenida ──────────────────────────────────────────────────
// Cuando alguien entra sin proyectos, el marco del dashboard hace de pantalla
// de cine. Primer rollo, en azul: el logo de Filma con la palabra WORKSPACE,
// que va pasando a ACCOUNTING y TEAM (los entornos viven dentro del
// workspace). Corte con claqueta y segundo rollo, en naranja: Slate.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { auth } from "@/lib/firebase";
import { coverGradient } from "@/lib/projectCover";
import SlateLogo from "@/components/slate/SlateLogo";

const SLATE_GRADIENT =
  "radial-gradient(60% 70% at 85% 15%, rgba(252,196,140,0.85) 0%, transparent 70%)," +
  "radial-gradient(55% 60% at 10% 95%, rgba(236,140,80,0.7) 0%, transparent 70%)," +
  "radial-gradient(70% 80% at 30% 30%, rgba(226,118,45,0.6) 0%, transparent 70%)," +
  "linear-gradient(160deg, #A8582A 0%, #874019 45%, #5C2A0F 100%)";

const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

const WORDS = ["Workspace", "Accounting", "Team"];

// Fases: [duración ms, palabra del workspace]
type Phase = "hello" | "ws" | "acc" | "team" | "ws2" | "clap" | "slate" | "out";
const PLAN: [Phase, number][] = [
  ["hello", 2200],
  ["ws", 2000],
  ["acc", 1900],
  ["team", 1900],
  ["ws2", 1300],
  ["clap", 620],
  ["slate", 4200],
  ["out", 1000],
];
const SLOT: Partial<Record<Phase, number>> = { ws: 0, acc: 1, team: 2, ws2: 0 };

export default function WelcomeScreen() {
  const [step, setStep] = useState(0);
  const [loop, setLoop] = useState(0);
  const [first, setFirst] = useState("");
  const phase = PLAN[step][0];

  useEffect(() => {
    const name = auth.currentUser?.displayName?.trim() ?? "";
    setFirst(name.split(/\s+/)[0] ?? "");
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      if (step === PLAN.length - 1) { setStep(1); setLoop((l) => l + 1); }
      else setStep(step + 1);
    }, PLAN[step][1]);
    return () => window.clearTimeout(id);
  }, [step]);

  const inFilma = SLOT[phase] !== undefined;
  const orange = phase === "slate";

  return (
    <div className="fw-screen relative overflow-hidden rounded-2xl bg-[#0B0F1A]" role="img" aria-label="Filma Workspace: Accounting, Team y Slate">
      {/* Fondos cruzados */}
      <div className="absolute inset-0" style={{ background: coverGradient() }} />
      <div className="absolute inset-0 transition-opacity duration-[900ms] ease-out" style={{ background: SLATE_GRADIENT, opacity: orange ? 1 : 0 }} />

      {/* Haz del proyector, grano y viñeta */}
      <div className="fw-beam pointer-events-none absolute inset-0" />
      <div className="fw-grain pointer-events-none absolute -inset-[40px] opacity-[0.09] mix-blend-overlay" style={{ backgroundImage: GRAIN }} />
      <div className="pointer-events-none absolute inset-0" style={{ boxShadow: "inset 0 0 120px 20px rgba(0,0,0,0.35)" }} />

      <div aria-hidden="true" className="relative flex aspect-[16/5] min-h-[220px] items-center justify-center px-6">
        {/* Saludo */}
        {phase === "hello" && (
          <p key="hello" className="fw-in fw-out-late text-4xl font-semibold tracking-tight text-white sm:text-5xl" style={{ animationDuration: "900ms, 500ms", animationDelay: "0ms, 1700ms" }}>
            {first ? `Hola, ${first}` : "Hola"}
          </p>
        )}

        {/* Filma + palabra que rueda */}
        {inFilma && <FilmaMark key={`f${loop}`} slot={SLOT[phase]!} leaving={phase === "ws2"} />}

        {/* Slate */}
        {(phase === "slate" || phase === "out") && (
          <div key={`s${loop}`} className={phase === "out" ? "fw-fade-out" : "fw-in"}>
            <SlateLogo variant="full" color="#FFFFFF" tagColor="rgba(255,255,255,0.6)" className="h-12 w-auto sm:h-[72px]" />
          </div>
        )}
      </div>

      {/* Claqueta: baja, golpea y se va */}
      {(phase === "clap" || phase === "slate") && <div key={`c${loop}`} className="fw-clap pointer-events-none absolute left-0 top-0 h-[17%] w-full" />}
      {phase === "slate" && <div key={`x${loop}`} className="fw-flash pointer-events-none absolute inset-0 bg-white" />}

      <style jsx>{`
        .fw-screen :global(.fw-in) { animation: fw-focus 900ms cubic-bezier(0.2, 0.7, 0.2, 1) both; }
        .fw-screen :global(.fw-out-late) { animation-name: fw-focus, fw-leave; animation-fill-mode: both, forwards; }
        .fw-screen :global(.fw-fade-out) { animation: fw-leave 700ms ease-in forwards; }
        .fw-screen :global(.fw-leaving) { animation: fw-leave 500ms ease-in 800ms forwards; }
        @keyframes fw-focus {
          0% { opacity: 0; filter: blur(14px); transform: scale(1.05); }
          100% { opacity: 1; filter: blur(0); transform: scale(1); }
        }
        @keyframes fw-leave {
          to { opacity: 0; filter: blur(8px); transform: scale(0.985); }
        }
        .fw-screen :global(.fw-slot) { transition: width 650ms cubic-bezier(0.65, 0, 0.35, 1); }
        .fw-screen :global(.fw-roll) { transition: transform 650ms cubic-bezier(0.65, 0, 0.35, 1); }
        .fw-clap {
          transform-origin: 0 100%;
          background: repeating-linear-gradient(-55deg, rgba(255, 255, 255, 0.92) 0 34px, rgba(11, 15, 26, 0.9) 34px 68px);
          box-shadow: 0 6px 24px rgba(0, 0, 0, 0.25);
          animation: fw-clap 1150ms cubic-bezier(0.55, 0, 0.45, 1) forwards;
        }
        @keyframes fw-clap {
          0% { opacity: 0; transform: translateY(-30%) rotate(-11deg); }
          18% { opacity: 1; transform: translateY(0) rotate(-11deg); }
          52% { transform: translateY(0) rotate(0deg); animation-timing-function: ease-out; }
          56% { transform: translateY(2px) rotate(0.4deg); }
          70% { opacity: 1; transform: translateY(0) rotate(0deg); animation-timing-function: ease-in; }
          100% { opacity: 0; transform: translateY(-110%) rotate(0deg); }
        }
        .fw-flash { animation: fw-flash 420ms ease-out forwards; }
        @keyframes fw-flash { from { opacity: 0.35; } to { opacity: 0; } }
        .fw-beam {
          background: radial-gradient(45% 80% at 50% -10%, rgba(255, 255, 255, 0.16) 0%, transparent 70%);
          animation: fw-flicker 5s steps(1, end) infinite, fw-sway 14s ease-in-out infinite alternate;
        }
        @keyframes fw-flicker {
          0%, 100% { opacity: 1; }
          31% { opacity: 0.86; }
          33% { opacity: 1; }
          67% { opacity: 0.92; }
          68% { opacity: 1; }
        }
        @keyframes fw-sway { from { transform: translateX(-6%); } to { transform: translateX(6%); } }
        .fw-grain { animation: fw-grain 0.9s steps(6) infinite; }
        @keyframes fw-grain {
          0% { transform: translate(0, 0); }
          20% { transform: translate(-18px, 12px); }
          40% { transform: translate(14px, -20px); }
          60% { transform: translate(-10px, -8px); }
          80% { transform: translate(20px, 16px); }
          100% { transform: translate(0, 0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .fw-screen :global(.fw-in), .fw-screen :global(.fw-out-late), .fw-screen :global(.fw-fade-out), .fw-screen :global(.fw-leaving) { animation-name: none; filter: none; transform: none; }
          .fw-screen :global(.fw-slot), .fw-screen :global(.fw-roll) { transition: none; }
          .fw-clap, .fw-flash { display: none; }
          .fw-beam, .fw-grain { animation: none; }
        }
      `}</style>
    </div>
  );
}

/** FILMA + una ranura que rueda entre WORKSPACE, ACCOUNTING y TEAM. */
function FilmaMark({ slot, leaving }: { slot: number; leaving: boolean }) {
  const measure = useRef<(HTMLSpanElement | null)[]>([]);
  const [widths, setWidths] = useState<number[]>([]);

  useLayoutEffect(() => {
    const read = () => setWidths(measure.current.map((el) => el?.offsetWidth ?? 0));
    read();
    document.fonts?.ready.then(read).catch(() => {});
  }, []);

  return (
    <div className={`fw-in flex items-end gap-[0.32em] text-[30px] sm:text-[48px] ${leaving ? "fw-leaving" : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="" className="h-[1.3em] w-auto" />
      <span
        className="fw-slot relative block h-[1em] overflow-hidden leading-none"
        style={{ width: widths[slot] ? `${widths[slot]}px` : "auto", marginBottom: "0.02em" }}
      >
        <span className="fw-roll flex flex-col" style={{ transform: `translateY(-${slot}em)` }}>
          {WORDS.map((w, i) => (
            <span
              key={w}
              ref={(el) => { measure.current[i] = el; }}
              className="block h-[1em] whitespace-nowrap text-[1em] font-semibold uppercase leading-none tracking-[0.01em] text-white"
              style={{ width: "max-content" }}
            >
              {w}
            </span>
          ))}
        </span>
      </span>
    </div>
  );
}
