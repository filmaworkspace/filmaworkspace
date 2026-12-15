"use client";

// Tabla de la Mesa de personal: una fila por persona o puesto, agrupadas por
// capítulo o cuenta, con total por fila y por grupo y fila de totales al pie.
// Las celdas calculadas explican de dónde salen al pasar el ratón.

import { Fragment } from "react";
import { AlertTriangle, ChevronRight, Plus } from "lucide-react";
import {
  PHASE_SHORT, RATE_LABEL, relSpan, totalsOf,
  type PersonnelHeader, type PersonnelRow, type RateType, type RowResult,
} from "@/lib/slate/personnel";
import { ExprInput, HoverTip, money } from "./parts";

const TH = "h-8 whitespace-nowrap border-b border-slate-200 bg-[#F7F7F6] px-2 text-left text-[11px] font-medium text-slate-500";
const TD = "border-b border-slate-100 px-1 py-px align-middle";
const NUMC = "px-2 text-right tabular-nums text-[12.5px] text-slate-900";
const IN = "w-full min-w-0 rounded bg-transparent px-1.5 py-1 text-[12.5px] text-slate-900 placeholder:text-slate-300 hover:bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#E2762D]/50 disabled:hover:bg-transparent";
const n2 = (n: number) => (Math.round(n * 100) / 100).toLocaleString("es-ES", { maximumFractionDigits: 2 });
const fmtD = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;

export function whenSummary(row: PersonnelRow, header: PersonnelHeader, values: Record<string, number>): string {
  const u = RATE_LABEL[row.rateType].toLowerCase();
  if (row.mode === "daily") return `${row.jornadas || 0} jornadas${row.dailyGrouped ? " · 1 contrato" : ""}`;
  if (row.mode === "dates") {
    const t = (row.tramos || []).filter((x) => x.start && x.end);
    if (!t.length) return "Sin fechas";
    return t.map((x) => `${fmtD(x.start)}–${fmtD(x.end)}`).join(", ");
  }
  if (row.mode === "relative") {
    const segs = row.rel || [];
    if (!segs.length) return "Sin tramos";
    return segs.map((s) => {
      const sp = relSpan(s, header, values);
      const w = s.weeks.trim() || "toda";
      return sp ? `${fmtD(sp.start)}–${fmtD(sp.end)}` : `${PHASE_SHORT[s.phase]} sem. ${s.fromWeek || 1}, ${w === "toda" ? "toda la fase" : `${w} sem`}`;
    }).join(", ");
  }
  const years = row.split?.length ? ` · ${row.year || header.year}/${row.split.map((s) => s.year).join("/")}` : row.year ? ` · ${row.year}` : "";
  if (row.rateType === "ta") return `T/A · ${row.taMonths || 0} meses${years}`;
  const parts = (["prep", "prod", "post"] as const).filter((p) => row.units[p] && row.units[p] !== "0").map((p) => `${PHASE_SHORT[p]} ${row.units[p]}`);
  const plural: Record<string, string> = { día: "días", semana: "sem", mes: "meses" };
  return parts.length ? `${parts.join(" · ")} ${plural[u] || u}${years}` : "Sin unidades";
}

