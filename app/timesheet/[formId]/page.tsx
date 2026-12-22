"use client";

// Formulario público de fichaje: la persona abre su enlace del día, ajusta
// entrada, salida y pausa (arrastrando en la línea de tiempo o con ±15) y lo
// envía. Mismo lenguaje visual que el móvil de la landing.

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { inter } from "@/lib/fonts";
import { db } from "@/lib/firebase";
import { doc, getDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { AlertCircle, CalendarOff, ChevronLeft, ChevronRight, FileText, HeartPulse, Minus, Palmtree, Plus, Users, X, Zap } from "lucide-react";
import { AUSENCIAS, ausenciaGrupo, type Ausencia, type AusenciaGrupo } from "@/lib/ausencias";
import { ScheduleType, SCHEDULE_LABELS } from "@/lib/horarioSchedules";

interface FormData {
  projectId: string;
  projectName: string;
  projectLabel: string;
  date: string;
  jornada: number;
  recipientName: string;
  recipientRole: string;
  submittedAt: any;
  entrada: string | null;
  salida: string | null;
  comida: number | null;
  observaciones: string;
  scheduleType?: ScheduleType;
  ausencia?: Ausencia | null;
}

const DAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const dateLabel = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return `${DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${d} de ${MONTHS[m - 1]}`;
};

