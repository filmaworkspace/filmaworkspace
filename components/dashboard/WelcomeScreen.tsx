"use client";

// ─── Pantalla de bienvenida ──────────────────────────────────────────────────
// Cuando alguien entra sin proyectos, el marco del dashboard hace de pantalla.
// Saludo y tres planos en bucle: Filma Workspace › Accounting | Team › Slate (el fondo
// funde al naranja de Slate y aparece su logo).

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { coverGradient } from "@/lib/projectCover";
import SlateLogo from "@/components/slate/SlateLogo";

const SLATE_GRADIENT =
  "radial-gradient(60% 70% at 85% 15%, rgba(252,196,140,0.85) 0%, transparent 70%)," +
  "radial-gradient(55% 60% at 10% 95%, rgba(236,140,80,0.7) 0%, transparent 70%)," +
  "radial-gradient(70% 80% at 30% 30%, rgba(226,118,45,0.6) 0%, transparent 70%)," +
  "linear-gradient(160deg, #A8582A 0%, #874019 45%, #5C2A0F 100%)";

type Phase = "hello" | "workspace" | "envs" | "slate";
const PLAN: [Phase, number][] = [
  ["hello", 2400],
  ["workspace", 3000],
  ["envs", 3400],
  ["slate", 4200],
];

export default function WelcomeScreen() {
  const [step, setStep] = useState(0);
  const [first, setFirst] = useState("");
  const phase = PLAN[step][0];

  useEffect(() => {
    const name = auth.currentUser?.displayName?.trim() ?? "";
    setFirst(name.split(/\s+/)[0] ?? "");
  }, []);

  // El saludo solo sale la primera vez; el bucle vuelve a Filma Workspace
  useEffect(() => {
    const id = window.setTimeout(() => setStep((s) => (s === PLAN.length - 1 ? 1 : s + 1)), PLAN[step][1]);
    return () => window.clearTimeout(id);
  }, [step]);

  return (
    <div className="fw-screen relative overflow-hidden rounded-2xl bg-[#0B0F1A]" role="img" aria-label="Filma Workspace: Accounting, Team y Slate">
      <div className="absolute inset-0" style={{ background: coverGradient() }} />
      <div className="absolute inset-0 transition-opacity duration-[1600ms] ease-in-out" style={{ background: SLATE_GRADIENT, opacity: phase === "slate" ? 1 : 0 }} />

      <div aria-hidden="true" className="relative grid aspect-[16/5] min-h-[220px] place-items-center px-6">
        <Fade on={phase === "hello"}>
          <span className="fw-type">{first ? `Hola, ${first}` : "Hola"}</span>
        </Fade>

        <Fade on={phase === "workspace"}>
          <span className="fw-type">Filma Workspace</span>
        </Fade>

        <Fade on={phase === "envs"}>
          <span className="fw-type inline-flex items-center gap-[0.6em]">
            <Fade on={phase === "envs"} inline>Accounting</Fade>
            <span className="inline-block h-[0.9em] w-px bg-white/45" style={{ transform: phase === "envs" ? "scaleY(1)" : "scaleY(0)", transition: "transform 700ms cubic-bezier(0.2,0.7,0.2,1) 300ms" }} />
            <Fade on={phase === "envs"} inline delay={350}>Team</Fade>
          </span>
        </Fade>

        <Fade on={phase === "slate"} delay={500}>
          <SlateLogo variant="full" color="#FFFFFF" tagColor="rgba(255,255,255,0.6)" className="h-11 w-auto sm:h-16" />
        </Fade>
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

/** Aparece y desaparece con un desenfoque suave. */
function Fade({ on, delay = 0, inline = false, children }: { on: boolean; delay?: number; inline?: boolean; children: React.ReactNode }) {
  const Tag = inline ? "span" : "div";
  return (
    <Tag
      className={inline ? "inline-block" : "col-start-1 row-start-1"}
      style={{
        opacity: on ? 1 : 0,
        filter: on ? "blur(0)" : "blur(8px)",
        transition: `opacity 900ms ease ${on ? delay + 250 : 0}ms, filter 900ms ease ${on ? delay + 250 : 0}ms`,
      }}
    >
      {children}
    </Tag>
  );
}