export default function PersonnelTable({ rows, results, header, values, readOnly, onChange, onOpen, onAdd, onCreateGlobal }: {
  rows: PersonnelRow[]; results: Record<string, RowResult>; header: PersonnelHeader; values: Record<string, number>; readOnly: boolean;
  onChange: (id: string, patch: Partial<PersonnelRow>) => void; onOpen: (id: string, focus?: string) => void;
  onAdd: (group: string) => void; onCreateGlobal: (code: string) => void;
}) {
  const sorted = [...rows].sort((a, b) => a.order - b.order);
  const groups: { name: string; rows: PersonnelRow[] }[] = [];
  for (const r of sorted) {
    const g = groups.find((x) => x.name === r.group);
    if (g) g.rows.push(r); else groups.push({ name: r.group, rows: [r] });
  }
  const totals = totalsOf(rows, results);
  const extrasOf = (r: RowResult) => r.overtime + r.dietas + r.comidasPrep + r.comidasPost + r.kmCoche;

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full min-w-[1160px] table-fixed border-collapse text-[12.5px] [&_tbody_tr:hover]:bg-[#FAFAF9]">
        <thead>
          <tr>
            <th className={`${TH} w-[80px]`}>Cuenta</th>
            <th className={TH}>Puesto</th>
            <th className={`${TH} w-[128px]`}>Nombre</th>
            <th className={`${TH} w-[84px]`} title="Régimen y grupo de cotización">Cotiza</th>
            <th className={`${TH} w-[74px]`}>Tarifa por</th>
            <th className={`${TH} w-[84px] text-right`}>Tarifa</th>
            <th className={`${TH} w-[158px]`}>Cuándo</th>
            <th className={`${TH} w-[102px] text-right`}>Salario</th>
            <th className={`${TH} w-[126px] text-right`}>Seg. Social</th>
            <th className={`${TH} w-[96px] text-right`}>Complementos</th>
            <th className={`${TH} w-[108px] text-right`}>Total</th>
            <th className={`${TH} w-[30px]`}></th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const gt = g.rows.reduce((a, r) => a + (results[r.id]?.total || 0), 0);
            return (
              <Fragment key={g.name || "_"}>
                <tr className="bg-white">
                  <td colSpan={10} className="border-b border-slate-100 px-3 pb-1.5 pt-4 text-[12px] font-semibold text-slate-900">{g.name || "Sin grupo"}</td>
                  <td className="border-b border-slate-100 px-2 pb-1.5 pt-4 text-right text-[12px] font-semibold tabular-nums text-slate-900">{money(gt)}</td>
                  <td className="border-b border-slate-100" />
                </tr>
                {g.rows.map((row) => {
                  const r = results[row.id];
                  const set = (patch: Partial<PersonnelRow>) => onChange(row.id, patch);
                  const warn = r?.warnings || [];
                  const multi = (r?.years.length || 0) > 1;
                  return (
                    <tr key={row.id} className="group">
                      <td className={TD}><input disabled={readOnly} value={row.account} onChange={(e) => set({ account: e.target.value })} aria-label="Cuenta" className={`${IN} font-mono text-[12px]`} placeholder="00.00.00" /></td>
                      <td className={TD}><input disabled={readOnly} value={row.description} title={row.description} onChange={(e) => set({ description: e.target.value })} aria-label="Puesto" className={IN} placeholder="Puesto" /></td>
                      <td className={TD}><input disabled={readOnly} value={row.name} onChange={(e) => set({ name: e.target.value })} aria-label="Nombre" className={IN} placeholder="—" /></td>
                      <td className={TD}>
                        <select disabled={readOnly} value={`${row.regime}:${row.grupo}`} onChange={(e) => { const [rg, g] = e.target.value.split(":"); set({ regime: rg as PersonnelRow["regime"], grupo: Number(g) }); }}
                          aria-label="Régimen y grupo de cotización" title={`${row.regime === "artista" ? "Artista" : "Régimen General"}, grupo ${row.grupo}`} className={`${IN} cursor-pointer appearance-none`}>
                          {(["general", "artista"] as const).map((rg) => Array.from({ length: 11 }, (_, i) => (
                            <option key={`${rg}${i}`} value={`${rg}:${i + 1}`}>{rg === "artista" ? "Art." : "Gral."} {i + 1}</option>
                          )))}
                        </select>
                      </td>
                      <td className={TD}>
                        <select disabled={readOnly || row.mode === "daily"} value={row.rateType} onChange={(e) => set({ rateType: e.target.value as RateType })} aria-label="Tarifa por" className={`${IN} cursor-pointer appearance-none`}>
                          {(Object.keys(RATE_LABEL) as RateType[]).map((k) => <option key={k} value={k}>{RATE_LABEL[k]}</option>)}
                        </select>
                      </td>
                      <td className={TD}><ExprInput value={row.rate} onChange={(v) => set({ rate: v })} values={values} onCreateGlobal={onCreateGlobal} disabled={readOnly} ariaLabel="Tarifa" /></td>
                      <td className={TD}>
                        <button onClick={() => onOpen(row.id, "when")} className="flex w-full items-center gap-1 rounded px-1.5 py-1 text-left text-[12px] text-slate-700 hover:bg-slate-50">
                          <span className="truncate">{whenSummary(row, header, values)}</span>
                        </button>
                      </td>
                      <td className={`${TD} ${NUMC}`}>
                        <HoverTip lines={[...(r?.explain.salary || []), r?.days ? `${n2(r.days)} días de alta` : ""]}>{money(r?.salary || 0)}</HoverTip>
                      </td>
                      <td className={`${TD} ${NUMC}`}>
                        <HoverTip lines={[...(r?.explain.base || []), ...(r?.explain.ss || [])]} className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                          {multi && <span className="rounded bg-slate-100 px-1 py-px text-[10px] font-medium text-slate-600">{r!.years.map((y) => String(y.year).slice(2)).join("·")}</span>}
                          {money(r?.ss || 0)}
                        </HoverTip>
                      </td>
                      <td className={`${TD} ${NUMC}`}>
                        <HoverTip lines={[...(r?.explain.overtime || []).map((l) => `Horas extra: ${l}`), ...(r?.explain.dietas || []).map((l) => `Dietas: ${l}`), ...(r?.explain.comidas || []).map((l) => `Comidas: ${l}`), ...(r?.explain.kmCoche || []).map((l) => `Km y coche: ${l}`)]}>
                          <button onClick={() => onOpen(row.id, "extras")} className="tabular-nums hover:underline">{r && extrasOf(r) ? money(extrasOf(r)) : <span className="text-slate-300">Añadir</span>}</button>
                        </HoverTip>
                      </td>
                      <td className={`${TD} ${NUMC} font-semibold`}>
                        <HoverTip lines={r?.explain.total || []}>{money(r?.total || 0)}</HoverTip>
                      </td>
                      <td className={`${TD} text-center`}>
                        {r && (r.errors.length || warn.length) ? (
                          <HoverTip lines={[...r.errors, ...warn.map((w) => w.text)]}>
                            <button onClick={() => onOpen(row.id)} aria-label="Avisos" className={r.errors.length ? "text-red-500" : "text-[#E2762D]"}><AlertTriangle size={13} /></button>
                          </HoverTip>
                        ) : (
                          <button onClick={() => onOpen(row.id)} aria-label="Abrir fila" className="text-slate-300 opacity-0 transition-opacity hover:text-slate-700 group-hover:opacity-100"><ChevronRight size={14} /></button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!readOnly && (
                  <tr>
                    <td colSpan={12} className="border-b border-slate-100 px-2 py-1">
                      <button onClick={() => onAdd(g.name)} className="flex items-center gap-1 rounded px-1.5 py-1 text-[12px] text-slate-400 hover:text-slate-800"><Plus size={12} /> Fila</button>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="bg-[#F7F7F6] text-[12.5px] font-semibold text-slate-900">
            <td colSpan={7} className="px-3 py-2.5">Total · {rows.length} {rows.length === 1 ? "fila" : "filas"}</td>
            <td className={`${NUMC} font-semibold`}>{money(totals.salary)}</td>
            <td className={`${NUMC} font-semibold`}>
              <HoverTip lines={[`Régimen General ${money(totals.ssGeneral) || "0 €"}`, `Artistas ${money(totals.ssArtista) || "0 €"}`]}>{money(totals.ss)}</HoverTip>
            </td>
            <td className={`${NUMC} font-semibold`}>{money(totals.overtime + totals.dietas + totals.comidasPrep + totals.comidasPost + totals.kmCoche)}</td>
            <td className={`${NUMC} font-semibold`}>{money(totals.total)}</td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