const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const toHHMM = (m: number) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
const hoursLabel = (min: number) => { const h = Math.floor(min / 60), m = Math.round(min % 60); return m ? `${h} h ${m}` : `${h} h`; };
const extraLabel = (min: number) => { const h = Math.floor(min / 60), m = Math.round(min % 60); return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`; };
const SPAN = 20 * 60; // ancho de la línea de tiempo

const PAUSES = [0, 30, 45, 60];

/** Número que se anima hacia su valor. */
function useTween(target: number, ms = 600) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const a = from.current, t0 = performance.now();
    let raf = 0;
    const f = (t: number) => {
      const q = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - q, 3);
      const x = a + (target - a) * e;
      from.current = x;
      setV(x);
      if (q < 1) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export default function FormHorarioPage() {
  const { formId } = useParams() as { formId: string };

  const [status, setStatus] = useState<"loading" | "ready" | "submitted" | "not_found" | "error">("loading");
  const [form, setForm] = useState<FormData | null>(null);
  // Minutos desde las 00:00 del día; la salida puede pasar de 1440 (día siguiente)
  const [inM, setInM] = useState(7 * 60);
  const [outM, setOutM] = useState(19 * 60);
  const [pause, setPause] = useState(60);
  const [customPause, setCustomPause] = useState(false);
  const [obs, setObs] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [active, setActive] = useState<"in" | "out" | null>(null);
  const [justSent, setJustSent] = useState(false);
  const [aus, setAus] = useState<Ausencia | null>(null);
  const [sheet, setSheet] = useState(false);
  const base = useRef<{ start: number; planned: number }>({ start: 5 * 60, planned: 11 * 60 });

  useEffect(() => {
    (async () => {
      try {
        const snap = await getDoc(doc(db, "horarioForms", formId));
        if (!snap.exists()) { setStatus("not_found"); return; }
        const d = snap.data() as FormData;
        setForm(d);
        const i = d.entrada ? toMin(d.entrada) : 7 * 60;
        let o = d.salida ? toMin(d.salida) : i + 12 * 60;
        if (o <= i) o += 1440;
        const p = d.comida != null ? Number(d.comida) : 60;
        setInM(i); setOutM(o); setPause(p);
        setCustomPause(!PAUSES.includes(p));
        setObs(d.observaciones || "");
        if (d.observaciones) setNoteOpen(true);
        setAus(d.ausencia || null);
        base.current = { start: Math.max(0, Math.floor(i / 60) * 60 - 120), planned: o - i - p };
        setStatus(d.submittedAt ? "submitted" : "ready");
      } catch (e: any) {
        console.error("loadForm error:", e?.code, e?.message, e);
        setLoadError(e?.code ?? e?.message ?? "unknown");
        setStatus("error");
      }
    })();
  }, [formId]);

  const showHours = !aus || aus.parcial;
  const worked = showHours ? Math.max(0, outM - inM - pause) : 0;
  const shownHours = useTween(worked / 60);
  const extra = status === "ready" && base.current.planned > 0 ? worked - base.current.planned : 0;
  const firstName = form?.recipientName?.split(" ")[0] || "";

  const setIn = (m: number) => { const v = Math.max(0, Math.min(outM - 15, m)); setInM(v); };
  const setOut = (m: number) => { const v = Math.max(inM + 15, Math.min(inM + 1440 - 15, m)); setOutM(v); };

  // ── Línea de tiempo arrastrable ────────────────────────────────────────
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<"in" | "out" | null>(null);
  const minAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    return Math.round((base.current.start + x * SPAN) / 15) * 15;
  };
  const onDown = (e: React.PointerEvent) => {
    if (status !== "ready") return;
    const m = minAt(e.clientX);
    const which = Math.abs(m - inM) <= Math.abs(m - outM) ? "in" : "out";
    drag.current = which;
    setActive(which);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (which === "in") setIn(m); else setOut(m);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const m = minAt(e.clientX);
    if (drag.current === "in") setIn(m); else setOut(m);
  };
  const onUp = () => { drag.current = null; setActive(null); };
  const pct = (m: number) => `${Math.max(0, Math.min(100, ((m - base.current.start) / SPAN) * 100))}%`;
  const ticks = useMemo(() => [0, 5, 10, 15, 20].map((h) => toHHMM(base.current.start + h * 60)), [status]);

  const submit = async () => {
    if (showHours && worked <= 0) { setError("La salida tiene que ser después de la entrada"); return; }
    setSaving(true); setError("");
    try {
      const payload = showHours
        ? { entrada: toHHMM(inM), salida: toHHMM(outM), comida: pause, observaciones: obs.trim(), ausencia: aus, submittedAt: serverTimestamp() }
        : { entrada: null, salida: null, comida: null, observaciones: obs.trim(), ausencia: aus, submittedAt: serverTimestamp() };
      await Promise.all([
        updateDoc(doc(db, "horarioForms", formId), payload),
        form?.projectId ? updateDoc(doc(db, `projects/${form.projectId}/horarioForms`, formId), payload) : Promise.resolve(),
      ]);
      setJustSent(true);
      setStatus("submitted");
    } catch (e: any) {
      setError(e?.message || "No se ha podido enviar. Inténtalo de nuevo.");
    } finally {
      setSaving(false);
    }
  };

  // ── Estados de carga ────────────────────────────────────────────────────
  if (status === "loading" || status === "not_found" || status === "error") {
    return (
      <div className={`flex min-h-[100dvh] flex-col items-center justify-center gap-3 bg-[#F4F5F8] px-6 text-center ${inter.className}`}>
        {status === "loading" ? (
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#6BA319]/20 border-t-[#6BA319]" />
        ) : (
          <>
            <AlertCircle size={36} className={status === "error" ? "text-rose-400" : "text-slate-300"} />
            <p className="text-sm text-slate-600">{status === "error" ? "No se ha podido cargar el formulario." : "Este enlace no existe o ya no es válido."}</p>
            {loadError && <p className="font-mono text-xs text-rose-400">{loadError}</p>}
          </>
        )}
      </div>
    );
  }

  const sched = form?.scheduleType ? (form.scheduleType === "general" ? "Jornada general" : `Jornada de ${SCHEDULE_LABELS[form.scheduleType].toLowerCase()}`) : "";

  return (
    <div className={`min-h-[100dvh] bg-[#E9EBF0] sm:py-10 ${inter.className}`}>
      <style>{CSS}</style>
      <div className="ts relative mx-auto min-h-[100dvh] max-w-[440px] overflow-hidden bg-[#F4F5F8] sm:min-h-0 sm:rounded-[32px] sm:shadow-[0_30px_80px_-30px_rgba(15,23,42,.35)]">
        {/* Cabecera */}
        <header className="relative overflow-hidden bg-[linear-gradient(150deg,#4E7E0F,#6BA319_65%,#86B83A)] px-6 pb-6 pt-10 text-white">
          <div className="ts-glow" />
          <p className="relative text-[12px] text-white/80">{form?.projectName || form?.projectLabel}{form?.jornada ? ` · Jornada ${form.jornada}` : ""}</p>
          <h1 className="relative mt-2.5 text-[26px] font-bold tracking-[-0.02em]">Hola, {firstName}</h1>
          <p className="relative mt-1 text-[14px] text-white/90">{form ? dateLabel(form.date) : ""}</p>
          {sched && <span className="relative mt-3 inline-block rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium">{sched}</span>}
        </header>

        <main className="space-y-2.5 p-4 pb-6">
          {aus && <AusenciaCard aus={aus} editable={status === "ready"} onChange={setAus} onEdit={() => setSheet(true)} />}

          {showHours && (<>
          {/* Entrada / salida */}
          <div className="grid grid-cols-2 gap-2.5">
            <TimeTile label="Entrada" value={inM} active={active === "in"} disabled={status !== "ready"}
              onChange={setIn} onFocus={() => setActive("in")} onBlur={() => setActive(null)} />
            <TimeTile label="Salida" value={outM} active={active === "out"} disabled={status !== "ready"} nextDay={outM >= 1440}
              onChange={(m) => setOut(m < inM ? m + 1440 : m)} onFocus={() => setActive("out")} onBlur={() => setActive(null)} />
          </div>

          {/* Línea de tiempo */}
          <section className="rounded-[18px] bg-white p-4">
            <div className="flex justify-between text-[11px] tabular-nums text-slate-400">{ticks.map((t, i) => <span key={i}>{t}</span>)}</div>
            <div ref={track} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
              className={`relative mt-2.5 h-11 touch-none select-none ${status === "ready" ? "cursor-pointer" : ""}`}>
              <div className="absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 rounded-full bg-[#EEF0F4]" />
              <div className="absolute top-1/2 h-3 -translate-y-1/2 rounded-full bg-[linear-gradient(90deg,#4E7E0F,#86B83A)] transition-[left,width] duration-150"
                style={{ left: pct(inM), width: `calc(${pct(outM)} - ${pct(inM)})` }} />
              {pause > 0 && (
                <div className="ts-lunch absolute top-1/2 h-3 -translate-y-1/2 transition-[left,width] duration-150"
                  style={{ left: pct((inM + outM) / 2 - pause / 2), width: `calc(${pct((inM + outM) / 2 + pause / 2)} - ${pct((inM + outM) / 2 - pause / 2)})` }} />
              )}
              {status === "ready" && (["in", "out"] as const).map((k) => (
                <span key={k} className={`absolute top-1/2 h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-[#6BA319] shadow-[0_2px_8px_rgba(15,23,42,.25)] transition-transform ${active === k ? "scale-125" : ""}`}
                  style={{ left: pct(k === "in" ? inM : outM) }} />
              ))}
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <p className="text-[24px] font-bold tracking-[-0.02em] tabular-nums text-[#0B0F1A]">
                {shownHours.toFixed(2).replace(/\.?0+$/, "").replace(".", ",")} h <span className="text-[13px] font-medium tracking-normal text-slate-500">trabajadas</span>
              </p>
              {extra >= 15 ? (
                <span key={Math.round(extra / 15)} title="Más horas de las previstas"
                  className="ts-pop rounded-[10px] bg-[#E2762D] px-2.5 py-1.5 text-[14px] font-bold tabular-nums text-white">+{extraLabel(extra)}</span>
              ) : status === "ready" ? <p className="text-[11px] text-slate-400">Arrastra para ajustar</p> : null}
            </div>
          </section>

          {/* Pausa */}
          <section>
            <p className="mb-2 mt-1 px-1 text-[11.5px] font-semibold uppercase tracking-[.06em] text-slate-500">Pausa para comer</p>
            <div className="grid grid-cols-5 gap-2">
              {PAUSES.map((p) => (
                <Chip key={p} on={!customPause && pause === p} disabled={status !== "ready"} onClick={() => { setCustomPause(false); setPause(p); }}>
                  {p === 0 ? "Sin" : p === 60 ? "1 h" : `${p}′`}
                </Chip>
              ))}
              <Chip on={customPause} disabled={status !== "ready"} onClick={() => setCustomPause(true)}>{customPause && status !== "ready" ? `${pause}′` : "Otra"}</Chip>
            </div>
            {customPause && status === "ready" && (
              <div className="ts-in mt-2 flex items-center justify-between rounded-[14px] bg-white px-4 py-2.5">
                <span className="text-[13px] text-slate-600">Minutos de pausa</span>
                <span className="flex items-center gap-2">
                  <Step label="Menos pausa" disabled={status !== "ready"} onClick={() => setPause((p) => Math.max(0, p - 15))}><Minus size={15} /></Step>
                  <input aria-label="Minutos de pausa" inputMode="numeric" disabled={status !== "ready"} value={pause}
                    onChange={(e) => setPause(Math.max(0, Math.min(480, parseInt(e.target.value.replace(/\D/g, "") || "0", 10))))}
                    className="w-12 bg-transparent text-center text-[17px] font-semibold tabular-nums text-[#0B0F1A] outline-none" />
                  <Step label="Más pausa" disabled={status !== "ready"} onClick={() => setPause((p) => Math.min(480, p + 15))}><Plus size={15} /></Step>
                </span>
              </div>
            )}
          </section>
          </>)}

          {/* Nota */}
          {status === "ready" ? (
            noteOpen ? (
              <textarea autoFocus rows={3} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Horas extra, incidencias, kilómetros…"
                className="ts-in w-full resize-none rounded-[14px] border-2 border-transparent bg-white px-4 py-3 text-[14px] text-slate-900 outline-none placeholder:text-slate-400 focus:border-[#6BA319]" />
            ) : (
              <button onClick={() => setNoteOpen(true)} className="w-full rounded-[14px] bg-white px-4 py-3 text-left text-[13.5px] font-medium text-slate-500 active:scale-[.99]">
                + Añadir una nota
              </button>
            )
          ) : obs ? (
            <p className="rounded-[14px] bg-white px-4 py-3 text-[13.5px] text-slate-600">{obs}</p>
          ) : null}

          {error && (
            <div className="flex items-center gap-2 rounded-[14px] bg-rose-50 px-4 py-3 text-[13px] text-rose-700">
              <AlertCircle size={15} className="flex-shrink-0" /> {error}
            </div>
          )}

          {status === "ready" ? (
            <>
              <button onClick={submit} disabled={saving || (showHours && worked <= 0)}
                className="mt-1 flex h-[54px] w-full items-center justify-center rounded-[14px] bg-[#0B0F1A] text-[15px] font-semibold text-white transition-[transform,opacity] active:scale-[.97] disabled:opacity-40">
                {saving ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : (aus && !aus.parcial ? "Enviar" : "Enviar mis horas")}
              </button>
              {!aus && (
                <button onClick={() => setSheet(true)}
                  className="flex w-full items-center gap-3 rounded-[14px] bg-white px-4 py-3 text-left transition-transform active:scale-[.99]">
                  <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-[#FFF5EE] text-[#E2762D]"><CalendarOff size={18} /></span>
                  <span className="flex-1 text-[14px] font-semibold text-slate-800">Ausencias y permisos</span>
                  <ChevronRight size={17} className="text-slate-300" />
                </button>
              )}
              <p className="pt-1 text-center text-[11px] text-slate-400">Enlace personal · Solo se puede enviar una vez</p>
            </>
          ) : (
            <p className="pt-2 text-center text-[12px] text-slate-500">Ya enviado. Si hay que corregir algo, avisa a producción.</p>
          )}
        </main>

        {/* Enviado */}
        {sheet && <AusenciaSheet current={aus} onClose={() => setSheet(false)} onPick={(a) => { setAus(a); setSheet(false); }} />}

        {status === "submitted" && <Done name={firstName} hours={worked} entrada={toHHMM(inM)} salida={toHHMM(outM)} aus={aus} animate={justSent} />}
      </div>
    </div>
  );
}

