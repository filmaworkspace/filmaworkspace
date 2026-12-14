import type { Metadata } from "next";
import SlateLayoutClient from "./SlateLayoutClient";

// Dentro de Slate la pestaña del navegador dice "Filma Slate".
export const metadata: Metadata = {
  title: "Filma Slate",
  appleWebApp: { capable: true, title: "Filma Slate", statusBarStyle: "default" },
};

export default function SlateLayout({ children }: { children: React.ReactNode }) {
  return <SlateLayoutClient>{children}</SlateLayoutClient>;
}
