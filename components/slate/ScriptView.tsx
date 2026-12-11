"use client";

// Guion en formato estándar (Courier, márgenes de guion) con lo que se ha
// marcado en el desglose subrayado en el color de su departamento. Lo usan
// la página de Guion (entero) y la hoja de desglose (una secuencia).

import { Fragment, type ReactNode } from "react";
import { CAST_COLOR, ELEMENT_CATEGORIES, type CharacterItem, type ElementCategory, type SceneItem } from "@/lib/slate/production";
import type { ScriptElement } from "@/lib/slate/script";

export const SCRIPT_FONT = '"Courier Prime", "Courier New", Courier, monospace';

export interface Mark { text: string; color: string; label: string }

/** Marcas de una secuencia: personajes y elementos de su hoja de desglose. */
export function sceneMarks(scene: SceneItem | undefined, characters: CharacterItem[]): Mark[] {
  if (!scene) return [];
  const out: Mark[] = [];
  for (const id of scene.characterIds) {
    const c = characters.find((x) => x.id === id);
    if (c) out.push({ text: c.name, color: CAST_COLOR, label: "Reparto" });
  }
  for (const cat of ELEMENT_CATEGORIES) for (const t of scene.elements?.[cat.key as ElementCategory] || []) out.push({ text: t, color: cat.color, label: cat.label });
  return out;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Resalta en un texto las marcas (palabra completa, sin distinguir mayúsculas) y la búsqueda. */
export function highlight(text: string, marks: Mark[], search = ""): ReactNode {
  const all = [...marks.filter((m) => m.text.trim().length > 1)];
  if (search.trim().length > 1) all.push({ text: search.trim(), color: "#FACC15", label: "Búsqueda" });
  if (!all.length) return text;
  const sorted = [...all].sort((a, b) => b.text.length - a.text.length);
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${sorted.map((m) => esc(m.text)).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  const parts = text.split(re);
  return parts.map((part, i) => {
    if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>;
    const m = sorted.find((x) => x.text.toLowerCase() === part.toLowerCase())!;
    const isSearch = m.label === "Búsqueda";
    return (
      <mark key={i} title={m.label} className="rounded-[2px] px-[1px] text-inherit"
        style={{ background: isSearch ? "#FEF08A" : `${m.color}1F`, boxShadow: isSearch ? undefined : `inset 0 -2px 0 ${m.color}` }}>
        {part}
      </mark>
    );
  });
}

/** Un bloque de elementos del guion (una secuencia o varias), sin el encabezado si `skipHeading`. */
export function ScriptBlock({ elements, marks, search, skipHeading }: { elements: ScriptElement[]; marks: Mark[]; search?: string; skipHeading?: boolean }) {
  return (
    <>
      {elements.map((e, i) => {
        if (e.t === "heading") return skipHeading ? null : <p key={i} className="mt-7 font-bold uppercase first:mt-0">{highlight(e.x, [], search)}</p>;
        if (e.t === "action") return <p key={i} className="mt-3 whitespace-pre-wrap first:mt-0">{highlight(e.x, marks, search)}</p>;
        if (e.t === "character") return <p key={i} className="mt-3 uppercase" style={{ marginLeft: "37%" }}>{highlight(e.x, marks, search)}</p>;
        if (e.t === "parenthetical") return <p key={i} style={{ marginLeft: "29%", maxWidth: "34%" }}>{highlight(e.x, marks, search)}</p>;
        if (e.t === "dialogue") return <p key={i} style={{ marginLeft: "17%", maxWidth: "60%" }}>{highlight(e.x, marks, search)}</p>;
        return <p key={i} className="mt-3 text-right uppercase">{e.x}</p>;
      })}
    </>
  );
}
