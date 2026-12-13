// ─── Propuestas del plan para el presupuesto ─────────────────────────────────
// Lo que el plan de rodaje sabe (días, secuencias, quién sale cuándo, dónde se
// rueda, qué hace falta) convertido en propuestas para el presupuesto. Nada se
// aplica solo: el usuario elige qué entra, lo edita antes y lo puede seguir
// editando después como cualquier otra línea.

import { CHARACTER_ROLES, ELEMENT_CATEGORIES, type CharacterItem, type CrewItem, type DayItem, type ElementCategory, type LocationItem, type SceneItem } from "@/lib/slate/production";

export interface GlobalProposal { code: string; label: string; value: number; hint: string }

export interface LineProposal {
  key: string;
  code: string; description: string;
  /** Cantidad: un número o una fórmula con Globales (p.ej. SEMANAS_RODAJE). */
  units: string; unit: string; rate: string;
  hint: string;
  /** Texto con el que se reconoce si ya está en la partida destino. */
  match: string;
}

export interface LineGroup { id: string; label: string; keywords: string[]; lines: LineProposal[] }

export interface PlanInput { days: DayItem[]; scenes: SceneItem[]; characters: CharacterItem[]; locations: LocationItem[]; crew: CrewItem[] }

const daysOf = (scenes: SceneItem[]) => new Set(scenes.map((s) => s.dayId).filter((d): d is string => !!d)).size;
const codeFrom = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ]/g, "").trim().split(/\s+/)
  .map((w, i, a) => (a.length > 1 ? w.slice(0, i === 0 ? 2 : 1) : w.slice(0, 3))).join("").slice(0, 4).toUpperCase();
const n = (x: number) => String(Math.round(x * 100) / 100);
const pl = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

export function planSummary(p: PlanInput) {
  const planned = p.scenes.filter((s) => s.dayId);
  return {
    days: p.days.length,
    scenes: p.scenes.length,
    planned: planned.length,
    pages: Math.round((p.scenes.reduce((s, x) => s + (x.eighths || 0), 0) / 8) * 10) / 10,
    locations: new Set(p.scenes.map((s) => s.locationId).filter(Boolean)).size || p.locations.length,
  };
}

export function globalProposals(p: PlanInput): GlobalProposal[] {
  const s = planSummary(p);
  const out: GlobalProposal[] = [
    { code: "DIAS_RODAJE", label: "Días de rodaje", value: s.days, hint: pl(s.days, "día en el plan", "días en el plan") },
    { code: "SEMANAS_RODAJE", label: "Semanas de rodaje", value: Math.ceil(s.days / 5), hint: "A 5 jornadas por semana" },
    { code: "SECUENCIAS", label: "Secuencias", value: s.scenes, hint: `${s.planned} ya en el plan` },
    { code: "PAGINAS", label: "Páginas de guion", value: s.pages, hint: "Suma de octavos del desglose" },
    { code: "LOCALIZACIONES", label: "Localizaciones", value: s.locations, hint: "Las que usan las secuencias" },
  ];
  return out.filter((g) => g.value > 0);
}

/** `weeks`: cómo escribir la cantidad del equipo (la fórmula si el Global existe, o el número). */
export function lineGroups(p: PlanInput, weeks: string): LineGroup[] {
  const groups: LineGroup[] = [];
  const rank = (r: string) => CHARACTER_ROLES.indexOf(r as (typeof CHARACTER_ROLES)[number]);

  const cast = [...p.characters].sort((a, b) => rank(a.role) - rank(b.role) || a.order - b.order).map((c) => {
    const scenes = p.scenes.filter((s) => s.characterIds?.includes(c.id));
    const d = daysOf(scenes);
    return {
      key: `cast:${c.id}`, code: codeFrom(c.name), description: c.actor ? `${c.name} (${c.actor})` : c.name,
      units: n(d), unit: "Día", rate: "",
      hint: `${c.role} · ${d ? pl(d, "día", "días") : "sin días en el plan"} · ${pl(scenes.length, "secuencia", "secuencias")}`,
      match: c.name,
    };
  });
  if (cast.length) groups.push({ id: "cast", label: "Reparto", keywords: ["reparto", "protagon", "actor", "interpret", "elenco"], lines: cast });

  const crew = [...p.crew].sort((a, b) => a.department.localeCompare(b.department) || a.order - b.order).map((c) => ({
    key: `crew:${c.id}`, code: codeFrom(c.position || c.name), description: c.position ? `${c.position}${c.name ? ` · ${c.name}` : ""}` : c.name,
    units: weeks, unit: "Semana", rate: "", hint: `${c.department}${c.confirmed ? " · confirmado" : ""}`, match: c.position || c.name,
  }));
  if (crew.length) groups.push({ id: "crew", label: "Equipo", keywords: ["equipo", "técnico", "tecnico", "personal"], lines: crew });

  const locs = p.locations.map((l) => {
    const scenes = p.scenes.filter((s) => s.locationId === l.id);
    const d = daysOf(scenes);
    return { l, scenes, d };
  }).filter((x) => x.scenes.length).map(({ l, scenes, d }) => ({
    key: `loc:${l.id}`, code: codeFrom(l.name), description: l.name, units: n(d || 1), unit: "Día", rate: "",
    hint: `${l.status} · ${d ? pl(d, "día", "días") : "sin días en el plan"} · ${pl(scenes.length, "secuencia", "secuencias")}`, match: l.name,
  }));
  if (locs.length) groups.push({ id: "locations", label: "Localizaciones", keywords: ["localiz", "locacion", "alquiler de loc"], lines: locs });

  for (const cat of ELEMENT_CATEGORIES) {
    const byName = new Map<string, SceneItem[]>();
    p.scenes.forEach((s) => (s.elements?.[cat.key as ElementCategory] || []).forEach((raw) => {
      const name = raw.trim(); if (!name) return;
      const k = name.toLowerCase();
      byName.set(k, [...(byName.get(k) || []), s]);
    }));
    if (!byName.size) continue;
    const lines = Array.from(byName.entries()).map(([k, scenes]) => {
      const name = (scenes[0].elements?.[cat.key as ElementCategory] || []).find((x) => x.trim().toLowerCase() === k)?.trim() || k;
      const d = daysOf(scenes);
      return {
        key: `need:${cat.key}:${k}`, code: codeFrom(name), description: name, units: n(d || 1), unit: d ? "Día" : "Fijo", rate: "",
        hint: `${d ? pl(d, "día", "días") : "sin días en el plan"} · ${pl(scenes.length, "secuencia", "secuencias")}`, match: name,
      };
    });
    const first = cat.label.split(/\s+/)[0].toLowerCase();
    groups.push({ id: `need:${cat.key}`, label: cat.label, keywords: [first, first.slice(0, 6)], lines });
  }
  return groups;
}
