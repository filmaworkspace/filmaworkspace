"use client";

// ─── Equipo ──────────────────────────────────────────────────────────────────
// Equipo técnico del proyecto por departamentos. Es la lista de desarrollo:
// cuando el proyecto pasa a producción, el equipo real se gestiona en Filma.

import { useParams } from "next/navigation";
import { Check, Trash2, UsersRound } from "lucide-react";
import { toast } from "@/lib/toast";
import { IconButton } from "@/components/ds";
import { AddButton, EmptyHint, InlineSelect, InlineText, SectionPage, TH } from "@/components/slate/ui";
import { SLATE_ACCENT } from "@/lib/slate";
import { CREW_DEPARTMENTS, addSlateItem, deleteSlateItem, nextOrder, updateSlateItem, useSlateItems, type CrewDepartment, type CrewItem } from "@/lib/slate/production";

export default function EquipoPage() {
  const { draftId } = useParams<{ draftId: string }>();
  const { items: crew, loading } = useSlateItems(draftId, "crew");
  const save = (id: string, patch: Partial<CrewItem>) => updateSlateItem(draftId, id, patch).catch(() => toast.error("No se ha podido guardar"));
  const add = (department: CrewDepartment = "Producción") =>
    addSlateItem(draftId, "crew", { name: "", position: "", department, email: "", phone: "", confirmed: false }, nextOrder(crew));

  const groups = CREW_DEPARTMENTS.map((d) => ({ d, people: crew.filter((c) => c.department === d) })).filter((g) => g.people.length);

  return (
    <SectionPage title="Equipo" actions={crew.length > 0 ? <AddButton onClick={() => add()}>Persona</AddButton> : undefined}>
      {!loading && crew.length === 0 ? (
        <EmptyHint icon={UsersRound} title="Aún no hay equipo" action={<AddButton onClick={() => add("Dirección")}>Primera persona</AddButton>} />
      ) : (
        <div className="space-y-8">
          {groups.map(({ d, people }) => (
            <div key={d}>
              <div className="mb-1 flex items-center gap-3">
                <h2 className="text-[13px] font-semibold text-slate-900">{d}</h2>
                <span className="h-px flex-1 bg-slate-100" />
                <button onClick={() => add(d)} className="text-[12px] text-slate-400 transition-colors hover:text-[#E2762D]">Añadir</button>
              </div>
              <table className="w-full border-separate border-spacing-0 text-[13px]">
                <thead>
                  <tr>
                    <th className={`${TH} w-[22%]`}>Nombre</th>
                    <th className={`${TH} w-[20%]`}>Puesto</th>
                    <th className={`${TH} w-[17%]`}>Departamento</th>
                    <th className={TH}>Email</th>
                    <th className={`${TH} w-36`}>Teléfono</th>
                    <th className={`${TH} w-24 text-center`}>Confirmado</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {people.map((c) => (
                    <tr key={c.id} className="group">
                      <td className="border-t border-slate-100 py-1 pr-2"><InlineText value={c.name} placeholder="Nombre" onSave={(v) => save(c.id, { name: v })} className="font-medium" /></td>
                      <td className="border-t border-slate-100 py-1 pr-2"><InlineText value={c.position} placeholder="Puesto" onSave={(v) => save(c.id, { position: v })} /></td>
                      <td className="border-t border-slate-100 py-1 pr-2">
                        <InlineSelect value={c.department} ariaLabel="Departamento" onChange={(v) => save(c.id, { department: v })} options={CREW_DEPARTMENTS.map((x) => ({ value: x, label: x }))} />
                      </td>
                      <td className="border-t border-slate-100 py-1 pr-2"><InlineText value={c.email} placeholder="Email" onSave={(v) => save(c.id, { email: v.trim() })} /></td>
                      <td className="border-t border-slate-100 py-1 pr-2"><InlineText value={c.phone} placeholder="Teléfono" onSave={(v) => save(c.id, { phone: v })} className="tabular-nums" /></td>
                      <td className="border-t border-slate-100 py-1 text-center">
                        <button onClick={() => save(c.id, { confirmed: !c.confirmed })} aria-label={c.confirmed ? "Confirmado" : "Sin confirmar"} aria-pressed={c.confirmed}
                          className={`inline-flex h-5 w-5 items-center justify-center rounded-md border transition-colors ${c.confirmed ? "border-transparent text-white" : "border-slate-300 text-transparent hover:border-slate-400"}`}
                          style={{ background: c.confirmed ? SLATE_ACCENT : undefined }}>
                          <Check size={12} strokeWidth={3} />
                        </button>
                      </td>
                      <td className="border-t border-slate-100 py-1 text-right">
                        <span className="opacity-0 transition-opacity group-hover:opacity-100">
                          <IconButton label="Borrar" onClick={() => deleteSlateItem(draftId, c.id)}><Trash2 size={13} /></IconButton>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </SectionPage>
  );
}
