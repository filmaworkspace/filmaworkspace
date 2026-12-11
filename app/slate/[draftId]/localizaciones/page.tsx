"use client";

// ─── Localizaciones ──────────────────────────────────────────────────────────
// Dónde se rueda cada sitio del guion, en qué punto está la búsqueda y qué
// secuencias pasan ahí (sale del desglose).

import { useMemo } from "react";
import { useParams } from "next/navigation";
import { MapPin, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { IconButton } from "@/components/ds";
import { AddButton, EmptyHint, INLINE, InlineText, SectionPage, TH } from "@/components/slate/ui";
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
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          <thead>
            <tr>
              <th className={`${TH} w-[22%]`}>Localización</th>
              <th className={`${TH} w-36`}>Estado</th>
              <th className={`${TH} w-[24%]`}>Dirección</th>
              <th className={`${TH} w-[16%]`}>Contacto</th>
              <th className={TH}>Secuencias</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {locations.map((l) => {
              const codes = byLocation.get(l.id) || [];
              return (
                <tr key={l.id} className="group">
                  <td className="border-t border-slate-100 py-1 pr-2">
                    <InlineText value={l.name} placeholder="NOMBRE" onSave={(v) => save(l.id, { name: v.trim().toUpperCase() })} className="font-semibold uppercase" />
                  </td>
                  <td className="border-t border-slate-100 py-1 pr-2">
                    <div className="flex items-center gap-1">
                      <span className="ml-2 h-2 w-2 flex-shrink-0 rounded-full" style={{ background: STATUS_DOT[l.status] }} />
                      <select value={l.status} onChange={(e) => save(l.id, { status: e.target.value as LocationStatus })} aria-label="Estado" className={`${INLINE} cursor-pointer`}>
                        {LOCATION_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                  </td>
                  <td className="border-t border-slate-100 py-1 pr-2"><InlineText value={l.address} placeholder="Dirección" onSave={(v) => save(l.id, { address: v })} /></td>
                  <td className="border-t border-slate-100 py-1 pr-2"><InlineText value={l.contact} placeholder="Contacto" onSave={(v) => save(l.id, { contact: v })} /></td>
                  <td className="border-t border-slate-100 px-2 py-2">
                    {codes.length ? (
                      <div className="flex flex-wrap gap-1">{codes.map((c, i) => <span key={i} className="rounded bg-slate-100 px-1.5 py-px font-mono text-[11px] text-slate-600">{c}</span>)}</div>
                    ) : <span className="text-[12px] text-slate-300">En ninguna</span>}
                  </td>
                  <td className="border-t border-slate-100 py-1 text-right">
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
