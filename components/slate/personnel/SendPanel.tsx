"use client";

// Enviar al presupuesto: a qué cuenta va cada concepto, cómo se lleva la
// Seguridad Social (tres plantillas) y la diferencia con lo que ya hay antes
// de enviar.

import { useState } from "react";
import { Send } from "lucide-react";
import { SS_TEMPLATE_LABEL, type PersonnelDestinations, type SsTemplate } from "@/lib/slate/personnel";
import { DIFF_LABEL, pendingCount, type DiffItem, type DiffStatus } from "@/lib/slate/personnelSend";
import { BOX, LABEL, money, signed0 } from "./parts";

const TEMPLATE_HINT: Record<SsTemplate, string> = {
  account: "Una línea por régimen y fase en la cuenta de cargas sociales",
  fringes: "Cada línea de salario lleva su % efectivo (topes y mínimos incluidos)",
  chapter: "Una línea de Seguridad Social al final de cada capítulo (cuenta .99)",
};
const STATUS_TONE: Record<DiffStatus, string> = {
  new: "text-[#2F52E0]", adopt: "text-[#2F52E0]", update: "text-[#B4561B]", same: "text-slate-400", detached: "text-red-600", remove: "text-red-600",
};

export default function SendPanel({ dest, onDest, diff, locked, sending, onSend }: {
  dest: PersonnelDestinations; onDest: (patch: Partial<PersonnelDestinations>) => void; diff: DiffItem[];
  locked: boolean; sending: boolean; onSend: (relink: Set<string>) => void;
}) {
  const [relink, setRelink] = useState<Set<string>>(new Set());
  const [showSame, setShowSame] = useState(false);
  const pending = pendingCount(diff) + relink.size;
  const field = (k: keyof PersonnelDestinations, label: string) => (
    <label key={k}><span className={LABEL}>{label}</span>
      <input disabled={locked} value={dest[k] as string} onChange={(e) => onDest({ [k]: e.target.value } as Partial<PersonnelDestinations>)} className={`${BOX} font-mono`} />
    </label>
  );
  const visible = diff.filter((d) => showSame || d.status !== "same");
  const sum = (f: (d: DiffItem) => number) => diff.reduce((a, d) => a + f(d), 0);

  return (
    <div className="space-y-7">
      <section>
        <p className="mb-2 text-[12px] font-semibold text-slate-900">Seguridad Social</p>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(SS_TEMPLATE_LABEL) as SsTemplate[]).map((t) => (
            <button key={t} disabled={locked} onClick={() => onDest({ ssTemplate: t })}
              className={`rounded-xl border px-3.5 py-3 text-left transition-colors ${dest.ssTemplate === t ? "border-slate-900 bg-white" : "border-slate-200 bg-white hover:border-slate-300"}`}>
              <span className="block text-[13px] font-medium text-slate-900">{SS_TEMPLATE_LABEL[t]}</span>
              <span className="mt-0.5 block text-[11.5px] text-slate-500">{TEMPLATE_HINT[t]}</span>
            </button>
          ))}
        </div>
      </section>

      <section>
        <p className="mb-2 text-[12px] font-semibold text-slate-900">Cuentas de destino <span className="font-normal text-slate-500">· el salario va a la cuenta de cada fila</span></p>
        <div className="grid grid-cols-5 gap-3">
          {dest.ssTemplate !== "chapter" && field("ssGeneral", "SS Régimen General")}
          {dest.ssTemplate !== "chapter" && field("ssArtista", "SS Artistas")}
          {field("overtimeSpecialPrefix", "Cuentas con horas extra aparte")}
          {field("overtimeSpecial", "Sus horas extra")}
          {field("overtimeOther", "Resto de horas extra")}
          {field("dietas", "Dietas")}
          {field("comidasPrep", "Comidas preparación")}
          {field("comidasPost", "Comidas postproducción")}
          {field("kmCoche", "Kilometraje y coche")}
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-center gap-3">
          <p className="text-[12px] font-semibold text-slate-900">Antes de enviar</p>
          <span className="text-[12px] text-slate-500">{pending ? `${pending} ${pending === 1 ? "cambio" : "cambios"} sin enviar` : "Todo enviado"} · en el presupuesto {money(sum((d) => d.before)) || "0 €"} → {money(sum((d) => d.after)) || "0 €"}</span>
          <label className="ml-auto flex items-center gap-1.5 text-[12px] text-slate-500"><input type="checkbox" checked={showSame} onChange={(e) => setShowSame(e.target.checked)} className="accent-slate-900" /> Ver también lo que no cambia</label>
          <button disabled={locked || sending || !pending} onClick={() => onSend(relink)}
            className="flex h-[34px] items-center gap-1.5 rounded-lg bg-[#121212] px-3.5 text-[12.5px] font-medium text-white hover:bg-black disabled:opacity-40">
            <Send size={13} /> {sending ? "Enviando…" : "Enviar al presupuesto"}
          </button>
        </div>
        {locked && <p className="mb-2 text-[12px] text-slate-500">Escenario aprobado y bloqueado: no se envía. Duplícalo para seguir trabajando.</p>}
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="bg-[#F7F7F6] text-left text-[11px] font-medium text-slate-500">
                <th className="h-8 w-[110px] border-b border-slate-200 px-3">Cuenta</th>
                <th className="h-8 border-b border-slate-200 px-2">Línea</th>
                <th className="h-8 w-[120px] border-b border-slate-200 px-2">Cambio</th>
                <th className="h-8 w-[120px] border-b border-slate-200 px-2 text-right">Ahora</th>
                <th className="h-8 w-[120px] border-b border-slate-200 px-2 text-right">Después</th>
                <th className="h-8 w-[110px] border-b border-slate-200 px-3 text-right">Diferencia</th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-[12.5px] text-slate-500">Nada que enviar todavía.</td></tr>}
              {visible.map((d) => (
                <tr key={d.key} className="border-b border-slate-100 last:border-b-0">
                  <td className="px-3 py-2 font-mono text-[12px] text-slate-700">{d.code}{d.createSub && <span className="ml-1 font-sans text-[10.5px] text-slate-400">nueva</span>}</td>
                  <td className="px-2 py-2 text-slate-800">{d.description}{d.planned?.fringePct != null && <span className="ml-1.5 text-[11px] text-slate-500">· SS {d.planned.fringePct.toLocaleString("es-ES")} %</span>}</td>
                  <td className={`px-2 py-2 text-[12px] font-medium ${STATUS_TONE[d.status]}`}>
                    {d.status === "detached" ? (
                      <label className="flex items-center gap-1.5" title="Alguien ha cambiado el importe en el presupuesto. No se toca salvo que la vuelvas a vincular.">
                        <input type="checkbox" disabled={locked} checked={relink.has(d.key)} onChange={(e) => { const n = new Set(relink); if (e.target.checked) n.add(d.key); else n.delete(d.key); setRelink(n); }} className="accent-slate-900" />
                        {relink.has(d.key) ? "Volver a vincular" : DIFF_LABEL[d.status]}
                      </label>
                    ) : DIFF_LABEL[d.status]}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-500">{money(d.before)}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-900">{d.status === "remove" ? "" : money(d.after)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-700">{Math.abs(d.after - d.before) >= 0.5 && d.status !== "detached" ? signed0(d.after - d.before) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
