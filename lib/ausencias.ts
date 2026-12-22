// Ausencias y permisos que se pueden marcar desde el fichaje del día.
// Agrupadas para que la persona encuentre la suya en dos toques; los tipos
// muy parecidos (hospitalización, intervención, accidente o enfermedad grave
// de un familiar) van juntos.

export type AusenciaGrupo = "descanso" | "baja" | "familia" | "permisos" | "otros";

export interface AusenciaTipo { id: string; label: string }

export interface Ausencia {
  grupo: AusenciaGrupo;
  tipo: string;
  label: string;
  /** true = solo una parte de la jornada (se fichan las horas trabajadas). */
  parcial: boolean;
}

export const AUSENCIAS: { id: AusenciaGrupo; label: string; hint: string; tipos: AusenciaTipo[] }[] = [
  {
    id: "descanso", label: "Descanso", hint: "Vacaciones, día libre…",
    tipos: [
      { id: "vacaciones", label: "Vacaciones" },
      { id: "dia_libre", label: "Día libre" },
      { id: "compensacion", label: "Compensación de horas" },
      { id: "asuntos_propios", label: "Asuntos propios" },
    ],
  },
  {
    id: "baja", label: "Baja médica", hint: "Enfermedad, accidente",
    tipos: [
      { id: "it_comun", label: "Enfermedad común" },
      { id: "it_accidente", label: "Accidente de trabajo" },
    ],
  },
  {
    id: "familia", label: "Familia", hint: "Hospital, boda, lactancia…",
    tipos: [
      { id: "familiar_grave", label: "Familiar hospitalizado o grave" },
      { id: "defuncion", label: "Fallecimiento de un familiar" },
      { id: "matrimonio", label: "Matrimonio" },
      { id: "lactancia", label: "Lactancia" },
    ],
  },
  {
    id: "permisos", label: "Permisos", hint: "Médico, examen, mudanza…",
    tipos: [
      { id: "medico", label: "Médico" },
      { id: "examen", label: "Examen" },
      { id: "traslado", label: "Mudanza" },
      { id: "deber_publico", label: "Deber público" },
      { id: "recuperable", label: "Permiso recuperable" },
      { id: "otros_justificantes", label: "Otro con justificante" },
    ],
  },
  {
    id: "otros", label: "Otros", hint: "Huelga, fuerza mayor",
    tipos: [
      { id: "huelga", label: "Huelga" },
      { id: "fuerza_mayor", label: "Fuerza mayor" },
    ],
  },
];

export const ausenciaGrupo = (id: string) => AUSENCIAS.find((g) => g.id === id);

/** Texto corto para listados: "Baja médica · Enfermedad común (parte del día)". */
export function ausenciaTexto(a: Ausencia | null | undefined): string {
  if (!a) return "";
  const g = ausenciaGrupo(a.grupo)?.label || "";
  return `${g ? `${g} · ` : ""}${a.label}${a.parcial ? " (parte del día)" : ""}`;
}