// ─── Piezas ─────────────────────────────────────────────────────────────────

function TimeTile({ label, value, active, disabled, nextDay, onChange, onFocus, onBlur }: {
  label: string; value: number; active: boolean; disabled: boolean; nextDay?: boolean;
  onChange: (m: number) => void; onFocus: () => void; onBlur: () => void;
}) {
  const [bump, setBump] = useState(0);
  const step = (d: number) => { onChange(value + d); setBump((b) => b + 1); };
  return (
    <div className={`rounded-[18px] border-2 bg-white p-3.5 transition-[border-color,transform] duration-300 ${active ? "scale-[1.03] border-[#6BA319]" : "border-transparent"}`}>
      <div className="flex items-center justify-between">
        <span className="text-[11.5px] font-semibold uppercase tracking-[.06em] text-slate-500">{label}</span>
        {nextDay && <span className="rounded-full bg-[#EEF5E3] px-1.5 py-0.5 text-[10px] font-semibold text-[#4E7E0F]">+1 día</span>}
      </div>
      <div className="relative mt-1">
        <span key={bump} className="ts-tick block text-[34px] font-bold tracking-[-0.03em] tabular-nums text-[#0B0F1A]">{toHHMM(value)}</span>
        {!disabled && (
          <input type="time" step={900} aria-label={label} value={toHHMM(value)}
            onClick={(e) => { try { (e.currentTarget as any).showPicker?.(); } catch { /* sin soporte */ } }}
            onFocus={onFocus} onBlur={onBlur}
            onChange={(e) => { if (e.target.value) onChange(toMin(e.target.value)); }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        )}
      </div>
      {!disabled && (
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <Step label={`${label} 15 minutos antes`} onClick={() => step(-15)}><Minus size={14} /> 15</Step>
          <Step label={`${label} 15 minutos después`} onClick={() => step(15)}><Plus size={14} /> 15</Step>
        </div>
      )}
    </div>
  );
}

function Step({ children, label, onClick, disabled }: { children: React.ReactNode; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} disabled={disabled}
      className="flex h-8 min-w-8 items-center justify-center gap-0.5 rounded-[10px] bg-[#F1F3F6] px-2 text-[12px] font-semibold tabular-nums text-slate-600 transition-transform active:scale-90 disabled:opacity-40">
      {children}
    </button>
  );
}

