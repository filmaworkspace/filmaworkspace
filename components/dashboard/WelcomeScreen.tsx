"use client";

// ─── Pantalla de bienvenida ──────────────────────────────────────────────────
// Cuando alguien entra sin proyectos, el marco del dashboard hace de pantalla.
// Una sola línea tipográfica: "Filma" fijo y la palabra que cambia
// (Workspace, Accounting, Team). Después el fondo funde al naranja de Slate y
// aparece su logo. Sin más elementos.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { auth } from "@/lib/firebase";
import { coverGradient } from "@/lib/projectCover";
import SlateLogo from "@/components/slate/SlateLogo";

const SLATE_GRADIENT =
  "radial-gradient(60% 70% at 85% 15%, rgba(252,196,140,0.85) 0%, transparent 70%)," +
  "radial-gradient(55% 60% at 10% 95%, rgba(236,140,80,0.7) 0%, transparent 70%)," +
  "radial-gradient(70% 80% at 30% 30%, rgba(226,118,45,0.6) 0%, transparent 70%)," +
  "linear-gradient(160deg, #A8582A 0%, #874019 45%, #5C2A0F 100%)";

const WORDS = ["Workspace", "Accounting", "Team"];

type Phase = "hello" | "ws" | "acc" | "team" | "slate";
const PLAN: [Phase, number][] = [
  ["hello", 2400],
  ["ws", 2600],
  ["acc", 2200],
  ["team", 2200],
  ["slate", 4200],
];
const SLOT: Partial<Record<Phase, number>> = { ws: 0, acc: 1, team: 2 };

export default function WelcomeScreen() {
  const [step, setStep] = useState(0);
  const [first, setFirst] = useState("");
  const phase = PLAN[step][0];
  const slot = SLOT[phase];

  useEffect(() => {
    const name = auth.currentUser?.displayName?.trim() ?? "";
    setFirst(name.split(/\s+/)[0] ?? "");
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => setStep((s) => (s === PLAN.length - 1 ? 1 : s + 1)), PLAN[step][1]);
    return () => window.clearTimeout(id);
  }, [step]);

  return (
    <div className="fw-screen relative overflow-hidden rounded-2xl bg-[#0B0F1A]" role="img" aria-label="Filma Workspace: Accounting, Team y Slate">
      <div className="absolute inset-0" style={{ background: coverGradient() }} />
      <div className="absolute inset-0 transition-opacity duration-[1600ms] ease-in-out" style={{ background: SLATE_GRADIENT, opacity: phase === "slate" ? 1 : 0 }} />

      <div aria-hidden="true" className="relative grid aspect-[16/5] min-h-[220px] place-items-center px-6">
        <Layer on={phase === "hello"}>
          <span className="fw-type">{first ? `Hola, ${first}` : "Hola"}</span>
        </Layer>

        <Layer on={slot !== undefined}>
          <FilmaLine slot={slot ?? 0} />
        </Layer>

        <Layer on={phase === "slate"} delay={500}>
          <SlateLogo variant="full" color="#FFFFFF" tagColor="rgba(255,255,255,0.6)" className="h-11 w-auto sm:h-16" />
        </Layer>
      </div>

      <style jsx>{`
        .fw-screen :global(.fw-type) {
          font-size: clamp(28px, 3.8vw, 46px);
          font-weight: 600;
          letter-spacing: -0.025em;
          line-height: 1.1;
          color: #fff;
          white-space: nowrap;
        }
        @media (prefers-reduced-motion: reduce) {
          .fw-screen :global(*) { transition-duration: 1ms !important; transition-delay: 0ms !important; }
        }
      `}</style>
    </div>
  );
}

/** Capa centrada que aparece y desaparece con un desenfoque suave. */
function Layer({ on, delay = 0, children }: { on: boolean; delay?: number; children: React.ReactNode }) {
  return (
    <div
      className="col-start-1 row-start-1"
      style={{
        opacity: on ? 1 : 0,
        filter: on ? "blur(0)" : "blur(8px)",
        transition: `opacity 900ms ease ${on ? delay + 250 : 0}ms, filter 900ms ease ${on ? delay + 250 : 0}ms`,
      }}
    >
      {children}
    </div>
  );
}

/** "Filma" fijo y la palabra que cambia, con el conjunto siempre centrado. */
function FilmaLine({ slot }: { slot: number }) {
  const refs = useRef<(HTMLSpanElement | null)[]>([]);
  const [widths, setWidths] = useState<number[]>([]);

  useLayoutEffect(() => {
    const read = () => setWidths(refs.current.map((el) => el?.offsetWidth ?? 0));
    read();
    document.fonts?.ready.then(read).catch(() => {});
  }, []);

  return (
    <span className="fw-type inline-flex items-baseline">
      <span>Filma</span>
      <span
        className="ml-[0.26em] inline-grid"
        style={{ width: widths[slot] ? `${widths[slot]}px` : "auto", transition: "width 700ms cubic-bezier(0.65,0,0.35,1)" }}
      >
        {WORDS.map((w, i) => (
          <span
            key={w}
            ref={(el) => { refs.current[i] = el; }}
            className="justify-self-start"
            style={{
              gridArea: "1 / 1",
              width: "max-content",
              opacity: i === slot ? 1 : 0,
              filter: i === slot ? "blur(0)" : "blur(6px)",
              transform: i === slot ? "translateY(0)" : i < slot ? "translateY(-0.25em)" : "translateY(0.25em)",
              transition: "opacity 600ms ease, filter 600ms ease, transform 700ms cubic-bezier(0.2,0.7,0.2,1)",
              color: i === 0 ? "#fff" : "rgba(255,255,255,0.92)",
            }}
          >
            {w}
          </span>
        ))}
      </span>
    </span>
  );
}
