"use client";

// Capturas de la app en el panel de acceso: van pasando por los entornos
// (Contabilidad, Equipo y Slate) con un fundido suave.

import Image from "next/image";
import { useEffect, useState } from "react";

const SLIDES = [
  { src: "/auth/accounting.webp", label: "Contabilidad", color: "#2F52E0" },
  { src: "/auth/team.webp", label: "Equipo", color: "#6BA319" },
  { src: "/auth/slate.webp", label: "Slate", color: "#E2762D" },
];

export default function AuthShowcase() {
  const [i, setI] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => setI((n) => (n + 1) % SLIDES.length), 4200);
    return () => window.clearInterval(t);
  }, []);

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[34%] [perspective:1800px]">
      {/* Entorno que se está viendo */}
      <div className="absolute left-1/2 top-0 z-10 flex -translate-x-1/2 -translate-y-[calc(100%+14px)] items-center gap-1 rounded-full border border-slate-200 bg-white/80 p-1 backdrop-blur">
        {SLIDES.map((s, n) => (
          <span
            key={s.label}
            className={`flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors duration-500 ${n === i ? "bg-slate-900 text-white" : "text-slate-500"}`}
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
        {/* La primera fija el alto; las demás se superponen y se funden */}
        {SLIDES.map((s, n) => (
          <Image
            key={s.src}
            src={s.src}
            alt=""
            width={1600}
            height={833}
            priority={n === 0}
            className={`h-auto w-full transition-[opacity,transform] duration-1000 ease-out ${n === 0 ? "relative" : "absolute inset-0"} ${
              n === i ? "scale-100 opacity-100" : "scale-[1.02] opacity-0"
            }`}
          />
        ))}
      </div>
    </div>
  );
}