function Chip({ on, children, onClick, disabled }: { on: boolean; children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} disabled={disabled}
      className={`h-11 rounded-[14px] border-2 text-[13px] font-semibold transition-all active:scale-95 ${on ? "border-[#E2762D] bg-[#FFF5EE] text-[#C2561A]" : "border-transparent bg-white text-slate-700"} ${disabled && !on ? "opacity-50" : ""}`}>
      {children}
    </button>
  );
}

function Done({ name, hours, entrada, salida, aus, animate }: { name: string; hours: number; entrada: string; salida: string; aus: Ausencia | null; animate: boolean }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div className={`ts-done absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-[linear-gradient(160deg,#4E7E0F,#6BA319_60%,#86B83A)] px-8 text-center text-white ${animate ? "anim" : "still"}`}>
      <div className="ts-glow" />
      <svg viewBox="0 0 84 84" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="relative h-[84px] w-[84px]">
        <circle cx="42" cy="42" r="38" /><path d="M26 43l11 11 21-23" />
      </svg>
      <div className="ts-rise relative">
        <p className="text-[22px] font-bold tracking-[-0.02em]">{aus && !aus.parcial ? "Enviado" : "Horas enviadas"}</p>
        <p className="mt-1 text-[14px] text-white/85">{aus && !aus.parcial && (aus.grupo === "baja" || aus.grupo === "familia") ? (name ? `Cuídate, ${name}` : "Cuídate") : name ? `Hasta mañana, ${name}` : "Hasta mañana"}</p>
      </div>
      <div className="ts-rise relative mt-2 flex gap-2 text-[13px] tabular-nums" style={{ animationDelay: ".95s" }}>
        {aus && <span className="rounded-full bg-white/15 px-3 py-1.5">{aus.label}</span>}
        {(!aus || aus.parcial) && <>
          <span className="rounded-full bg-white/15 px-3 py-1.5">{entrada} – {salida}</span>
          <span className="rounded-full bg-white/15 px-3 py-1.5">{hoursLabel(hours)}</span>
        </>}
      </div>
      <button onClick={() => setOpen(false)} className="ts-rise relative mt-6 text-[12.5px] text-white/70 underline-offset-4 hover:underline" style={{ animationDelay: "1.1s" }}>Ver el detalle</button>
    </div>
  );
}

