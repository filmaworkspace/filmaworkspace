"use client";

// ─── Aceptar una invitación a un proyecto de Slate ───────────────────────────
// Enlace del email (/invitacion/slate/{id}). Enseña el proyecto y quién invita;
// sin sesión manda a entrar (y vuelve aquí), con sesión acepta o rechaza. Al
// aceptar se recarga la app entera para que el acceso a Slate ya cuente.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useUser } from "@/contexts/UserContext";
import { inter } from "@/lib/fonts";
import SlateLogo from "@/components/slate/SlateLogo";
import { inviteInfo, respondInvite } from "@/lib/slate/members";
import { SLATE_GRADIENT_CSS } from "@/lib/slate";

type Info = Awaited<ReturnType<typeof inviteInfo>>;

export default function SlateInvitePage() {
  const { id } = useParams<{ id: string }>();
  const { user, isLoading } = useUser();
  const [info, setInfo] = useState<Info | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState<"" | "accept" | "decline">("");
  const [error, setError] = useState("");
  const [declined, setDeclined] = useState(false);

  useEffect(() => { inviteInfo(id).then(setInfo).catch(() => setMissing(true)); }, [id]);

  const act = async (action: "accept" | "decline") => {
    setBusy(action); setError("");
    try {
      const r = await respondInvite(id, action);
      if (action === "accept" && r.draftId) { window.location.href = `/slate/${r.draftId}/ficha`; return; }
      setDeclined(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  const next = encodeURIComponent(`/invitacion/slate/${id}`);

  return (
    <div className={`flex min-h-screen flex-col items-center justify-center bg-[#121212] px-4 py-12 text-white ${inter.className}`}>
      <SlateLogo variant="full" color="#FFFFFF" tagColor="rgba(255,255,255,0.55)" className="mb-10 h-6 w-auto" />
      <div className="w-full max-w-[440px] overflow-hidden rounded-2xl bg-white text-slate-900 shadow-[0_40px_120px_-30px_rgba(226,118,45,0.35)]">
        <div className="h-[3px] bg-gradient-to-r from-[#EE9A5E] to-[#E2762D]" />
        {missing ? (
          <div className="p-8 text-center">
            <p className="text-[17px] font-semibold">Esta invitación no existe</p>
            <p className="mt-2 text-[13.5px] text-slate-500">Puede que la hayan anulado. Pide a quien te invitó que te la vuelva a enviar.</p>
          </div>
        ) : !info ? (
          <div className="flex h-56 items-center justify-center"><span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-[#E2762D]" /></div>
        ) : (
          <div className="p-7">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#E2762D]">Invitación</p>
            <h1 className="mt-1.5 text-[21px] font-semibold leading-snug tracking-tight">{info.invitedByName} te ha invitado a trabajar en este proyecto</h1>

            <div className="mt-5 flex gap-4 rounded-xl border border-slate-200 p-3">
              <div className="h-[92px] w-[64px] flex-shrink-0 overflow-hidden rounded-lg" style={{ background: SLATE_GRADIENT_CSS }}>
                {info.posterUrl
                  ? <img src={info.posterUrl} alt="" className="h-full w-full object-cover" />
                  : <span className="flex h-full items-center justify-center text-[26px] font-bold text-white/90">{info.projectName.charAt(0).toUpperCase()}</span>}
              </div>
              <div className="min-w-0 py-1">
                <p className="truncate text-[16px] font-semibold">{info.projectName}</p>
                {info.projectMeta && <p className="mt-0.5 text-[12.5px] text-slate-500">{info.projectMeta}</p>}
                <p className="mt-2 text-[12px] text-slate-400">Para {info.email}</p>
              </div>
            </div>

            {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-700">{error}</p>}

            <div className="mt-6">
              {declined || info.status === "declined" ? (
                <p className="text-[13.5px] text-slate-500">Has rechazado la invitación.</p>
              ) : info.status === "accepted" && info.draftId ? (
                <a href={`/slate/${info.draftId}/ficha`} className="flex h-11 w-full items-center justify-center rounded-xl bg-gradient-to-b from-[#EE9A5E] to-[#E2762D] text-[14px] font-semibold text-white">Abrir el proyecto</a>
              ) : isLoading ? null : user ? (
                <>
                  <button onClick={() => void act("accept")} disabled={!!busy}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#EE9A5E] to-[#E2762D] text-[14px] font-semibold text-white shadow-sm transition-[filter] hover:brightness-105 disabled:opacity-60">
                    {busy === "accept" && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
                    Unirme al proyecto
                  </button>
                  <div className="mt-3 flex items-center justify-between text-[12.5px] text-slate-500">
                    <span className="truncate">Como {user.email}</span>
                    <button onClick={() => void act("decline")} disabled={!!busy} className="flex-shrink-0 hover:text-slate-900">Rechazar</button>
                  </div>
                </>
              ) : (
                <>
                  <Link href={`/login?next=${next}`} className="flex h-11 w-full items-center justify-center rounded-xl bg-gradient-to-b from-[#EE9A5E] to-[#E2762D] text-[14px] font-semibold text-white">Entrar para aceptar</Link>
                  <p className="mt-3 text-center text-[12.5px] text-slate-500">¿No tienes cuenta? <Link href="/register" className="font-medium text-slate-900 hover:text-[#E2762D]">Créala con ese email</Link> y vuelve a este enlace.</p>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      <p className="mt-8 text-[11.5px] text-white/35">Slate · Built on Filma</p>
    </div>
  );
}
