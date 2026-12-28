"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import VerifyDocument from "@/components/verify/VerifyDocument";

function WithQuery() {
  const c = useSearchParams().get("c") || "";
  return <VerifyDocument initialCode={c} />;
}

export default function VerificarPage() {
  return <Suspense fallback={null}><WithQuery /></Suspense>;
}
