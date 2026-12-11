"use client";

// ─── Ajustes del plan de rodaje ──────────────────────────────────────────────
// Lo que el plan comprueba: páginas máximas por día, descanso mínimo entre
// jornadas, zona horaria del rodaje y punto de referencia para la luz
// (cuando la localización no tiene coordenadas).

import { useEffect, useState } from "react";
import { toast } from "@/lib/toast";
import { SlateModal, ModalLabel, ModalPrimary } from "@/components/slate/SlateModal";
import { SlateSelect } from "@/components/slate/SlateSelect";
import { parseCoords } from "@/lib/slate/sun";
import type { PlanSettings } from "@/lib/slate/planCheck";

const ZONES = [
  ["Europe/Madrid", "España peninsular"], ["Atlantic/Canary", "Canarias"], ["Europe/Lisbon", "Portugal"], ["Europe/London", "Reino Unido"],
  ["Europe/Paris", "Francia, Italia, Alemania"], ["America/Mexico_City", "México"], ["America/Bogota", "Colombia"], ["America/Lima", "Perú"],
  ["America/Argentina/Buenos_Aires", "Argentina"], ["America/Santiago", "Chile"], ["America/New_York", "Nueva York"], ["America/Los_Angeles", "Los Ángeles"],
] as const;

const INPUT = "h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-[13.5px] text-slate-900 outline-none placeholder:text-slate-300 focus:border-[#E2762D] focus:ring-2 focus:ring-[#E2762D]/15";

export default function PlanSettingsModal({ open, onClose, settings, onSave }: {
  open: boolean; onClose: () => void; settings: PlanSettings; onSave: (p: Partial<PlanSettings>) => Promise<unknown>;
}) {
  const [pages, setPages] = useState("");
  const [rest, setRest] = useState("");
  const [coords, setCoords] = useState("");
  const [zone, setZone] = useState(settings.timeZone);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPages(settings.maxEighths ? String(settings.maxEighths / 8).replace(".", ",") : "");
    setRest(settings.minRestHours ? String(settings.minRestHours) : "");
    setCoords(settings.coords);
    setZone(settings.timeZone);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    const p = pages.trim() ? Number(pages.replace(",", ".")) : 0;
    const r = rest.trim() ? Number(rest.replace(",", ".")) : 0;
    if (!isFinite(p) || p < 0 || !isFinite(r) || r < 0 || r > 48) { toast.error("Revisa las páginas y las horas de descanso"); return; }
    const c = parseCoords(coords);
    if (coords.trim() && !c) { toast.error("No reconozco esas coordenadas"); return; }
    setSaving(true);
    try {
      await onSave({ maxEighths: Math.round(p * 8), minRestHours: r, timeZone: zone, coords: c ? `${c.lat.toFixed(4)}, ${c.lng.toFixed(4)}` : "" });
      onClose();
    } catch {
      toast.error("No se han podido guardar los ajustes");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SlateModal open={open} onClose={onClose} eyebrow="Plan de rodaje" title="Ajustes del plan" width="max-w-md"
      footer={<><button onClick={onClose} className="h-9 rounded-lg px-3 text-[13px] font-medium text-slate-600 hover:bg-slate-100">Cancelar</button><ModalPrimary onClick={submit} loading={saving}>Guardar</ModalPrimary></>}>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <ModalLabel>Páginas máximas por día</ModalLabel>
          <input value={pages} onChange={(e) => setPages(e.target.value)} placeholder="Sin límite" inputMode="decimal" className={INPUT} />
        </div>
        <div>
          <ModalLabel>Descanso entre jornadas (h)</ModalLabel>
          <input value={rest} onChange={(e) => setRest(e.target.value)} placeholder="No comprobar" inputMode="decimal" className={INPUT} />
        </div>
      </div>
      <div className="mt-4">
        <ModalLabel>Zona horaria del rodaje</ModalLabel>
        <SlateSelect variant="field" className="w-full" value={zone} onChange={(v) => { if (v) setZone(v); }} ariaLabel="Zona horaria"
          options={ZONES.map(([v, l]) => ({ value: v, label: l }))} />
      </div>
      <div className="mt-4">
        <ModalLabel>Punto de referencia para la luz</ModalLabel>
        <input value={coords} onChange={(e) => setCoords(e.target.value)} placeholder="40.4168, -3.7038 o un enlace de mapas" className={INPUT} />
        <p className="mt-1.5 text-[12px] text-slate-500">Se usa en los días cuyas localizaciones no tienen coordenadas.</p>
      </div>
    </SlateModal>
  );
}
