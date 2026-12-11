"use client";
import { createContext, useContext } from "react";
import type { BoxPageState } from "./useBoxPage";

export const BoxContext = createContext<BoxPageState | null>(null);

export function useBox(): BoxPageState {
  const v = useContext(BoxContext);
  if (!v) throw new Error("useBox fuera de la página de Cajas");
  return v;
}
