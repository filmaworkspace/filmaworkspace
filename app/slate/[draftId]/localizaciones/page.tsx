"use client";

// ─── Localizaciones ──────────────────────────────────────────────────────────
// Dónde se rueda cada sitio del guion, en qué punto está la búsqueda y qué
// secuencias pasan ahí (sale del desglose).

import { SlateSelect } from "@/components/slate/SlateSelect";
import { useMemo } from "react";
import { useParams } from "next/navigation";
import { MapPin, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { parseCoords } from "@/lib/slate/sun";
import { IconButton } from "@/components/ds";
import { AddButton, EmptyHint, INLINE, InlineText, SectionPage, TABLE, TD, TH } from "@/components/slate/ui";
import {
  LOCATION_STATUSES, addSlateItem, batchUpdate, nextOrder, sortScenes, updateSlateItem, useSlateItems, type LocationItem, type LocationStatus,
} from "@/lib/slate/production";

const STATUS_DOT: Record<LocationStatus, string> = { Buscando: "#CBD5E1", Propuesta: "#EE9A5E", Confirmada: "#E2762D" };

export default function LocalizacionesPage() {
  const { draftId } = useParams<{ draftId: string }>();
  const { items: locations, loading } = useSlateItems(draftId, "location");
  const { items: scenes } = useSlateItems(draftId, "scene");

  const byLocation = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const s of [...scenes].sort(sortScenes)) if (s.locationId) m.set(s.locationId, [...(m.get(s.locationId) || []), s.episode ? `${s.episode}/${s.number}` : s.number]);
    return m;
  }, [scenes]);

  const save = (id: string, patch: Partial<LocationItem>) => updateSlateItem(draftId, id, patch).catch(() => toast.error("No se ha podido guardar"));
  const add = () => addSlateItem(draftId, "location", { name: "", address: "", status: "Buscando", contact: "", notes: "" }, nextOrder(locations));
  const remove = (l: LocationItem) => void batchUpdate(draftId, scenes.filter((s) => s.locationId === l.id).map((s) => ({ id: s.id, patch: { locationId: null } })), [l.id]);

  return (
    <SectionPage title="Localizaciones" actions={locations.length > 0 ? <AddButton onClick={add}>Localización</AddButton> : undefined}>
      {!loading && locations.length === 0 ? (
        <EmptyHint icon={MapPin} title="Aún no hay localizaciones" action={<AddButton onClick={add}>Primera localización</AddButton>} />
      ) : (
        <table className={TABLE}>
          <thead>
            <tr>
              <th className={`${TH} w-[18%]`}>Localización</th>
              <th className={`${TH} w-32`}>Estado</th>
              <th className={`${TH} w-[20%]`}>Dirección</th>
              <th className={`${TH} w-[13%]`} title="Pega unas coordenadas o un enlace de mapas: se usan para la luz y el mapa de la orden de rodaje">Coordenadas</th>
              <th className={`${TH} w-[13%]`}>Contacto</th>
              <th className={TH}>Secuencias</th>
              <th className={`${TH} w-10`} />
            </tr>
          </thead>
          <tbody>
            {locations.map((l) => {
              const codes = byLocation.get(l.id) || [];
              return (
                <tr key={l.id} className="group">
                  <td className={TD}>
                    <InlineText value={l.name} placeholder="NOMBRE" onSave={(v) => save(l.id, { name: v.trim().toUpperCase() })} className="font-medium" />
                  </td>
                  <td className={TD}>
                    <div className="flex items-center gap-1">
                      <SlateSelect value={l.status} onChange={(v) => { if (v) save(l.id, { status: v as LocationStatus }); }} ariaLabel="Estado"
                        options={LOCATION_STATUSES.map((s) => ({ value: s, label: s, color: STATUS_DOT[s] }))} />
                    </div>
                  </td>
                  <td className={TD}><InlineText value={l.address} placeholder="Dirección" onSave={(v) => save(l.id, { address: v })} /></td>
                  <td className={TD}>
                    <InlineText value={l.coords || ""} placeholder="Lat, long o enlace" onSave={(v) => {
                      const c = parseCoords(v);
                      if (v.trim() && !c) { toast.error("No reconozco esas coordenadas. Pega «40.41, -3.70» o un enlace de Google Maps"); return; }
                      save(l.id, { coords: c ? `${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}` : "" });
                    }} className="tabular-nums" />
                  </td>
                  <td className={TD}><InlineText value={l.contact} placeholder="Contacto" onSave={(v) => save(l.id, { contact: v })} /></td>
                  <td className={`${TD} px-2.5 py-1`}>
                    {codes.length ? (
                      <div className="flex flex-wrap gap-1">{codes.map((c, i) => <span key={i} className="rounded bg-slate-100 px-1.5 py-px text-[11.5px] tabular-nums text-slate-600">{c}</span>)}</div>
                    ) : <span className="text-[12px] text-slate-300">En ninguna</span>}
                  </td>
                  <td className={`${TD} text-right`}>
                    <span className="opacity-0 transition-opacity group-hover:opacity-100">
                      <IconButton label="Borrar localización" onClick={() => remove(l)}><Trash2 size={13} /></IconButton>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </SectionPage>
  );
}
