"use client";

// Ficha de alta pública (lo que rellena cada persona del equipo).
// Mismo lenguaje que el formulario de fichajes: tarjeta de móvil, cabecera
// verde, pasos animados y subidas de documentos con vista previa.

import { useEffect, useMemo, useRef, useState } from "react";
import { ref, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import { storage } from "@/lib/firebase";
import {
  CREW_EMPTY, applyProfile, clearProfile, cleanId, formatIban, formatSs, loadProfile, saveProfile,
  validDocId, validEmail, validIban, validPhone, validPostal, validSs,
  type CrewFormResponse, type SavedProfile, type UploadedFile,
} from "@/lib/forms/crewOnboarding";

export interface OnboardingConfig {
  showPhoto: boolean; showLastName2: boolean; showArtisticName: boolean; showDocExpiry: boolean; showBirthPlace: boolean; showNationality: boolean;
  showProvince: boolean; showCountry: boolean; showIrpfRate: boolean; showContractReason: boolean; showBankName: boolean; showAccountHolder: boolean;
  showBankCert: boolean; showCv: boolean; showDriving: boolean; showSexOffences: boolean;
}

export interface OnboardingFormDoc {
  projectName: string;
  createdByName: string;
  coordinatorMessage?: string;
  prefilled: { firstName?: string; lastName1?: string; lastName2?: string; artisticName?: string; email?: string; phone?: string; role?: string; department?: string };
}

type Errors = Partial<Record<keyof CrewFormResponse | "docs", string>>;

const STEPS = ["Tú", "Contacto", "Cobro", "Documentos", "Revisar"] as const;
const STEP_TITLE = ["Quién eres", "Dónde localizarte", "Para tu nómina", "Tus documentos", "Revisa y envía"];
const SS_REGIMES = ["Régimen General", "Régimen Especial de Artistas", "Autónomo (RETA)"];
const LOCKED: (keyof CrewFormResponse)[] = ["firstName", "lastName1", "lastName2", "email"];

interface DocSlot { key: string; label: string; required: boolean }
interface DocGroup { id: string; title: string; hint?: string; slots: DocSlot[]; date?: { key: "docExpiry" | "drivingExpiry" | "sexOffencesIssued"; label: string } }

export default function CrewOnboarding({ formId, formDoc, fc, onSubmit, onDownload }: {
  formId: string;
  formDoc: OnboardingFormDoc;
  fc: OnboardingConfig;
  onSubmit: (data: CrewFormResponse) => Promise<boolean>;
  onDownload: (data: CrewFormResponse) => Promise<void>;
}) {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [d, setD] = useState<CrewFormResponse>(() => ({
    ...CREW_EMPTY,
    firstName: formDoc.prefilled.firstName || "", lastName1: formDoc.prefilled.lastName1 || "",
    lastName2: formDoc.prefilled.lastName2 || "", artisticName: formDoc.prefilled.artisticName || "",
    email: formDoc.prefilled.email || "", phone: formDoc.prefilled.phone || "",
  }));
  const [errors, setErrors] = useState<Errors>({});
  const [saved, setSaved] = useState<SavedProfile | null>(null);
  const [filled, setFilled] = useState<Set<string>>(new Set());
  const [offer, setOffer] = useState<"ask" | "used" | "hidden">("hidden");
  const [remember, setRemember] = useState(false);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [uploading, setUploading] = useState(0);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const p = loadProfile();
    if (p) { setSaved(p); setOffer("ask"); setRemember(true); }
  }, []);

  const groups = useMemo<DocGroup[]>(() => [
    { id: "id", title: d.docType === "passport" ? "Pasaporte" : d.docType === "nie" ? "NIE" : "DNI",
      slots: d.docType === "passport" ? [{ key: "id_front", label: "Página de datos", required: true }] : [{ key: "id_front", label: "Anverso", required: true }, { key: "id_back", label: "Reverso", required: true }],
      date: fc.showDocExpiry ? { key: "docExpiry", label: "Caduca el" } : undefined },
    ...(fc.showDriving ? [{ id: "driving", title: "Carné de conducir", hint: "Si vas a conducir para la producción",
      slots: [{ key: "driving_front", label: "Anverso", required: false }, { key: "driving_back", label: "Reverso", required: false }],
      date: { key: "drivingExpiry" as const, label: "Caduca el" } }] : []),
    ...(fc.showSexOffences ? [{ id: "sex", title: "Certificado de delitos sexuales", hint: "Lo pides gratis en la sede electrónica del Ministerio de Justicia",
      slots: [{ key: "sex_offences", label: "Certificado", required: false }], date: { key: "sexOffencesIssued" as const, label: "Expedido el" } }] : []),
    ...(fc.showBankCert ? [{ id: "bank", title: "Certificado de titularidad bancaria", slots: [{ key: "bank_cert", label: "Certificado", required: false }] }] : []),
    ...(fc.showCv ? [{ id: "cv", title: "Currículum", slots: [{ key: "cv", label: "CV", required: false }] }] : []),
  ], [d.docType, fc]);

  const set = <K extends keyof CrewFormResponse>(k: K, v: CrewFormResponse[K]) => {
    setD((x) => ({ ...x, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
    setFilled((f) => { if (!f.has(k)) return f; const n = new Set(f); n.delete(k); return n; });
  };

  const useSaved = () => {
    if (!saved) return;
    const { data, filled: keys } = applyProfile(d, saved.data, LOCKED);
    setD(data); setFilled(new Set(keys)); setOffer("used");
  };
  const forget = () => { clearProfile(); setSaved(null); setOffer("hidden"); setRemember(false); setFilled(new Set()); };

  // ── Validación por paso ────────────────────────────────────────────────────
  const check = (s: number): Errors => {
    const e: Errors = {};
    const req = (k: keyof CrewFormResponse) => { if (!String(d[k] ?? "").trim()) e[k] = "Falta este dato"; };
    if (s === 0) {
      req("firstName"); req("lastName1"); req("birthDate"); req("docNumber");
      if (d.docNumber && !validDocId(d.docNumber, d.docType)) e.docNumber = d.docType === "passport" ? "Revisa el número" : "La letra no cuadra con el número";
    } else if (s === 1) {
      req("email"); req("phone"); req("address"); req("postalCode"); req("city");
      if (d.email && !validEmail(d.email)) e.email = "Revisa el email";
      if (d.phone && !validPhone(d.phone)) e.phone = "Revisa el teléfono";
      if (d.postalCode && !validPostal(d.postalCode, d.country)) e.postalCode = "Código postal no válido";
    } else if (s === 2) {
      req("ssNumber"); req("iban");
      if (d.ssNumber && !validSs(d.ssNumber)) e.ssNumber = "Revisa el número: no cuadran los dígitos de control";
      if (d.iban && !validIban(d.iban)) e.iban = "Este IBAN no es válido";
    } else if (s === 3) {
      const missing = groups.flatMap((g) => g.slots).filter((x) => x.required && !d.docs[x.key]);
      if (missing.length) e.docs = "Sube los documentos marcados como obligatorios";
      if (uploading) e.docs = "Espera a que terminen las subidas";
    } else if (s === 4) {
      if (!d.privacyAccepted) e.privacyAccepted = "Necesitamos tu conformidad para enviar la ficha";
    }
    return e;
  };

  const go = (to: number) => {
    if (to > step) {
      for (let s = step; s < to; s++) {
        const e = check(s);
        if (Object.keys(e).length) { setErrors(e); if (s !== step) { setDir(1); setStep(s); } return; }
      }
    }
    setErrors({}); setDir(to > step ? 1 : -1); setStep(to);
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const send = async () => {
    for (let s = 0; s <= 4; s++) {
      const e = check(s);
      if (Object.keys(e).length) { setErrors(e); setDir(s < step ? -1 : 1); setStep(s); return; }
    }
    setSending(true);
    const ok = await onSubmit(d);
    setSending(false);
    if (!ok) { setErrors({ privacyAccepted: "No se ha podido enviar. Revisa la conexión y vuelve a intentarlo." }); return; }
    if (remember) saveProfile(d); else if (saved) clearProfile();
    setDone(true);
  };

  const pct = ((step + (done ? 1 : 0)) / STEPS.length) * 100;
  const name = d.firstName || formDoc.prefilled.firstName || "";

  return (
    <div className="min-h-[100dvh] bg-[#E9EBF0] sm:py-8">
      <style>{CSS}</style>
      <div ref={top} className="ob relative mx-auto min-h-[100dvh] max-w-[480px] overflow-hidden bg-[#F4F5F8] sm:min-h-0 sm:rounded-[32px] sm:shadow-[0_30px_80px_-30px_rgba(15,23,42,.35)]">
        <header className="relative overflow-hidden bg-[linear-gradient(150deg,#4E7E0F,#6BA319_65%,#86B83A)] px-6 pb-5 pt-9 text-white">
          <div className="ob-glow" />
          <p className="relative text-[12px] font-medium uppercase tracking-[.08em] text-white/70">Ficha de alta · {formDoc.projectName}</p>
          <h1 className="relative mt-1 text-[26px] font-bold leading-tight">Hola{name ? `, ${name}` : ""}</h1>
          {(formDoc.prefilled.role || formDoc.prefilled.department) && (
            <p className="relative mt-0.5 text-[14px] text-white/85">{[formDoc.prefilled.role, formDoc.prefilled.department].filter(Boolean).join(" · ")}</p>
          )}
          <div className="relative mt-5 flex gap-1.5">
            {STEPS.map((s, i) => (
              <button key={s} type="button" onClick={() => !done && i < step && go(i)} disabled={done || i >= step}
                className="group flex-1 text-left disabled:cursor-default">
                <span className="block h-1 overflow-hidden rounded-full bg-white/25">
                  <span className="block h-full rounded-full bg-white transition-[width] duration-500 ease-out" style={{ width: i < step || done ? "100%" : i === step ? "45%" : "0%" }} />
                </span>
                <span className={`mt-1.5 block text-[11px] font-medium transition-colors ${i === step && !done ? "text-white" : "text-white/60 group-enabled:hover:text-white"}`}>{s}</span>
              </button>
            ))}
          </div>
          <span className="sr-only" aria-live="polite">Paso {step + 1} de {STEPS.length}: {STEP_TITLE[step]} · {Math.round(pct)} %</span>
        </header>

        {done ? (
          <Done name={name} project={formDoc.projectName} by={formDoc.createdByName} remembered={remember} onForget={forget} onDownload={() => onDownload(d)} />
        ) : (
          <main className="px-4 pb-6 pt-4">
            {step === 0 && formDoc.coordinatorMessage && (
              <p className="ob-in mb-3 rounded-[14px] bg-white px-4 py-3 text-[13.5px] leading-relaxed text-slate-600">
                <span className="block text-[11px] font-semibold uppercase tracking-[.06em] text-slate-400">{formDoc.createdByName || "Producción"}</span>
                {formDoc.coordinatorMessage}
              </p>
            )}
            {step === 0 && offer === "ask" && saved && (
              <section className="ob-in mb-3 overflow-hidden rounded-[18px] bg-[#0B0F1A] p-4 text-white">
                <p className="text-[15px] font-semibold">Ya has rellenado una ficha antes</p>
                <p className="mt-1 text-[13px] leading-relaxed text-white/70">
                  Tienes tus datos guardados en este dispositivo desde el {new Date(saved.savedAt).toLocaleDateString("es-ES", { day: "numeric", month: "long" })}. Puedo rellenar la ficha con ellos y solo tendrás que revisar.
                </p>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={useSaved} className="h-10 flex-1 rounded-[12px] bg-[#6BA319] text-[14px] font-semibold transition-transform active:scale-[.97]">Rellenar con mis datos</button>
                  <button type="button" onClick={() => setOffer("hidden")} className="h-10 rounded-[12px] bg-white/10 px-4 text-[14px] font-medium transition-transform active:scale-[.97]">Ahora no</button>
                </div>
                <button type="button" onClick={forget} className="mt-2.5 text-[12px] text-white/50 underline-offset-2 hover:text-white hover:underline">Borrar mis datos de este dispositivo</button>
              </section>
            )}
            {offer === "used" && step < 4 && (
              <p className="ob-in mb-3 flex items-center gap-2 rounded-[14px] bg-[#EEF5E3] px-4 py-2.5 text-[13px] text-[#3F6A0B]">
                <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-[#6BA319]" /> Rellenado con tus datos guardados. Revisa que siga todo igual.
              </p>
            )}

            <div key={step} className={dir > 0 ? "ob-next" : "ob-prev"}>
              <h2 className="mb-3 px-1 text-[20px] font-bold text-[#0B0F1A]">{STEP_TITLE[step]}</h2>

              {step === 0 && (
                <Card>
                  {fc.showPhoto && <PhotoPicker formId={formId} url={d.photoUrl} onChange={(u) => set("photoUrl", u)} onBusy={(b) => setUploading((n) => n + (b ? 1 : -1))} />}
                  <Grid>
                    <F label="Nombre" k="firstName" d={d} set={set} errors={errors} filled={filled} locked={!!formDoc.prefilled.firstName} autoComplete="given-name" />
                    <F label="Primer apellido" k="lastName1" d={d} set={set} errors={errors} filled={filled} locked={!!formDoc.prefilled.lastName1} autoComplete="family-name" half={fc.showLastName2} />
                    {fc.showLastName2 && <F label="Segundo apellido" k="lastName2" d={d} set={set} errors={errors} filled={filled} optional half />}
                    {fc.showArtisticName && <F label="Nombre en créditos" k="artisticName" d={d} set={set} errors={errors} filled={filled} optional placeholder="Como quieres aparecer" />}
                  </Grid>
                  <Divider />
                  <Seg value={d.docType} onChange={(v) => set("docType", v)} options={[["dni", "DNI"], ["nie", "NIE"], ["passport", "Pasaporte"]]} />
                  <Grid>
                    <F label={d.docType === "passport" ? "Nº de pasaporte" : `Nº de ${d.docType.toUpperCase()}`} k="docNumber" d={d} set={set} errors={errors} filled={filled}
                      placeholder={d.docType === "nie" ? "X1234567L" : d.docType === "dni" ? "12345678Z" : ""} mono upper
                      valid={validDocId(d.docNumber, d.docType)} onBlurFormat={cleanId} />
                    <F label="Fecha de nacimiento" k="birthDate" d={d} set={set} errors={errors} filled={filled} type="date" autoComplete="bday" />
                    {fc.showNationality && <F label="Nacionalidad" k="nationality" d={d} set={set} errors={errors} filled={filled} optional half={fc.showBirthPlace} />}
                    {fc.showBirthPlace && <F label="Lugar de nacimiento" k="birthPlace" d={d} set={set} errors={errors} filled={filled} optional half={fc.showNationality} />}
                  </Grid>
                </Card>
              )}

              {step === 1 && (
                <Card>
                  <Grid>
                    <F label="Email" k="email" d={d} set={set} errors={errors} filled={filled} type="email" locked={!!formDoc.prefilled.email} autoComplete="email" valid={validEmail(d.email)} />
                    <F label="Teléfono" k="phone" d={d} set={set} errors={errors} filled={filled} type="tel" autoComplete="tel" valid={validPhone(d.phone)} placeholder="600 000 000" />
                    <F label="Dirección" k="address" d={d} set={set} errors={errors} filled={filled} autoComplete="street-address" placeholder="Calle, número, piso" />
                    <F label="Código postal" k="postalCode" d={d} set={set} errors={errors} filled={filled} autoComplete="postal-code" inputMode="numeric" half valid={validPostal(d.postalCode, d.country)} />
                    <F label="Ciudad" k="city" d={d} set={set} errors={errors} filled={filled} autoComplete="address-level2" half />
                    {fc.showProvince && <F label="Provincia" k="province" d={d} set={set} errors={errors} filled={filled} optional half={fc.showCountry} />}
                    {fc.showCountry && <F label="País" k="country" d={d} set={set} errors={errors} filled={filled} optional half={fc.showProvince} autoComplete="country-name" />}
                  </Grid>
                </Card>
              )}

              {step === 2 && (
                <>
                  <Card>
                    <Grid>
                      <F label="Nº de la Seguridad Social" k="ssNumber" d={d} set={set} errors={errors} filled={filled} inputMode="numeric" mono
                        placeholder="28/12345678/40" valid={validSs(d.ssNumber)} onBlurFormat={formatSs} />
                    </Grid>
                    <p className="mb-1.5 mt-3 px-0.5 text-[12px] font-medium text-slate-500">Régimen</p>
                    <div className="flex flex-wrap gap-1.5">
                      {SS_REGIMES.map((r) => (
                        <Chip key={r} on={d.ssRegime === r} onClick={() => set("ssRegime", d.ssRegime === r ? "" : r)}>{r}</Chip>
                      ))}
                    </div>
                    {(fc.showIrpfRate || fc.showContractReason) && (
                      <Grid className="mt-3">
                        {fc.showIrpfRate && <F label="% de IRPF" k="irpfRate" d={d} set={set} errors={errors} filled={filled} optional inputMode="decimal" placeholder="15" half={fc.showContractReason} />}
                        {fc.showContractReason && <F label="Causa del contrato" k="contractReason" d={d} set={set} errors={errors} filled={filled} optional half={fc.showIrpfRate} />}
                      </Grid>
                    )}
                  </Card>
                  <Card className="mt-3">
                    <IbanField value={d.iban} error={errors.iban} filled={filled.has("iban")} onChange={(v) => set("iban", v)} />
                    {(fc.showBankName || fc.showAccountHolder) && (
                      <Grid className="mt-3">
                        {fc.showBankName && <F label="Banco" k="bankName" d={d} set={set} errors={errors} filled={filled} optional half={fc.showAccountHolder} />}
                        {fc.showAccountHolder && <F label="Titular" k="accountHolder" d={d} set={set} errors={errors} filled={filled} optional half={fc.showBankName} placeholder="Si no eres tú" />}
                      </Grid>
                    )}
                  </Card>
                </>
              )}

              {step === 3 && (
                <div className="space-y-3">
                  {groups.map((g) => (
                    <Card key={g.id}>
                      <div className="mb-3 flex items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[15px] font-semibold text-[#0B0F1A]">{g.title}</p>
                          {g.hint && <p className="text-[12px] leading-snug text-slate-500">{g.hint}</p>}
                        </div>
                        <span className={`flex-shrink-0 text-[12px] font-medium ${g.slots.every((x) => d.docs[x.key]) ? "text-[#4E7E0F]" : g.slots.some((x) => x.required) ? "text-[#C2561A]" : "text-slate-400"}`}>
                          {g.slots.every((x) => d.docs[x.key]) ? "Listo" : g.slots.some((x) => x.required) ? "Obligatorio" : "Opcional"}
                        </span>
                      </div>
                      <div className={`grid gap-2.5 ${g.slots.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
                        {g.slots.map((x) => (
                          <DocDrop key={x.key} formId={formId} slot={x} file={d.docs[x.key]} wide={g.slots.length === 1}
                            onBusy={(b) => setUploading((n) => n + (b ? 1 : -1))}
                            onChange={(f) => { setD((p) => { const docs = { ...p.docs }; if (f) docs[x.key] = f; else delete docs[x.key]; return { ...p, docs }; }); setErrors((e) => ({ ...e, docs: undefined })); setFilled((s) => { const n = new Set(s); n.delete("docs"); return n; }); }} />
                        ))}
                      </div>
                      {g.date && (
                        <label className="mt-3 flex items-center justify-between gap-3 rounded-[12px] bg-[#F4F5F8] px-3.5 py-2">
                          <span className="text-[13px] text-slate-600">{g.date.label}</span>
                          <input type="date" value={d[g.date.key]} onChange={(e) => set(g.date!.key, e.target.value)}
                            className="ob-date ob-date-right min-w-0 max-w-[60%] bg-transparent text-right text-[14px] font-medium tabular-nums text-[#0B0F1A] outline-none" />
                        </label>
                      )}
                    </Card>
                  ))}
                  {errors.docs && <ErrorLine>{errors.docs}</ErrorLine>}
                </div>
              )}

              {step === 4 && (
                <div className="space-y-3">
                  <Review title="Tú" onEdit={() => go(0)} rows={[
                    ["Nombre", [d.firstName, d.lastName1, d.lastName2].filter(Boolean).join(" ")],
                    d.artisticName ? ["En créditos", d.artisticName] : null,
                    [d.docType === "passport" ? "Pasaporte" : d.docType.toUpperCase(), cleanId(d.docNumber)],
                    ["Nacimiento", fmtDate(d.birthDate)],
                  ]} />
                  <Review title="Contacto" onEdit={() => go(1)} rows={[
                    ["Email", d.email], ["Teléfono", d.phone],
                    ["Dirección", [d.address, [d.postalCode, d.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")],
                  ]} />
                  <Review title="Cobro" onEdit={() => go(2)} rows={[
                    ["Seguridad Social", formatSs(d.ssNumber)],
                    ["IBAN", maskIban(d.iban)],
                    d.ssRegime ? ["Régimen", d.ssRegime] : null,
                  ]} />
                  <Review title="Documentos" onEdit={() => go(3)} rows={groups.map((g) => [g.title, g.slots.every((x) => d.docs[x.key]) ? "Subido" : g.slots.some((x) => d.docs[x.key]) ? "A medias" : "Sin subir"])} />

                  <button type="button" onClick={() => setRemember(!remember)} aria-pressed={remember}
                    className={`ob-in flex w-full items-start gap-3 rounded-[18px] border-2 p-4 text-left transition-colors ${remember ? "border-[#6BA319] bg-[#F6FAEE]" : "border-transparent bg-white"}`}>
                    <span className={`relative mt-0.5 h-[26px] w-[44px] flex-shrink-0 rounded-full transition-colors ${remember ? "bg-[#6BA319]" : "bg-slate-200"}`}>
                      <span className={`absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-[left] duration-200 ${remember ? "left-[21px]" : "left-[3px]"}`} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[15px] font-semibold text-[#0B0F1A]">Recordar mis datos para la próxima ficha</span>
                      <span className="mt-0.5 block text-[12.5px] leading-relaxed text-slate-500">
                        Cuando otra producción te envíe una ficha de Filma, se rellenará sola con tus datos y documentos. Se guarda solo en este dispositivo y puedes borrarlo cuando quieras.
                      </span>
                    </span>
                  </button>

                  <button type="button" onClick={() => set("privacyAccepted", !d.privacyAccepted)}
                    className={`flex w-full items-start gap-3 rounded-[14px] bg-white px-4 py-3 text-left ${errors.privacyAccepted ? "ring-2 ring-rose-300" : ""}`}>
                    <span className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-[6px] border-2 transition-colors ${d.privacyAccepted ? "border-[#0B0F1A] bg-[#0B0F1A] text-white" : "border-slate-300"}`}>{d.privacyAccepted && <Tick />}</span>
                    <span className="text-[13px] leading-relaxed text-slate-600">Confirmo que los datos son correctos y acepto que {formDoc.projectName || "la producción"} los trate para gestionar mi alta, según el RGPD.</span>
                  </button>
                  {errors.privacyAccepted && <ErrorLine>{errors.privacyAccepted}</ErrorLine>}
                </div>
              )}
            </div>

            {Object.keys(errors).some((k) => k !== "docs" && k !== "privacyAccepted" && errors[k as keyof Errors]) && (
              <ErrorLine className="mt-3">Revisa los datos marcados</ErrorLine>
            )}

            <div className="sticky bottom-0 -mx-4 mt-4 flex gap-2 bg-gradient-to-t from-[#F4F5F8] from-70% to-transparent px-4 pb-4 pt-6">
              {step > 0 && (
                <button type="button" onClick={() => go(step - 1)} className="h-[54px] rounded-[14px] bg-white px-5 text-[15px] font-semibold text-slate-700 transition-transform active:scale-[.97]">Atrás</button>
              )}
              {step < 4 ? (
                <button type="button" onClick={() => go(step + 1)} disabled={step === 3 && uploading > 0}
                  className="flex h-[54px] flex-1 items-center justify-center gap-2 rounded-[14px] bg-[#0B0F1A] text-[15px] font-semibold text-white transition-[transform,opacity] active:scale-[.97] disabled:opacity-50">
                  {step === 3 && uploading > 0 ? <><Spin /> Subiendo…</> : "Continuar"}
                </button>
              ) : (
                <button type="button" onClick={() => void send()} disabled={sending}
                  className="flex h-[54px] flex-1 items-center justify-center gap-2 rounded-[14px] bg-[#6BA319] text-[15px] font-semibold text-white transition-[transform,opacity] active:scale-[.97] disabled:opacity-60">
                  {sending ? <Spin /> : "Enviar mi ficha"}
                </button>
              )}
            </div>
            <p className="text-center text-[11px] text-slate-400">Conexión segura · Solo {formDoc.projectName || "la producción"} verá tus datos</p>
          </main>
        )}
      </div>
    </div>
  );
}

// ─── Piezas ──────────────────────────────────────────────────────────────────

const fmtDate = (iso: string) => (iso ? new Date(iso + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" }) : "");
const maskIban = (v: string) => { const s = formatIban(v); return s.length > 9 ? `${s.slice(0, 4)} •••• •••• ${s.slice(-4)}` : s; };

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`ob-in rounded-[18px] bg-white p-4 ${className}`}>{children}</section>;
}
function Grid({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-2.5 gap-y-3 ${className}`}>{children}</div>;
}
function Divider() { return <div className="my-4 h-px bg-slate-100" />; }
function Tick() { return <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden><path d="M2.5 6.2 5 8.6l4.5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
function Spin() { return <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />; }
function ErrorLine({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <p role="alert" className={`ob-shake rounded-[14px] bg-rose-50 px-4 py-2.5 text-[13px] text-rose-700 ${className}`}>{children}</p>;
}
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className={`h-9 rounded-[11px] border-2 px-3 text-[13px] font-medium transition-all active:scale-95 ${on ? "border-[#6BA319] bg-[#F6FAEE] text-[#3F6A0B]" : "border-transparent bg-[#F1F3F6] text-slate-600"}`}>{children}</button>
  );
}
function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="mb-3 grid gap-1 rounded-[12px] bg-[#F1F3F6] p-1" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map(([v, l]) => (
        <button key={v} type="button" onClick={() => onChange(v)}
          className={`h-9 rounded-[9px] text-[13px] font-semibold transition-all ${value === v ? "bg-white text-[#0B0F1A] shadow-sm" : "text-slate-500"}`}>{l}</button>
      ))}
    </div>
  );
}

function F({ label, k, d, set, errors, filled, half, optional, locked, type = "text", placeholder, autoComplete, inputMode, valid, mono, upper, onBlurFormat }: {
  label: string; k: keyof CrewFormResponse; d: CrewFormResponse; set: <K extends keyof CrewFormResponse>(k: K, v: CrewFormResponse[K]) => void;
  errors: Errors; filled: Set<string>; half?: boolean; optional?: boolean; locked?: boolean; type?: string; placeholder?: string;
  autoComplete?: string; inputMode?: "numeric" | "decimal" | "tel" | "email" | "text"; valid?: boolean; mono?: boolean; upper?: boolean; onBlurFormat?: (v: string) => string;
}) {
  const v = String(d[k] ?? "");
  const err = errors[k];
  const ok = !!v && valid === true && !err;
  const id = `f-${k}`;
  return (
    <div className={`min-w-0 ${half ? "col-span-1" : "col-span-2"}`}>
      <label htmlFor={id} className="mb-1 flex items-center gap-1.5 whitespace-nowrap px-0.5 text-[12px] font-medium text-slate-500">
        <span className="truncate">{label}</span>
        {filled.has(k) && <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-[#6BA319]" title="De tus datos guardados" />}
      </label>
      <div className="relative">
        <input id={id} type={type} value={v} readOnly={locked} placeholder={placeholder ?? (optional ? "Opcional" : undefined)} autoComplete={autoComplete} inputMode={inputMode}
          aria-invalid={!!err} aria-describedby={err ? `${id}-e` : undefined}
          onChange={(e) => set(k, (upper ? e.target.value.toUpperCase() : e.target.value) as never)}
          onBlur={(e) => { if (onBlurFormat && e.target.value) set(k, onBlurFormat(e.target.value) as never); }}
          className={`${type === "date" ? "ob-date " : ""}h-12 w-full min-w-0 rounded-[13px] border-2 px-3.5 text-[15px] outline-none transition-colors placeholder:text-slate-300 ${mono ? "tabular-nums tracking-wide" : ""} ${ok ? "pr-9" : ""}
            ${locked ? "border-transparent bg-[#F1F3F6] text-slate-500" : err ? "border-rose-300 bg-rose-50/50 text-[#0B0F1A]" : "border-[#EEF0F3] bg-[#F8F9FB] text-[#0B0F1A] focus:border-[#6BA319] focus:bg-white"}`} />
        {ok && <span className="ob-pop absolute right-3 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-[#6BA319] text-white"><Tick /></span>}
      </div>
      {err && <p id={`${id}-e`} className="mt-1 px-0.5 text-[12px] text-rose-600">{err}</p>}
    </div>
  );
}

function IbanField({ value, error, filled, onChange }: { value: string; error?: string; filled: boolean; onChange: (v: string) => void }) {
  const ok = validIban(value);
  return (
    <div>
      <label htmlFor="f-iban" className="mb-1 flex items-center px-0.5 text-[12px] font-medium text-slate-500">
        IBAN para tu nómina
        {filled && <span className="ml-1.5 h-1.5 w-1.5 rounded-full bg-[#6BA319]" title="De tus datos guardados" />}
      </label>
      <div className={`rounded-[14px] border-2 p-3.5 transition-colors ${error ? "border-rose-300 bg-rose-50/50" : ok ? "border-[#6BA319] bg-[#F6FAEE]" : "border-[#EEF0F3] bg-[#F8F9FB] focus-within:border-[#6BA319] focus-within:bg-white"}`}>
        <input id="f-iban" value={formatIban(value)} onChange={(e) => onChange(e.target.value.toUpperCase().replace(/[^A-Z0-9 ]/g, ""))}
          placeholder="ES00 0000 0000 0000 0000 0000" autoComplete="off" spellCheck={false} inputMode="text"
          className="w-full bg-transparent text-[17px] font-semibold tabular-nums tracking-[.04em] text-[#0B0F1A] outline-none placeholder:font-normal placeholder:text-slate-300" />
        <p className={`mt-1 text-[12px] ${ok ? "text-[#4E7E0F]" : error ? "text-rose-600" : "text-slate-400"}`}>
          {ok ? "IBAN correcto" : error || `${Math.min(24, value.replace(/\s/g, "").length)} de 24 caracteres`}
        </p>
      </div>
    </div>
  );
}

function useUpload(formId: string, folder: string, onBusy: (b: boolean) => void) {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const upload = (file: File, done: (f: UploadedFile) => void) => {
    const okType = /^image\//.test(file.type) || file.type === "application/pdf";
    if (!okType) { setError("Solo PDF o imagen"); return; }
    if (file.size > 10 * 1024 * 1024) { setError("Máximo 10 MB"); return; }
    setError(""); setProgress(0); onBusy(true);
    const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-60);
    const task = uploadBytesResumable(ref(storage, `forms/${formId}/${folder}_${Date.now()}_${safe}`), file, { contentType: file.type });
    task.on("state_changed",
      (s) => setProgress(Math.round((s.bytesTransferred / s.totalBytes) * 100)),
      () => { setError("No se ha podido subir. Inténtalo otra vez."); setProgress(null); onBusy(false); },
      async () => {
        const url = await getDownloadURL(task.snapshot.ref);
        done({ name: file.name, url, size: file.size, type: file.type });
        setProgress(null); onBusy(false);
      });
  };
  return { progress, error, upload };
}

function DocDrop({ formId, slot, file, wide, onChange, onBusy }: {
  formId: string; slot: DocSlot; file?: UploadedFile; wide: boolean; onChange: (f: UploadedFile | null) => void; onBusy: (b: boolean) => void;
}) {
  const { progress, error, upload } = useUpload(formId, `docs/${slot.key}`, onBusy);
  const [over, setOver] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const cam = useRef<HTMLInputElement>(null);
  const take = (f?: File | null) => { if (f) upload(f, onChange); };
  const isImg = file && (file.type ? file.type.startsWith("image/") : /\.(jpe?g|png|webp|heic)$/i.test(file.name));
  const R = 18, C = 2 * Math.PI * R;

  return (
    <div className="min-w-0">
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}
        className={`relative overflow-hidden rounded-[14px] border-2 transition-all duration-200 ${wide ? "aspect-[2.2/1]" : "aspect-[1.45/1]"}
          ${file ? "border-transparent bg-[#0B0F1A]" : over ? "scale-[1.02] border-[#6BA319] bg-[#F6FAEE]" : error ? "border-dashed border-rose-300 bg-rose-50/40" : "border-dashed border-slate-200 bg-[#F8F9FB]"}`}>
        {progress !== null ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5">
            <svg width="48" height="48" viewBox="0 0 48 48" className="-rotate-90">
              <circle cx="24" cy="24" r={R} fill="none" stroke="#E5E7EB" strokeWidth="4" />
              <circle cx="24" cy="24" r={R} fill="none" stroke="#6BA319" strokeWidth="4" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - progress / 100)} className="transition-[stroke-dashoffset] duration-200" />
            </svg>
            <span className="text-[12px] font-semibold tabular-nums text-slate-600">{progress} %</span>
          </div>
        ) : file ? (
          <>
            {isImg
              ? <img src={file.url} alt={slot.label} className="ob-fade absolute inset-0 h-full w-full object-cover opacity-90" />
              : <div className="ob-fade absolute inset-0 flex flex-col items-center justify-center gap-1 text-white">
                  <span className="rounded-[6px] bg-white/15 px-2 py-0.5 text-[11px] font-bold tracking-wider">PDF</span>
                  <span className="max-w-[90%] truncate text-[12px] text-white/70">{file.name}</span>
                </div>}
            <span className="ob-pop absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#6BA319] text-white shadow"><Tick /></span>
            <div className="absolute inset-x-0 bottom-0 flex gap-1 bg-gradient-to-t from-black/70 to-transparent p-2 pt-6">
              <a href={file.url} target="_blank" rel="noopener noreferrer" className="rounded-[8px] bg-white/15 px-2 py-1 text-[11px] font-medium text-white backdrop-blur hover:bg-white/25">Ver</a>
              <button type="button" onClick={() => pick.current?.click()} className="rounded-[8px] bg-white/15 px-2 py-1 text-[11px] font-medium text-white backdrop-blur hover:bg-white/25">Cambiar</button>
              <button type="button" onClick={() => onChange(null)} className="ml-auto rounded-[8px] bg-white/15 px-2 py-1 text-[11px] font-medium text-white backdrop-blur hover:bg-white/25">Quitar</button>
            </div>
          </>
        ) : (
          <button type="button" onClick={() => pick.current?.click()} className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-2 text-center">
            <span className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${over ? "bg-[#6BA319] text-white" : "bg-white text-slate-400 shadow-sm"}`}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden><path d="M8 11V3m0 0L5 6m3-3 3 3M3 13h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </span>
            <span className="text-[13px] font-semibold text-[#0B0F1A]">{slot.label}{slot.required && <span className="text-[#C2561A]"> *</span>}</span>
            <span className="text-[11px] text-slate-400">{over ? "Suelta aquí" : "Arrastra o pulsa"}</span>
          </button>
        )}
      </div>
      {!file && progress === null && (
        <button type="button" onClick={() => cam.current?.click()} className="mt-1.5 w-full rounded-[10px] py-1 text-[12px] font-medium text-slate-500 hover:text-[#0B0F1A] sm:hidden">
          Hacer foto
        </button>
      )}
      {error && <p className="mt-1 text-[11.5px] text-rose-600">{error}</p>}
      <input ref={pick} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
    </div>
  );
}

function PhotoPicker({ formId, url, onChange, onBusy }: { formId: string; url?: string; onChange: (u: string) => void; onBusy: (b: boolean) => void }) {
  const { progress, error, upload } = useUpload(formId, "photo/photo", onBusy);
  const pick = useRef<HTMLInputElement>(null);
  return (
    <div className="mb-4 flex items-center gap-4">
      <button type="button" onClick={() => pick.current?.click()} aria-label={url ? "Cambiar foto" : "Subir foto"}
        className="group relative h-[76px] w-[76px] flex-shrink-0 overflow-hidden rounded-[22px] bg-[#F1F3F6] transition-transform active:scale-95">
        {url ? <img src={url} alt="" className="ob-fade h-full w-full object-cover" />
          : <svg className="absolute inset-0 m-auto text-slate-300" width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="12" cy="9" r="4" stroke="currentColor" strokeWidth="1.6" /><path d="M4.5 20c1.3-3.6 4.2-5.5 7.5-5.5s6.2 1.9 7.5 5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>}
        {progress !== null && <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-[13px] font-semibold tabular-nums text-white">{progress} %</span>}
      </button>
      <div className="min-w-0">
        <p className="text-[15px] font-semibold text-[#0B0F1A]">Tu foto</p>
        <p className="text-[12.5px] leading-snug text-slate-500">Para tu acreditación. De frente y con fondo liso.</p>
        <button type="button" onClick={() => pick.current?.click()} className="mt-1 text-[13px] font-semibold text-[#4E7E0F]">{url ? "Cambiar foto" : "Subir foto"}</button>
        {error && <p className="text-[11.5px] text-rose-600">{error}</p>}
      </div>
      <input ref={pick} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f, (x) => onChange(x.url)); e.target.value = ""; }} />
    </div>
  );
}

function Review({ title, rows, onEdit }: { title: string; rows: ([string, string] | null)[]; onEdit: () => void }) {
  return (
    <section className="ob-in rounded-[18px] bg-white p-4">
      <div className="mb-1.5 flex items-center justify-between">
        <p className="text-[12px] font-semibold uppercase tracking-[.06em] text-slate-400">{title}</p>
        <button type="button" onClick={onEdit} className="text-[13px] font-semibold text-[#4E7E0F]">Editar</button>
      </div>
      {(rows.filter(Boolean) as [string, string][]).map(([l, v]) => (
        <div key={l} className="flex items-baseline justify-between gap-3 py-1">
          <span className="text-[13px] text-slate-500">{l}</span>
          <span className={`min-w-0 truncate text-right text-[14px] font-medium ${v === "Sin subir" ? "text-slate-300" : v === "A medias" ? "text-[#C2561A]" : "text-[#0B0F1A]"}`}>{v || "—"}</span>
        </div>
      ))}
    </section>
  );
}

function Done({ name, project, by, remembered, onForget, onDownload }: {
  name: string; project: string; by: string; remembered: boolean; onForget: () => void; onDownload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [forgotten, setForgotten] = useState(false);
  return (
    <div className="ob-done flex min-h-[70dvh] flex-col items-center justify-center gap-4 px-8 py-12 text-center sm:min-h-[560px]">
      <svg width="88" height="88" viewBox="0 0 88 88" fill="none" aria-hidden>
        <circle cx="44" cy="44" r="38" stroke="#6BA319" strokeWidth="5" />
        <path d="M28 45.5 39.5 57 61 33" stroke="#6BA319" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="ob-rise">
        <h2 className="text-[26px] font-bold text-[#0B0F1A]">¡Listo{name ? `, ${name}` : ""}!</h2>
        <p className="mt-1.5 text-[14.5px] leading-relaxed text-slate-600">
          Tu ficha ha llegado a {project || "la producción"}.{by ? ` ${by} la revisará y te avisará si falta algo.` : ""}
        </p>
      </div>
      <button type="button" disabled={busy} onClick={async () => { setBusy(true); try { await onDownload(); } finally { setBusy(false); } }}
        className="ob-rise mt-2 flex h-12 w-full max-w-[300px] items-center justify-center rounded-[14px] bg-[#0B0F1A] text-[15px] font-semibold text-white transition-transform active:scale-[.97] disabled:opacity-60">
        {busy ? <Spin /> : "Descargar resguardo"}
      </button>
      {remembered && !forgotten && (
        <p className="ob-rise max-w-[320px] text-[12.5px] leading-relaxed text-slate-500">
          Tus datos quedan guardados en este dispositivo para la próxima ficha.{" "}
          <button type="button" onClick={() => { onForget(); setForgotten(true); }} className="font-semibold text-slate-700 underline-offset-2 hover:underline">Borrarlos</button>
        </p>
      )}
      {forgotten && <p className="text-[12.5px] text-slate-500">Datos borrados de este dispositivo.</p>}
      <p className="ob-rise text-[12px] text-slate-400">Ya puedes cerrar esta ventana.</p>
    </div>
  );
}

const CSS = `
.ob .ob-glow{position:absolute;inset:-40% -20% auto auto;width:320px;height:320px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.28),transparent 65%);animation:ob-drift 12s ease-in-out infinite alternate;pointer-events:none}
@keyframes ob-drift{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(-40px,30px,0) scale(1.15)}}
.ob .ob-in{animation:ob-in .35s cubic-bezier(.2,.8,.2,1) both}
@keyframes ob-in{from{opacity:0;transform:translateY(8px) scale(.98)}}
.ob .ob-next{animation:ob-next .38s cubic-bezier(.2,.8,.2,1) both}
@keyframes ob-next{from{opacity:0;transform:translateX(28px)}}
.ob .ob-prev{animation:ob-prev .38s cubic-bezier(.2,.8,.2,1) both}
@keyframes ob-prev{from{opacity:0;transform:translateX(-28px)}}
.ob .ob-pop{animation:ob-pop .35s cubic-bezier(.3,1.6,.5,1) both}
@keyframes ob-pop{from{transform:translateY(-50%) scale(0)}}
.ob .ob-pop.absolute.left-2{animation-name:ob-pop2}
@keyframes ob-pop2{from{transform:scale(0)}}
.ob .ob-fade{animation:ob-fade .4s both}
@keyframes ob-fade{from{opacity:0}}
.ob .ob-shake{animation:ob-shake .4s}
@keyframes ob-shake{20%,60%{transform:translateX(-4px)}40%,80%{transform:translateX(4px)}}
.ob .ob-done circle{stroke-dasharray:240;stroke-dashoffset:240;animation:ob-dr .6s .1s forwards}
.ob .ob-done path{stroke-dasharray:60;stroke-dashoffset:60;animation:ob-dr .4s .6s forwards}
@keyframes ob-dr{to{stroke-dashoffset:0}}
.ob .ob-done .ob-rise{animation:ob-rise .5s .75s both}
@keyframes ob-rise{from{opacity:0;transform:translateY(10px)}}
.ob .ob-date{-webkit-appearance:none;appearance:none;display:block;min-width:0;max-width:100%;line-height:normal}
.ob .ob-date::-webkit-date-and-time-value{text-align:left;margin:0}
.ob .ob-date-right::-webkit-date-and-time-value{text-align:right}
.ob .ob-date::-webkit-calendar-picker-indicator{margin-left:2px}
@media (prefers-reduced-motion:reduce){.ob *{animation:none!important;transition:none!important}.ob .ob-done circle,.ob .ob-done path{stroke-dashoffset:0}}
`;
