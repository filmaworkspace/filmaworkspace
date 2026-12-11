"use client";

// ─── Guion ───────────────────────────────────────────────────────────────────
// Importar el guion (PDF o Final Draft) y que Slate proponga el desglose llega
// en la siguiente fase. Mientras, las secuencias se crean a mano en Desglose.

import Link from "next/link";
import { useParams } from "next/navigation";
import { FileText } from "lucide-react";
import { EmptyHint, SectionPage } from "@/components/slate/ui";

export default function GuionPage() {
  const { draftId } = useParams<{ draftId: string }>();
  return (
    <SectionPage title="Guion">
      <EmptyHint icon={FileText} title="Importar el guion estará disponible pronto"
        action={<Link href={`/slate/${draftId}/desglose`} className="rounded-lg border border-slate-200 px-3 py-1.5 text-[12px] font-medium text-slate-700 transition-colors hover:bg-slate-50">Ir al desglose</Link>} />
    </SectionPage>
  );
}