// ─── Ausencias y permisos ───────────────────────────────────────────────────

const GROUP_STYLE: Record<AusenciaGrupo, { icon: React.ElementType; fg: string; bg: string }> = {
  descanso: { icon: Palmtree, fg: "#4E7E0F", bg: "#EEF5E3" },
  baja:     { icon: HeartPulse, fg: "#C2364A", bg: "#FDEDEF" },
  familia:  { icon: Users, fg: "#2F52E0", bg: "#ECF0FD" },
  permisos: { icon: FileText, fg: "#C2561A", bg: "#FFF5EE" },
  otros:    { icon: Zap, fg: "#475569", bg: "#F1F3F6" },
};

function AusenciaSheet({ current, onClose, onPick }: { current: Ausencia | null; onClose: () => void; onPick: (a: Ausencia) => void }) {
  const [group, setGroup] = useState<AusenciaGrupo | null>(current?.grupo || null);
  const [closing, setClosing] = useState(false);
  const close = () => { setClosing(true); setTimeout(onClose, 220); };
  const g = group ? ausenciaGrupo(group)! : null;
  const st = group ? GROUP_STYLE[group] : null;
  return (
    <div className={`fixed inset-0 z-20 flex flex-col items-center justify-end ${closing ? "ts-sheet-out" : ""}`}>
      <button aria-label="Cerrar" onClick={close} className="ts-scrim absolute inset-0 bg-[#0B0F1A]/40" />
      <div role="dialog" aria-label="Ausencias y permisos" className="ts-sheet relative max-h-[85dvh] w-full max-w-[440px] overflow-y-auto rounded-t-[28px] bg-[#F4F5F8] px-4 pb-6 pt-2.5">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300" />
        <div className="mb-3 flex items-center gap-2 px-1">
          {g ? (
            <button aria-label="Volver" onClick={() => setGroup(null)} className="-ml-1 flex h-8 w-8 items-center justify-center rounded-full text-slate-500 active:bg-slate-200"><ChevronLeft size={20} /></button>
          ) : null}
          <h2 className="flex-1 text-[18px] font-bold tracking-[-0.02em] text-[#0B0F1A]">{g ? g.label : "Ausencias y permisos"}</h2>
          <button aria-label="Cerrar" onClick={close} className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-slate-500"><X size={16} /></button>
        </div>

        {!g ? (
          <div key="groups" className="ts-step grid grid-cols-2 gap-2.5">
            {AUSENCIAS.map((x, i) => {
              const s = GROUP_STYLE[x.id];
              const Icon = s.icon;
              return (
                <button key={x.id} onClick={() => setGroup(x.id)} style={{ animationDelay: `${i * 40}ms` }}
                  className={`ts-tile flex gap-3 rounded-[18px] bg-white p-4 text-left transition-transform active:scale-[.97] ${i === AUSENCIAS.length - 1 && AUSENCIAS.length % 2 ? "col-span-2 flex-row items-center" : "flex-col items-start"}`}>
                  <span className="flex h-11 w-11 items-center justify-center rounded-[13px]" style={{ background: s.bg, color: s.fg }}><Icon size={21} /></span>
                  <span>
                    <span className="block text-[15px] font-semibold text-[#0B0F1A]">{x.label}</span>
                    <span className="mt-0.5 block text-[12px] text-slate-500">{x.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div key={g.id} className="ts-step space-y-2">
            {g.tipos.map((t, i) => {
              const on = current?.grupo === g.id && current.tipo === t.id;
              return (
                <button key={t.id} onClick={() => onPick({ grupo: g.id, tipo: t.id, label: t.label, parcial: current?.tipo === t.id ? current.parcial : false })}
                  style={{ animationDelay: `${i * 35}ms` }}
                  className="ts-tile flex w-full items-center gap-3 rounded-[16px] border-2 bg-white px-4 py-3.5 text-left transition-transform active:scale-[.98]"
                  {...{ "data-on": on || undefined }}>
                  <span className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: st!.fg }} />
                  <span className="flex-1 text-[15px] font-medium text-[#0B0F1A]">{t.label}</span>
                  <ChevronRight size={17} className="text-slate-300" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function AusenciaCard({ aus, editable, onChange, onEdit }: { aus: Ausencia; editable: boolean; onChange: (a: Ausencia | null) => void; onEdit: () => void }) {
  const s = GROUP_STYLE[aus.grupo];
  const Icon = s.icon;
  return (
    <section className="ts-in rounded-[18px] bg-white p-4">
      <div className="flex items-center gap-3">
        <span className="ts-pop flex h-12 w-12 flex-none items-center justify-center rounded-[14px]" style={{ background: s.bg, color: s.fg }}><Icon size={23} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[11.5px] font-semibold uppercase tracking-[.06em]" style={{ color: s.fg }}>{ausenciaGrupo(aus.grupo)?.label}</p>
          <p className="text-[17px] font-bold leading-tight tracking-[-0.01em] text-[#0B0F1A]">{aus.label}</p>
        </div>
        {editable && <button onClick={onEdit} className="rounded-[10px] bg-[#F1F3F6] px-2.5 py-1.5 text-[12px] font-semibold text-slate-600 active:scale-95">Cambiar</button>}
      </div>
      {editable ? (
        <>
          <div className="mt-3.5 grid grid-cols-2 gap-1 rounded-[12px] bg-[#F1F3F6] p-1">
            {[false, true].map((p) => (
              <button key={String(p)} onClick={() => onChange({ ...aus, parcial: p })} aria-pressed={aus.parcial === p}
                className={`h-9 rounded-[9px] text-[13px] font-semibold transition-all ${aus.parcial === p ? "bg-white text-[#0B0F1A] shadow-sm" : "text-slate-500"}`}>
                {p ? "Parte del día" : "Todo el día"}
              </button>
            ))}
          </div>
          <button onClick={() => onChange(null)} className="mt-2.5 w-full text-center text-[12px] text-slate-400">He trabajado normal</button>
        </>
      ) : aus.parcial ? <p className="mt-2 text-[12px] text-slate-500">Parte del día</p> : null}
    </section>
  );
}

const CSS = `
.ts .ts-glow{position:absolute;inset:-40% -20% auto auto;width:320px;height:320px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.28),transparent 65%);animation:ts-drift 12s ease-in-out infinite alternate;pointer-events:none}
@keyframes ts-drift{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(-40px,30px,0) scale(1.15)}}
.ts .ts-lunch{background:repeating-linear-gradient(45deg,#fff 0 3px,#E2762D 3px 6px)}
.ts .ts-in{animation:ts-in .35s cubic-bezier(.2,.8,.2,1)}
@keyframes ts-in{from{opacity:0;transform:translateY(8px) scale(.98)}}
.ts .ts-pop{animation:ts-pop .6s .15s}
@keyframes ts-pop{50%{transform:scale(1.15) rotate(-4deg)}}
.ts .ts-tick{animation:ts-tick .25s}
@keyframes ts-tick{from{opacity:.4;transform:translateY(3px)}}
.ts .ts-done.anim{animation:ts-fade .4s both}
@keyframes ts-fade{from{opacity:0}}
.ts .ts-done circle{stroke-dasharray:240;stroke-dashoffset:240}
.ts .ts-done path{stroke-dasharray:60;stroke-dashoffset:60}
.ts .ts-done.anim circle{animation:ts-dr .6s .15s forwards}
.ts .ts-done.anim path{animation:ts-dr .4s .65s forwards}
.ts .ts-done.still circle,.ts .ts-done.still path{stroke-dashoffset:0}
@keyframes ts-dr{to{stroke-dashoffset:0}}
.ts .ts-done.anim .ts-rise{animation:ts-rise .5s .8s both}
@keyframes ts-rise{from{opacity:0;transform:translateY(10px)}}
.ts .ts-scrim{animation:ts-fade .25s both}
.ts .ts-sheet{animation:ts-up .32s cubic-bezier(.2,.8,.2,1) both}
@keyframes ts-up{from{transform:translateY(100%)}}
.ts .ts-sheet-out .ts-sheet{transform:translateY(100%);transition:transform .22s ease-in}
.ts .ts-sheet-out .ts-scrim{opacity:0;transition:opacity .22s}
.ts .ts-step .ts-tile{animation:ts-in .3s cubic-bezier(.2,.8,.2,1) both}
.ts .ts-tile[data-on]{border-color:#6BA319}
.ts .ts-tile:not([data-on]){border-color:transparent}
@media (prefers-reduced-motion:reduce){.ts *{animation:none!important;transition:none!important}.ts .ts-done circle,.ts .ts-done path{stroke-dashoffset:0}}
`;
