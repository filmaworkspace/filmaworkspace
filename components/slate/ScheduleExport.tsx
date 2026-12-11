"use client";

// Ajustes de exportación del plan de rodaje y del DOOD. Se recuerdan en el
// navegador para que cada versión salga igual que la anterior.

import { SlateModal, ModalPrimary } from "@/components/slate/SlateModal";
import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { FileDown } from "lucide-react";
import { db } from "@/lib/firebase";
import { toast } from "@/lib/toast";
import { Button, Checkbox, Input, Segmented } from "@/components/ds";
import { DEFAULT_EXPORT_OPTIONS, type ScheduleExportOptions } from "@/lib/slate/schedulePdf";
import type { ScheduleInput } from "@/lib/slate/schedule";

const KEY = "slate.scheduleExport";

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] items-start gap-4 py-2.5">
      <span className="pt-1.5 text-[12px] font-medium text-slate-600">{label}</span>
      <div>
        {children}
        {hint && <p className="mt-1.5 text-[11.5px] leading-snug text-slate-400">{hint}</p>}
      </div>
    </div>
  );
}

const DETAIL_HINT: Record<ScheduleExportOptions["detail"], string> = {
  compact: "Secuencia, localización, momento, páginas y reparto. Una tira por línea.",
  standard: "Añade el resumen de cada secuencia, la citación y el lugar de cada día y la leyenda de colores.",
  full: "Añade las notas de cada día, los intérpretes en la leyenda y lo que queda sin planificar.",
};

export function ScheduleExportButton({ draftId, input }: { draftId: string; input: ScheduleInput }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [o, setO] = useState<ScheduleExportOptions>(DEFAULT_EXPORT_OPTIONS);

  useEffect(() => {
    try { const saved = localStorage.getItem(KEY); if (saved) setO({ ...DEFAULT_EXPORT_OPTIONS, ...JSON.parse(saved), version: "" }); } catch { /* sin almacenamiento */ }
  }, []);
  const set = <K extends keyof ScheduleExportOptions>(k: K, v: ScheduleExportOptions[K]) => setO((p) => ({ ...p, [k]: v }));

  const run = async () => {
    setBusy(true);
    try {
      try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* sin almacenamiento */ }
      const snap = await getDoc(doc(db, "budgetingDrafts", draftId));
      const name = (snap.data()?.name as string) || "Proyecto";
      const { downloadSchedulePdf } = await import("@/lib/slate/schedulePdf");
      await downloadSchedulePdf(name, input, o);
      setOpen(false);
    } catch {
      toast.error("No se ha podido generar el PDF");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button onClick={() => setOpen(true)}><FileDown size={14} /> Exportar</Button>
      <SlateModal open={open} onClose={() => setOpen(false)} title="Exportar PDF" width="max-w-xl"
        footer={<>
          <span className="mr-auto text-[11.5px] text-slate-400">A4 horizontal</span>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
          <ModalPrimary loading={busy} onClick={run}>Descargar PDF</ModalPrimary>
        </>}>
        <div className="divide-y divide-slate-100">
          <Row label="Documento">
            <Segmented value={o.doc} onChange={(v) => set("doc", v)} options={[{ value: "plan", label: "Plan de rodaje" }, { value: "dood", label: "DOOD" }]} />
          </Row>
          {o.doc === "plan" ? (
            <>
              <Row label="Detalle" hint={DETAIL_HINT[o.detail]}>
                <Segmented value={o.detail} onChange={(v) => set("detail", v)} options={[{ value: "compact", label: "Compacto" }, { value: "standard", label: "Estándar" }, { value: "full", label: "Completo" }]} />
              </Row>
              <Row label="Reparto" hint={o.castMode === "names"
                ? "Nombres separados por comas. El resumen pasa bajo la localización para dejarles sitio."
                : "Una columna por personaje con su número, como la tablilla clásica, y la leyenda al final."}>
                <Segmented value={o.castMode} onChange={(v) => set("castMode", v)} options={[{ value: "names", label: "Nombres" }, { value: "numbers", label: "Números" }]} />
              </Row>
            </>
          ) : (
            <Row label="Incluir">
              <Checkbox checked={o.doodLocations} onChange={(v) => set("doodLocations", v)} label="Localizaciones" hint="Una segunda página con los días de cada localización" />
              {o.doodLocations && <Checkbox checked={o.locationHolds} onChange={(v) => set("locationHolds", v)} label="Esperas en localizaciones" hint="Marca como H los días entre el primero y el último en que no se rueda" />}
            </Row>
          )}
          <Row label="Color" hint={o.color === "bw" ? "Grises con contraste suficiente para imprimir o fotocopiar." : undefined}>
            <Segmented value={o.color} onChange={(v) => set("color", v)} options={[{ value: "color", label: "Color" }, { value: "bw", label: "Blanco y negro" }]} />
          </Row>
          <Row label="Versión">
            <Input value={o.version} onChange={(e) => set("version", e.target.value)} placeholder="Ej. v3 o Azul" className="max-w-[180px]" />
          </Row>
        </div>
      </SlateModal>
    </>
  );
}
