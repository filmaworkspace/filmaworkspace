"use client";

import { useParams } from "next/navigation";
import VerifyDocument from "@/components/verify/VerifyDocument";

export default function VerificarCodigoPage() {
  const { code } = useParams<{ code: string }>();
  return <VerifyDocument initialCode={decodeURIComponent(code || "")} />;
}
