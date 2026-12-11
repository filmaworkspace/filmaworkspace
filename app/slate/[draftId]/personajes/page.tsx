"use client";

// ─── Personajes ──────────────────────────────────────────────────────────────
// Desglose de personajes: tipo, quién lo interpreta y en qué secuencias sale
// (sale del desglose de secuencias, no se escribe a mano).

import { useMemo } from "react";
import { useParams } from "next/navigation";
import { Clapperboard, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { IconButton } from "@/components/ds";
import { AddButton, EmptyHint, InlineSelect, InlineText, SectionPage, TABLE, TD, TH } from "@/components/slate/ui";
import {
  CHARACTER_ROLES, addSlateItem, batchUpdate, fmtEighths, nextOrder, sortScenes, updateSlateItem, useSlateItems, type CharacterItem,
} from "@/lib/slate/production";

export default function PersonajesPage() {
  const { draftId } = useParams<{ draftId: string }>();
  const { items: characters, loading } = useSlateItems(draftId, "character");
  const { items: scenes } = useSlateItems(draftId, "scene");

  const byCharacter = useMemo(() => {
    const m = new Map<string, { codes: string[]; eighths: number }>();
    for (const s of [...scenes].sort(sortScenes)) for (const id of s.characterIds) {
      const e = m.get(id) || { codes: [], eighths: 0 };
      e.codes.push(s.episode ? `${s.episode}/${s.number}` : s.number); e.eighths += s.eighths || 0; m.set(id, e);
    }
    return m;
  }, [scenes]);

  const save = (id: string, patch: Partial<CharacterItem>) => updateSlateItem(draftId, id, patch).catch(() => toast.error("No se ha podido guardar"));
  const add = () => addSlateItem(draftId, "character", { name: "", role: "Secundario", actor: "", notes: "" }, nextOrder(characters));
  const remove = (c: CharacterItem) => {
    // Quitarlo también de las secuencias donde aparece
    const updates = scenes.filter((s) => s.characterIds.includes(c.id)).map((s) => ({ id: s.id, patch: { characterIds: s.characterIds.filter((x) => x !== c.id) } }));
    void batchUpdate(draftId, updates, [c.id]);
  };
  const rank = (c: CharacterItem) => CHARACTER_ROLES.indexOf(c.role);
  const sorted = [...characters].sort((a, b) => rank(a) - rank(b) || (byCharacter.get(b.id)?.codes.length || 0) - (byCharacter.get(a.id)?.codes.length || 0) || a.order - b.order);

  return (
    <SectionPage title="Personajes" actions={characters.length > 0 ? <AddButton onClick={add}>Personaje</AddButton> : undefined}>
      {!loading && characters.length === 0 ? (
        <EmptyHint icon={Clapperboard} title="Aún no hay personajes" action={<AddButton onClick={add}>Primer personaje</AddButton>} />
      ) : (
        <table className={TABLE}>
          <thead>
            <tr>
              <th className={`${TH} w-[18%]`}>Personaje</th>
              <th className={`${TH} w-32`}>Tipo</th>
              <th className={`${TH} w-[15%]`}>Intérprete</th>
              <th className={`${TH} w-[16%]`}>Email</th>
              <th className={`${TH} w-32`}>Teléfono</th>
              <th className={TH}>Secuencias</th>
              <th className={`${TH} w-20 text-right`}>Págs.</th>
              <th className={`${TH} w-10`} />
            </tr>
          </thead>
          <tbody>
            {sorted.map((c) => {
              const app = byCharacter.get(c.id);
              return (
                <tr key={c.id} className="group">
                  <td className={TD}>
                    <InlineText value={c.name} placeholder="NOMBRE" onSave={(v) => save(c.id, { name: v.trim().toUpperCase() })} className="font-medium" />
                  </td>
                  <td className={TD}>
                    <InlineSelect value={c.role} ariaLabel="Tipo" onChange={(v) => save(c.id, { role: v })} options={CHARACTER_ROLES.map((r) => ({ value: r, label: r }))} />
                  </td>
                  <td className={TD}>
                    <InlineText value={c.actor} placeholder="Por decidir" onSave={(v) => save(c.id, { actor: v })} />
                  </td>
                  <td className={TD}><InlineText value={c.actorEmail || ""} placeholder="Para la orden de rodaje" onSave={(v) => save(c.id, { actorEmail: v.trim() })} /></td>
                  <td className={TD}><InlineText value={c.actorPhone || ""} placeholder="Teléfono" onSave={(v) => save(c.id, { actorPhone: v.trim() })} /></td>
                  <td className={`${TD} px-2.5 py-1`}>
                    {app ? (
                      <div className="flex flex-wrap gap-1">
                        {app.codes.map((code, i) => <span key={i} className="rounded bg-slate-100 px-1.5 py-px text-[11.5px] tabular-nums text-slate-600">{code}</span>)}
                      </div>
                    ) : <span className="text-[12px] text-slate-300">En ninguna</span>}
                  </td>
                  <td className={`${TD} px-2.5 text-right tabular-nums text-slate-700`}>{app ? fmtEighths(app.eighths) : ""}</td>
                  <td className={`${TD} text-right`}>
                    <span className="opacity-0 transition-opacity group-hover:opacity-100">
                      <IconButton label="Borrar personaje" onClick={() => remove(c)}><Trash2 size={13} /></IconButton>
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
