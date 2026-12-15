"use client";

// ─── Pantalla de bienvenida ──────────────────────────────────────────────────
// Cuando alguien entra sin proyectos, el marco del dashboard hace de pantalla
// de cine: una proyección corta y en bucle que presenta los entornos. El fondo
// es el degradado del login y vira al naranja de Slate cuando le toca.

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { coverGradient } from "@/lib/projectCover";

const SCENE_MS = 3200;

const SLATE_GRADIENT =
  "radial-gradient(60% 70% at 85% 15%, rgba(252,196,140,0.85) 0%, transparent 70%)," +
  "radial-gradient(55% 60% at 10% 95%, rgba(236,140,80,0.7) 0%, transparent 70%)," +
  "radial-gradient(70% 80% at 30% 30%, rgba(226,118,45,0.6) 0%, transparent 70%)," +
  "linear-gradient(160deg, #A8582A 0%, #874019 45%, #5C2A0F 100%)";

const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

type Scene = { text: string; slate?: boolean };

export default function WelcomeScreen() {
  const [scene, setScene] = useState(0);
  const [first, setFirst] = useState("");

  useEffect(() => {
    const name = auth.currentUser?.displayName?.trim() ?? "";
    setFirst(name.split(/\s+/)[0] ?? "");
  }, []);

  const scenes: Scene[] = [
    { text: first ? `Hola, ${first}` : "Hola" },
    { text: "Filma Workspace" },
    { text: "Accounting" },
    { text: "Team" },
    { text: "Slate", slate: true },
  ];

  useEffect(() => {
    const id = window.setInterval(() => setScene((s) => (s + 1) % scenes.length), SCENE_MS);
    return () => window.clearInterval(id);
  }, [scenes.length]);

  const current = scenes[scene];

  return (
    <div
      className="fw-screen relative overflow-hidden rounded-2xl bg-[#0B0F1A]"
      aria-label="Te damos la bienvenida a Filma Workspace"
      role="img"
    >
      {/* Fondos: azul del login y naranja de Slate, cruzados */}
      <div className="absolute inset-0" style={{ background: coverGradient() }} />
      <div
        className="absolute inset-0 transition-opacity duration-[1400ms] ease-out"
        style={{ background: SLATE_GRADIENT, opacity: current.slate ? 1 : 0 }}
      />

      {/* Haz del proyector, grano y viñeta */}
      <div className="fw-beam pointer-events-none absolute inset-0" />
      <div className="fw-grain pointer-events-none absolute -inset-[40px] opacity-[0.09] mix-blend-overlay" style={{ backgroundImage: GRAIN }} />
      <div className="pointer-events-none absolute inset-0" style={{ boxShadow: "inset 0 0 120px 20px rgba(0,0,0,0.35)" }} />

      <div className="relative flex aspect-[16/5] min-h-[220px] items-center justify-center px-6 text-center">
        <p
          key={scene}
          aria-hidden="true"
          className="fw-title text-4xl font-semibold tracking-tight text-white sm:text-5xl"
          style={{ animationDuration: `${SCENE_MS}ms` }}
        >
          {current.text}
        </p>
      </div>

      <style jsx>{`
        .fw-screen :global(.fw-title) {
          animation-name: fw-focus;
          animation-timing-function: cubic-bezier(0.2, 0.7, 0.2, 1);
          animation-fill-mode: both;
          text-shadow: 0 0 40px rgba(255, 255, 255, 0.18);
        }
        @keyframes fw-focus {
          0% { opacity: 0; filter: blur(14px); transform: scale(1.06); letter-spacing: 0.04em; }
          18% { opacity: 1; filter: blur(0); transform: scale(1); letter-spacing: -0.015em; }
          80% { opacity: 1; filter: blur(0); transform: scale(0.995); letter-spacing: -0.015em; }
          100% { opacity: 0; filter: blur(8px); transform: scale(0.98); letter-spacing: -0.015em; }
        }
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
        @keyframes fw-sway {
          from { transform: translateX(-6%); }
          to { transform: translateX(6%); }
        }
        .fw-grain {
          animation: fw-grain 0.9s steps(6) infinite;
        }
        @keyframes fw-grain {
          0% { transform: translate(0, 0); }
          20% { transform: translate(-18px, 12px); }
          40% { transform: translate(14px, -20px); }
          60% { transform: translate(-10px, -8px); }
          80% { transform: translate(20px, 16px); }
          100% { transform: translate(0, 0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .fw-screen :global(.fw-title) { animation-name: fw-fade; }
          @keyframes fw-fade {
            0%, 100% { opacity: 0; }
            10%, 90% { opacity: 1; }
          }
          .fw-beam, .fw-grain { animation: none; }
        }
      `}</style>
    </div>
  );
}
