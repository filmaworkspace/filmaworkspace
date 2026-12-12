// ─── Pantallas de acceso (login, registro, recuperar contraseña) ─────────────
// Formulario a la izquierda sobre fondo blanco y panel visual a la derecha con
// un titular. Estilos comunes de los campos, para
// que las tres pantallas se vean igual.

import Image from "next/image";
import { inter } from "@/lib/fonts";

export const BRAND = "#2F52E0";


// Titular del panel derecho (el mismo de la página de inicio).
const HEADLINE = (
  <>
    Toda la producción,
    <br />
    <span className="bg-gradient-to-r from-[#2F52E0] via-[#7B61FF] to-[#E2762D] bg-clip-text text-transparent">en un solo lugar.</span>
  </>
);

// ─── Estilos compartidos ─────────────────────────────────────────────────────
const FIELD =
  "h-10 w-full rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 transition " +
  "focus:border-slate-900 focus:outline-none focus:ring-4 focus:ring-slate-900/10 disabled:opacity-60";

export const authStyles = {
  label: "mb-1.5 block text-sm font-medium text-slate-800",
  input: `${FIELD} px-3`,
  /** Para campos con botón a la derecha (mostrar contraseña). */
  inputWithButton: `${FIELD} pl-3 pr-11`,
  iconButton:
    "absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50",
  primaryButton:
    "group flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[#2F52E0] text-sm font-semibold text-white shadow-[0_10px_24px_-12px_rgba(47,82,224,0.8)] transition " +
    "hover:-translate-y-px hover:bg-[#2846C4] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#2F52E0]/25 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60",
  link: "font-medium text-slate-900 underline-offset-2 hover:underline",
  title: "text-[1.75rem] font-semibold tracking-tight text-slate-900",
  footer: "mt-6 text-center text-sm text-slate-500",
  back: "mb-8 inline-flex items-center gap-1.5 text-sm text-slate-500 transition-colors hover:text-slate-900",
};

/** Aviso de error: texto rojo sin caja, justo debajo del campo. */
export function AuthError({ children, className = "mt-1.5" }: { children: React.ReactNode; className?: string }) {
  return <p role="alert" className={`text-[13px] leading-snug text-red-600 ${className}`}>{children}</p>;
}

export function Spinner({ dark = true }: { dark?: boolean }) {
  return (
    <span
      className={`h-4 w-4 animate-spin rounded-full border-2 ${
        dark ? "border-slate-200 border-t-slate-700" : "border-white/30 border-t-white"
      }`}
    />
  );
}

// ─── Layout ──────────────────────────────────────────────────────────────────
export default function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className={`min-h-screen flex bg-white ${inter.className}`}>

      {/* Formulario */}
      <main className="flex flex-1 flex-col px-6 py-7 sm:px-10 lg:w-1/2 lg:flex-none">
        {/* En móvil (sin panel visual) el logo va centrado; en escritorio, a la izquierda */}
        <div className="flex justify-center lg:justify-start">
          <Image src="/logodark.svg" alt="Filma Workspace" width={120} height={24} className="h-auto w-[110px]" priority />
        </div>

        {/* Centrado con el titular del panel derecho: misma cabecera, mismo pie y
            la misma elevación óptica, para que formulario y titular queden a la par */}
        <div className="flex flex-1 items-center justify-center pb-[9vh] pt-8">
          <div className="w-full max-w-[360px]">{children}</div>
        </div>
        <div aria-hidden="true" className="hidden h-4 lg:block" />
      </main>

      {/* Panel visual (solo pantallas anchas): el estilo de la página de inicio */}
      <aside className="relative m-3 hidden flex-col items-center overflow-hidden rounded-[28px] border border-slate-200/70 bg-[#F7F8FB] px-10 py-7 lg:flex lg:w-1/2 xl:px-16">
        {/* Rejilla y luces de fondo */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: "linear-gradient(#E9ECF2 1px, transparent 1px), linear-gradient(90deg, #E9ECF2 1px, transparent 1px)",
            backgroundSize: "44px 44px",
            maskImage: "radial-gradient(70% 60% at 50% 45%, #000, transparent 80%)",
            WebkitMaskImage: "radial-gradient(70% 60% at 50% 45%, #000, transparent 80%)",
          }}
        />
        <div aria-hidden="true" className="pointer-events-none absolute -left-24 bottom-0 h-[420px] w-[520px] rounded-full blur-3xl" style={{ background: "rgba(47,82,224,0.22)" }} />
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 bottom-10 h-[380px] w-[460px] rounded-full blur-3xl" style={{ background: "rgba(226,118,45,0.16)" }} />

        {/* Hueco del alto del logo de la izquierda */}
        <div aria-hidden="true" className="h-[22px]" />

        {/* Titular, a la altura del formulario */}
        <div className="relative z-10 flex w-full max-w-[600px] flex-1 items-center justify-center pb-[9vh] pt-8">
          <h2 className="text-balance text-center text-4xl font-bold leading-[1.02] tracking-[-0.035em] text-slate-950 xl:text-[3.25rem]">
            {HEADLINE}
          </h2>
        </div>

        {/* Captura de la app, inclinada y asomando por abajo */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[30%] [perspective:1800px]">
          <div className="absolute left-1/2 top-0 w-[86%] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_40px_80px_-30px_rgba(15,23,42,0.45)] [transform-origin:50%_0] [transform:translateX(-50%)_rotateX(16deg)]">
            <Image src="/auth/panel.webp" alt="" width={1600} height={833} className="h-auto w-full" priority />
          </div>
        </div>

        {/* Hueco del alto del pie de la izquierda */}
        <div aria-hidden="true" className="h-4" />
      </aside>
    </div>
  );
}
