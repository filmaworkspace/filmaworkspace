"use client";

import { useState, useEffect, useRef } from "react";
import { useParams } from "next/navigation";
import { db, storage } from "@/lib/firebase";
import {
  doc,
  getDoc,
  updateDoc,
  Timestamp,
} from "firebase/firestore";
import { ref, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Plus,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";
import Image from "next/image";
import CrewOnboarding from "@/components/forms/CrewOnboarding";
import { cleanIban, cleanId, type CrewFormResponse } from "@/lib/forms/crewOnboarding";
import { applyOnboardingToCrew } from "@/lib/team/onboardingSync";

// ─── Brand ───────────────────────────────────────────────────────────────────

const D = "#342A21";
const L = "#C9B79C";

function FormLogo() {
  return <Image src="/logo-forms.svg" alt="Forms" width={110} height={36} priority />;
}

// ─── Types ───────────────────────────────────────────────────────────────────

interface FormDoc {
  type: "crew_onboarding" | "box_request" | "dietas_request";
  pin: string;
  status: "pending" | "submitted";
  projectId: string;
  projectName: string;
  crewMemberId?: string;
  createdByName: string;
  coordinatorMessage?: string;
  expiresAt?: Timestamp;
  importedToEnvelopeId?: string | null;
  prefilled: {
    firstName?: string; lastName1?: string; lastName2?: string; artisticName?: string;
    email?: string; phone?: string; role?: string; department?: string; section?: string;
    requesterName?: string;
  };
  // dietas_request extras
  dateFrom?: string;
  dateTo?: string;
  people?: Array<{ memberId: string; firstName: string; lastName1: string; department: string; section: string }>;
  allowanceTypes?: string[];
}

interface UploadedFile { name: string; url: string; size: number; }

// ─── crew_onboarding ──────────────────────────────────────────────────────────

interface FormBuilderConfig {
  showPhoto: boolean;
  showLastName2: boolean;
  showArtisticName: boolean;
  showDocExpiry: boolean;
  showBirthPlace: boolean;
  showNationality: boolean;
  showProvince: boolean;
  showCountry: boolean;
  showIrpfRate: boolean;
  showContractReason: boolean;
  showBankName: boolean;
  showAccountHolder: boolean;
  showBankCert: boolean;
  showCv: boolean;
  showDriving: boolean;
  showSexOffences: boolean;
}

const FORM_BUILDER_DEFAULTS: FormBuilderConfig = {
  showPhoto: true, showLastName2: true, showArtisticName: false,
  showDocExpiry: true, showBirthPlace: false, showNationality: true,
  showProvince: true, showCountry: true,
  showIrpfRate: true, showContractReason: false, showBankName: false, showAccountHolder: false,
  showBankCert: false, showCv: false, showDriving: true, showSexOffences: true,
};

const DOC_LABELS: [string, string][] = [
  ["id_front", "Documento de identidad · anverso"], ["id_back", "Documento de identidad · reverso"],
  ["driving_front", "Carné de conducir · anverso"], ["driving_back", "Carné de conducir · reverso"],
  ["sex_offences", "Certificado de delitos sexuales"], ["bank_cert", "Certificado de titularidad bancaria"], ["cv", "Currículum"],
];

// ─── box_request types ────────────────────────────────────────────────────────

interface ExpenseItem {
  localId: string;
  description: string;
  amount: string;
  fileUrl?: string;
  fileName?: string;
  uploading?: boolean;
  uploadProgress?: number;
  uploadError?: string;
}

// ─── Resguardo PDF ────────────────────────────────────────────────────────────

async function downloadResguardo(formDoc: FormDoc, responseData: any, formId: string) {
  // Mismo diseño que el Centro de documentación: cabecera del proyecto y huella.
  // Es un enlace público: no se lee nada más del proyecto (solo su nombre).
  const { downloadProjectDoc, safeFile } = await import("@/lib/docs/export");
  const money = (n: number) => `${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(n)} €`;
  const ref = formId.slice(0, 8).toUpperCase();
  const now = new Date();
  const r = responseData || {};
  const base = { db: null, projectId: formDoc.projectId, fallback: { name: formDoc.projectName || "Proyecto" } };
  const sent: [string, string] = ["Enviado", now.toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })];

  if (formDoc.type === "crew_onboarding") {
    const name = [r.firstName, r.lastName1, r.lastName2].filter(Boolean).join(" ");
    await downloadProjectDoc({
      ...base, user: name || "Crew", fileName: `Resguardo de alta · ${safeFile(name || ref)}.pdf`,
      spec: {
        docLabel: "Resguardo de alta", docType: "form", number: `ALTA ${ref}`,
        status: { label: "Recibida", tone: "ok" },
        meta: [sent, ["Puesto", formDoc.prefilled?.role || "—"], ["Departamento", formDoc.prefilled?.department || "—"], ["Gestiona", formDoc.createdByName || "—"]],
        party: { title: "Persona", name: name || "—", lines: [r.artisticName ? `Nombre en créditos: ${r.artisticName}` : ""].filter(Boolean) },
        extraSections: [
          { title: "Datos personales", rows: [["Documento", `${(r.docType || "").toUpperCase()} ${r.docNumber || ""}`.trim() || "—"], ["Fecha de nacimiento", r.birthDate || "—"], ["Nacionalidad", r.nationality || "—"]] },
          { title: "Contacto", rows: [["Email", r.email || "—"], ["Teléfono", r.phone || "—"], ["Dirección", [r.address, [r.postalCode, r.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "—"]] },
          { title: "Fiscal y bancario", rows: [["Nº Seguridad Social", r.ssNumber || "—"], ["IRPF", r.irpfRate ? `${r.irpfRate} %` : "—"], ["IBAN", r.iban || "—"], ["Banco", r.bankName || "—"], ["Titular", r.accountHolder || "—"]] },
        ],
        table: { columns: [{ label: "Documento", width: 130 }, { label: "Estado", width: 48, align: "right" }], rows: DOC_LABELS.filter(([k]) => r.docs?.[k]).map(([, l]) => [l, "Adjunto"]) },
        highlight: { title: "Ficha enviada", text: "Producción revisará tus datos y documentos. Guarda este resguardo como justificante del envío." },
      },
    });
    return;
  }

  if (formDoc.type === "dietas_request") {
    const LABELS: Record<string, string> = { meals: "Comida", halfPerDiem: "Media dieta", perDiem: "Dieta", halfIntlPerDiem: "Media dieta int.", intlPerDiem: "Dieta int.", accommodation: "Alojamiento", car: "Vehículo" };
    const entries = (r.entries || {}) as Record<string, Record<string, Record<string, boolean>>>;
    const groups = (formDoc.people || []).map((p) => {
      const days = Object.entries(entries[p.memberId] || {}).filter(([, t]) => Object.values(t).some(Boolean)).sort(([a], [b]) => a.localeCompare(b));
      return {
        title: [p.firstName, p.lastName1].filter(Boolean).join(" "), note: `${days.length} ${days.length === 1 ? "día" : "días"}`,
        rows: days.map(([d, t]) => [new Date(`${d}T12:00:00`).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" }), Object.keys(t).filter((k) => t[k]).map((k) => LABELS[k] || k).join(", ")]),
      };
    }).filter((g) => g.rows.length);
    const dmy = (d?: string) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("es-ES") : "—");
    await downloadProjectDoc({
      ...base, user: formDoc.createdByName || "—", fileName: `Resguardo de dietas · ${ref}.pdf`,
      spec: {
        docLabel: "Resguardo de dietas", docType: "form", number: `DIETAS ${ref}`,
        status: { label: "Enviado", tone: "ok" },
        meta: [sent, ["Desde", dmy(formDoc.dateFrom)], ["Hasta", dmy(formDoc.dateTo)], ["Personas", String(groups.length)]],
        table: groups.length ? { columns: [{ label: "Día", width: 70 }, { label: "Marcado", width: 108 }], groups } : undefined,
        body: groups.length ? undefined : ["No se marcó ningún día."],
      },
    });
    return;
  }

  // Solicitud de caja
  const expenses: any[] = r.expenses || [];
  const total = expenses.reduce((a: number, e: any) => a + (Number(e.amount) || 0), 0);
  await downloadProjectDoc({
    ...base, user: r.requesterName || "—", fileName: `Resguardo de caja · ${safeFile(r.requesterName || ref)}.pdf`,
    spec: {
      docLabel: "Solicitud de caja", docType: "form", number: `CAJA ${ref}`,
      status: { label: "Enviada", tone: "ok" },
      meta: [sent, ["Gastos", String(expenses.length)], ["Gestiona", formDoc.createdByName || "—"]],
      party: { title: "Solicitante", name: r.requesterName || "—", lines: [] },
      summary: r.notes?.trim() ? { title: "Notas", text: r.notes.trim() } : undefined,
      table: { columns: [{ label: "Descripción", width: 140 }, { label: "Importe", width: 38, align: "right" }], rows: expenses.map((e) => [e.description || "—", money(Number(e.amount) || 0)]) },
      totals: { base: money(total), rows: [], label: "Total solicitado" },
    },
  });
}

// ─── ExpenseUploadRow ─────────────────────────────────────────────────────────

function ExpenseUploadRow({ expense, formId, onChange, onRemove }: {
  expense: ExpenseItem; formId: string;
  onChange: (id: string, patch: Partial<ExpenseItem>) => void;
  onRemove: (id: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    if (file.size > 10 * 1024 * 1024) {
      onChange(expense.localId, { uploadError: "El archivo pesa más de 10 MB" });
      return;
    }
    onChange(expense.localId, { uploading: true, uploadProgress: 0, uploadError: undefined });
    const storageRef = ref(storage, `forms/${formId}/expenses/${expense.localId}_${Date.now()}_${file.name}`);
    const task = uploadBytesResumable(storageRef, file);
    task.on("state_changed",
      (s) => onChange(expense.localId, { uploadProgress: Math.round((s.bytesTransferred / s.totalBytes) * 100) }),
      (err) => {
        console.error(err);
        onChange(expense.localId, { uploading: false, uploadProgress: undefined, uploadError: "No se pudo subir el archivo, inténtalo de nuevo" });
      },
      async () => {
        const url = await getDownloadURL(task.snapshot.ref);
        onChange(expense.localId, { fileUrl: url, fileName: file.name, uploading: false, uploadProgress: undefined, uploadError: undefined });
      }
    );
  };

  return (
    <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <textarea
          value={expense.description}
          onChange={(e) => onChange(expense.localId, { description: e.target.value })}
          placeholder="Descripción del gasto (proveedor, concepto…)"
          rows={2}
          className="flex-1 px-3 py-2 border border-stone-200 rounded-lg text-sm focus:outline-none resize-none bg-white"
          style={{ borderColor: expense.description ? "#d1c7bc" : "" }}
        />
        <button aria-label="Eliminar" type="button" onClick={() => onRemove(expense.localId)}
          className="mt-0.5 p-1.5 text-stone-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors flex-shrink-0">
          <Trash2 size={14} />
        </button>
      </div>

      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-[140px]">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 text-sm">€</span>
          <input type="number" min="0" step="0.01"
            value={expense.amount}
            onChange={(e) => onChange(expense.localId, { amount: e.target.value })}
            placeholder="0,00"
            className="w-full pl-7 pr-3 py-2 border border-stone-200 rounded-lg text-sm focus:outline-none bg-white font-medium"
            style={{ color: D }}
          />
        </div>

        {expense.fileUrl ? (
          <div className="flex-1 flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg">
            <CheckCircle2 size={13} className="text-emerald-600 flex-shrink-0" />
            <span className="text-xs text-emerald-700 truncate flex-1">{expense.fileName}</span>
            <button aria-label="Cerrar" type="button" onClick={() => onChange(expense.localId, { fileUrl: undefined, fileName: undefined })}
              className="text-emerald-500 hover:text-red-500 transition-colors"><X size={12} /></button>
          </div>
        ) : expense.uploading ? (
          <div className="flex-1 flex items-center gap-2 px-3 py-2 bg-stone-100 border border-stone-200 rounded-lg">
            <Loader2 size={13} className="animate-spin" style={{ color: D }} />
            <div className="flex-1 bg-stone-200 rounded-full h-1">
              <div className="h-1 rounded-full" style={{ width: `${expense.uploadProgress}%`, backgroundColor: D }} />
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => inputRef.current?.click()}
            className={`flex-1 flex items-center gap-2 px-3 py-2 border border-dashed rounded-lg text-sm transition-all ${
              expense.uploadError ? "border-red-300 text-red-500 hover:border-red-400" : "border-stone-300 text-stone-400 hover:border-stone-500 hover:text-stone-600"
            }`}>
            <Upload size={13} />
            <span className="text-xs">Adjuntar justificante</span>
          </button>
        )}
      </div>
      {expense.uploadError && (
        <p className="text-xs text-red-500 flex items-center gap-1"><AlertCircle size={11} /> {expense.uploadError}</p>
      )}
      <input ref={inputRef} type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function FormPage() {
  const params = useParams();
  const formId = params?.formId as string;

  const [loading,     setLoading]     = useState(true);
  const [formDoc,     setFormDoc]     = useState<FormDoc | null>(null);
  const [notFound,    setNotFound]    = useState(false);
  const [expired,     setExpired]     = useState(false);
  const [alreadySent, setAlreadySent] = useState(false);
  const [submitted,   setSubmitted]   = useState(false);
  const [submittedData, setSubmittedData] = useState<any>(null);

  // PIN
  const [pinDigits, setPinDigits] = useState(["", "", "", ""]);
  const [pinError,  setPinError]  = useState("");
  const [pinOk,     setPinOk]     = useState(false);
  const [showPin,   setShowPin]   = useState(false);
  const pinRefs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];

  // crew_onboarding
  const [fc,         setFc]         = useState<FormBuilderConfig>(FORM_BUILDER_DEFAULTS);

  // box_request
  const [expenses,     setExpenses]     = useState<ExpenseItem[]>([]);
  const [boxNotes,     setBoxNotes]     = useState("");
  const [boxSubmitting,setBoxSubmitting]= useState(false);

  // dietas_request state
  // { memberId: { "2025-07-06": { meals: true, ... } } }
  const [dietasData,   setDietasData]   = useState<Record<string, Record<string, Record<string,boolean>>>>({});
  const [qfPerson,     setQfPerson]     = useState<string|null>(null);
  const [qfFrom,       setQfFrom]       = useState("");
  const [qfTo,         setQfTo]         = useState("");
  const [qfTypes,      setQfTypes]      = useState<Record<string,boolean>>({});
  const [dietasSubmitting, setDietasSubmitting] = useState(false);


  // ── Load ──────────────────────────────────────────────────────────────────

  useEffect(() => {
    if (!formId) return;
    (async () => {
      try {
        const snap = await getDoc(doc(db, "forms", formId));
        if (!snap.exists()) { setNotFound(true); setLoading(false); return; }
        const d = snap.data() as FormDoc;
        if (d.status === "submitted") { setAlreadySent(true); setLoading(false); return; }
        if (d.expiresAt && d.expiresAt.toDate() < new Date()) { setExpired(true); setLoading(false); return; }
        setFormDoc(d);
        if (d.type === "crew_onboarding") {
          // Load form builder config for this project
          try {
            const fcSnap = await getDoc(doc(db, `projects/${d.projectId}/teamConfig`, "formConfig"));
            if (fcSnap.exists()) setFc({ ...FORM_BUILDER_DEFAULTS, ...fcSnap.data() });
          } catch { /* use defaults */ }
        }
      } catch (e) { console.error(e); setNotFound(true); }
      finally { setLoading(false); }
    })();
  }, [formId]);

  // ── PIN ───────────────────────────────────────────────────────────────────

  const handlePinChange = (i: number, v: string) => {
    if (!/^\d?$/.test(v)) return;
    const next = [...pinDigits]; next[i] = v; setPinDigits(next); setPinError("");
    if (v && i < 3) { pinRefs[i + 1].current?.focus(); return; }
    if (v && i === 3) {
      const entered = next.join("");
      if (entered !== formDoc?.pin) { setPinError("Código incorrecto"); setPinDigits(["", "", "", ""]); pinRefs[0].current?.focus(); return; }
      setPinOk(true);
    }
  };
  const handlePinKeyDown = (i: number, e: React.KeyboardEvent) => {
    if (e.key === "Backspace" && !pinDigits[i] && i > 0) pinRefs[i - 1].current?.focus();
  };
  const handlePinPaste = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 4);
    if (text.length === 4) {
      setPinDigits(text.split(""));
      pinRefs[3].current?.focus();
      if (text !== formDoc?.pin) { setPinError("Código incorrecto"); setPinDigits(["", "", "", ""]); pinRefs[0].current?.focus(); return; }
      setPinOk(true);
    }
  };
  const verifyPin = () => {
    const entered = pinDigits.join("");
    if (entered.length < 4) { setPinError("Introduce los 4 dígitos"); return; }
    if (entered !== formDoc?.pin) { setPinError("Código incorrecto"); setPinDigits(["", "", "", ""]); pinRefs[0].current?.focus(); return; }
    setPinOk(true);
  };

  // ── crew submit ───────────────────────────────────────────────────────────
  // Se guarda la respuesta en el formulario (lo único que permite el enlace
  // público). Si quien rellena tiene sesión con acceso al proyecto, se pasa
  // también a la ficha de Crew; si no, se pasa cuando coordinación abre Crew.
  const submitCrew = async (data: CrewFormResponse) => {
    try {
      const payload = {
        ...data,
        docNumber: cleanId(data.docNumber), iban: cleanIban(data.iban),
        docs: Object.fromEntries(Object.entries(data.docs).map(([k, v]) => [k, v.url])),
      };
      await updateDoc(doc(db, "forms", formId), { status: "submitted", submittedAt: Timestamp.now(), responseData: payload });
      if (formDoc?.crewMemberId && formDoc?.projectId) {
        await applyOnboardingToCrew(db, formDoc.projectId, formDoc.crewMemberId, payload).catch(() => null);
      }
      if (formDoc?.projectId) {
        try {
          const { addDoc, collection: col, Timestamp: Ts } = await import("firebase/firestore");
          await addDoc(col(db, `projects/${formDoc.projectId}/logs`), {
            type: "form_submitted",
            actorName: `${data.firstName || ""} ${data.lastName1 || ""}`.trim() || data.email || "Crew",
            targetEmail: data.email || "", formId, createdAt: Ts.now(),
          });
        } catch { /* el registro es opcional */ }
      }
      setSubmittedData(payload);
      return true;
    } catch (e) { console.error(e); return false; }
  };

  // ── box submit ────────────────────────────────────────────────────────────

  const addExpense = () => {
    setExpenses((prev) => [...prev, { localId: crypto.randomUUID(), description: "", amount: "", fileUrl: undefined, fileName: undefined }]);
  };

  const updateExpense = (id: string, patch: Partial<ExpenseItem>) => {
    setExpenses((prev) => prev.map((e) => e.localId === id ? { ...e, ...patch } : e));
  };

  const removeExpense = (id: string) => setExpenses((prev) => prev.filter((e) => e.localId !== id));

  const handleBoxSubmit = async () => {
    if (expenses.length === 0) return;
    const invalid = expenses.some((e) => !e.description.trim() || !e.amount);
    if (invalid) return;
    setBoxSubmitting(true);
    try {
      const requesterName = formDoc?.prefilled.requesterName || "";
      const payload = {
        requesterName,
        notes: boxNotes.trim(),
        expenses: expenses.map((e) => ({
          description: e.description,
          amount: parseFloat(e.amount) || 0,
          fileUrl: e.fileUrl || null,
          fileName: e.fileName || null,
        })),
        totalAmount: expenses.reduce((s, e) => s + (parseFloat(e.amount) || 0), 0),
      };
      await updateDoc(doc(db, "forms", formId), {
        status: "submitted", submittedAt: Timestamp.now(), responseData: payload,
      });
      setSubmittedData(payload);
      setSubmitted(true);
    } catch (e) { console.error(e); }
    finally { setBoxSubmitting(false); }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER STATES
  // ─────────────────────────────────────────────────────────────────────────

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: "#FAF8F5" }}>
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-slate-700" />
    </div>
  );

  if (notFound)    return <InfoScreen icon="?" title="Formulario no encontrado"  message="El enlace no es válido o ha sido eliminado." />;
  if (expired)     return <InfoScreen icon="⏱" title="Formulario caducado"      message="Este formulario ya no está disponible. Contacta con el equipo de contabilidad o coordinación." />;
  if (alreadySent) return <InfoScreen icon="✓" title="Formulario ya enviado"    message="Este formulario ya fue completado. Gracias." />;

  if (submitted && formDoc) return (
    <SuccessScreen
      formDoc={formDoc}
      responseData={submittedData}
      formId={formId}
    />
  );

  // ── PIN ───────────────────────────────────────────────────────────────────

  if (!pinOk) {
    return (
      <div className="min-h-screen flex flex-col" style={{ backgroundColor: "#FAF8F5" }}>
        <div className="flex-1 flex flex-col items-center justify-center px-6 py-12">
          <div className="mb-10 text-center">
            <FormLogo />
          </div>
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-stone-100 p-8">
            <div className="text-center mb-8">
              <div className="w-11 h-11 rounded-2xl flex items-center justify-center mx-auto mb-4" style={{ backgroundColor: "rgba(52,42,33,0.07)" }}>
                <Lock size={18} style={{ color: D }} />
              </div>
              <h1 className="text-lg font-bold mb-1" style={{ color: D }}>Código de acceso</h1>
              <p className="text-sm text-stone-500">
                {formDoc?.createdByName
                  ? <>Introduce el código enviado por <strong className="text-stone-700">{formDoc.createdByName}</strong></>
                  : "Introduce el código de 4 dígitos"}
              </p>
            </div>
            <div className="flex gap-3 justify-center mb-5">
              {pinDigits.map((d, i) => (
                <input key={i} ref={pinRefs[i]} type={showPin ? "text" : "password"}
                  inputMode="numeric" maxLength={1} value={d}
                  onChange={(e) => handlePinChange(i, e.target.value)}
                  onKeyDown={(e) => handlePinKeyDown(i, e)}
                  onPaste={i === 0 ? handlePinPaste : undefined}
                  className="w-14 h-16 text-center text-2xl font-bold border-2 rounded-xl focus:outline-none transition-all"
                  style={{
                    borderColor: pinError ? "#fca5a5" : d ? D : "#e7e5e4",
                    backgroundColor: pinError ? "#fff1f2" : d ? "rgba(52,42,33,0.04)" : "#fff",
                    color: pinError ? "#dc2626" : D,
                  }}
                />
              ))}
            </div>
            <div className="flex justify-center mb-4">
              <button type="button" onClick={() => setShowPin(!showPin)}
                className="flex items-center gap-1.5 text-xs text-stone-400 hover:text-stone-600 transition-colors">
                {showPin ? <EyeOff size={12} /> : <Eye size={12} />}
                {showPin ? "Ocultar" : "Mostrar"} código
              </button>
            </div>
            {pinError && (
              <p className="text-sm text-red-500 text-center mb-4 flex items-center justify-center gap-1.5">
                <AlertCircle size={13} /> {pinError}
              </p>
            )}
            <button onClick={verifyPin} disabled={pinDigits.join("").length < 4}
              className="w-full py-3.5 rounded-xl text-white font-semibold text-sm hover:opacity-90 disabled:opacity-40 transition-opacity"
              style={{ backgroundColor: D }}>
              Acceder
            </button>
          </div>
          <p className="text-xs text-stone-400 mt-8 text-center max-w-xs">
            Este formulario es personal e intransferible.
          </p>
        </div>
      </div>
    );
  }

  // ── DIETAS REQUEST form ───────────────────────────────────────────────────

  if (formDoc?.type === "dietas_request") {
    const people = formDoc.people || [];
    const allowTypes = formDoc.allowanceTypes || [];

    const getDatesInRange = (from: string, to: string): string[] => {
      const dates: string[] = [];
      const start = new Date(from + "T00:00:00");
      const end   = new Date(to   + "T00:00:00");
      const cur   = new Date(start);
      while (cur <= end) {
        dates.push(cur.toISOString().slice(0, 10));
        cur.setDate(cur.getDate() + 1);
      }
      return dates;
    };

    const allDates = formDoc.dateFrom && formDoc.dateTo ? getDatesInRange(formDoc.dateFrom, formDoc.dateTo) : [];
    const DAY_SH = ["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"];
    const fmtDate = (d: string) => {
      const dt = new Date(d + "T00:00:00");
      return `${DAY_SH[dt.getDay()]} ${dt.getDate()}`;
    };
    const isWeekend = (d: string) => { const wd = new Date(d+"T00:00:00").getDay(); return wd===0||wd===6; };

    const DIETA_LABELS: Record<string,string> = {
      meals:"Comidas", halfPerDiem:"½ dieta nac.", perDiem:"Dieta nac.",
      halfIntlPerDiem:"½ dieta int.", intlPerDiem:"Dieta int.",
      accommodation:"Alojamiento", car:"Vehículo",
    };
    const DIETA_COLORS: Record<string,string> = {
      meals:"#f97316", halfPerDiem:"#7dd3fc", perDiem:"#0ea5e9",
      halfIntlPerDiem:"#a5b4fc", intlPerDiem:"#6366f1",
      accommodation:"#a855f7", car:"#10b981",
    };

    const toggleType = (mId: string, date: string, t: string) => {
      setDietasData(prev => {
        const pM = prev[mId] || {};
        const pD = pM[date] || {};
        return { ...prev, [mId]: { ...pM, [date]: { ...pD, [t]: !pD[t] } } };
      });
    };

    const applyQuickFill = (mId: string) => {
      if (!qfFrom || !qfTo) return;
      const rangeDates = getDatesInRange(
        qfFrom < formDoc.dateFrom! ? formDoc.dateFrom! : qfFrom,
        qfTo   > formDoc.dateTo!   ? formDoc.dateTo!   : qfTo,
      );
      setDietasData(prev => {
        const pM = { ...(prev[mId] || {}) };
        for (const d of rangeDates) {
          pM[d] = { ...(pM[d] || {}), ...Object.fromEntries(allowTypes.map(t => [t, !!qfTypes[t]])) };
        }
        return { ...prev, [mId]: pM };
      });
      setQfPerson(null);
    };

    const totalFilledDays = people.reduce((sum, p) => {
      return sum + allDates.filter(d => Object.values(dietasData[p.memberId]?.[d] || {}).some(Boolean)).length;
    }, 0);

    const handleDietasSubmit = async () => {
      setDietasSubmitting(true);
      try {
        await updateDoc(doc(db, "forms", formId), {
          status: "submitted",
          submittedAt: Timestamp.now(),
          response: { entries: dietasData },
        });
        setSubmittedData({ entries: dietasData });
        setSubmitted(true);
      } catch (e) { console.error(e); }
      finally { setDietasSubmitting(false); }
    };

    return (
      <div className="min-h-screen" style={{ backgroundColor: "#FAF8F5" }}>
        {/* Top bar */}
        <div className="sticky top-0 z-10 bg-white border-b border-stone-100 shadow-sm">
          <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between">
            <FormLogo />
            {formDoc.projectName && (
              <span className="text-xs font-medium" style={{ color: L }}>{formDoc.projectName}</span>
            )}
          </div>
        </div>

        <div className="max-w-2xl mx-auto px-4 py-8 space-y-5">
          {/* Header card */}
          <div className="bg-white border border-stone-100 rounded-2xl p-5 shadow-sm">
            <p className="text-base font-bold" style={{ color: D }}>Informe de complementos</p>
            <p className="text-xs text-stone-500 mt-1">
              {formDoc.dateFrom} → {formDoc.dateTo} · enviado por <strong className="text-stone-700">{formDoc.createdByName}</strong>
            </p>
            <div className="flex flex-wrap gap-1.5 mt-3">
              {allowTypes.map(t => (
                <span key={t} className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full text-white"
                  style={{ backgroundColor: DIETA_COLORS[t] || "#94a3b8" }}>
                  {DIETA_LABELS[t] || t}
                </span>
              ))}
            </div>
          </div>

          {/* Per-person sections */}
          {people.map(person => {
            const mId = person.memberId;
            const personEntries = dietasData[mId] || {};
            const filledCount = allDates.filter(d => Object.values(personEntries[d]||{}).some(Boolean)).length;

            return (
              <div key={mId} className="bg-white border border-stone-100 rounded-2xl overflow-hidden shadow-sm">
                {/* Person header */}
                <div className="px-5 py-4 border-b border-stone-50 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-bold" style={{ color: D }}>{person.firstName} {person.lastName1}</p>
                    <p className="text-xs text-stone-400 mt-0.5">{person.department}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-stone-400">{filledCount}/{allDates.length} días</span>
                    <button
                      onClick={() => {
                        if (qfPerson === mId) { setQfPerson(null); return; }
                        setQfPerson(mId);
                        setQfFrom(formDoc.dateFrom || "");
                        setQfTo(formDoc.dateTo || "");
                        setQfTypes(Object.fromEntries(allowTypes.map(t => [t, false])));
                      }}
                      className="text-xs px-2.5 py-1 border border-stone-200 rounded-lg hover:bg-stone-50 transition-colors"
                      style={{ color: D }}>
                      {qfPerson === mId ? "Cerrar" : "Relleno rápido"}
                    </button>
                  </div>
                </div>

                {/* Quick fill widget */}
                {qfPerson === mId && (
                  <div className="px-5 py-4 bg-stone-50 border-b border-stone-100 space-y-3">
                    <p className="text-xs font-semibold text-stone-700">Aplicar patrón a un rango de fechas</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <input type="date" value={qfFrom} min={formDoc.dateFrom} max={formDoc.dateTo}
                        onChange={e => setQfFrom(e.target.value)}
                        className="border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none" />
                      <span className="text-xs text-stone-400">→</span>
                      <input type="date" value={qfTo} min={qfFrom || formDoc.dateFrom} max={formDoc.dateTo}
                        onChange={e => setQfTo(e.target.value)}
                        className="border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none" />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {allowTypes.map(t => (
                        <label key={t} className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer text-xs transition-all ${qfTypes[t] ? "text-white border-transparent" : "border-stone-200 text-stone-600"}`}
                          style={qfTypes[t] ? { backgroundColor: DIETA_COLORS[t] || "#6366f1" } : {}}>
                          <input type="checkbox" checked={!!qfTypes[t]} onChange={() => setQfTypes(q => ({ ...q, [t]: !q[t] }))} className="sr-only" />
                          {DIETA_LABELS[t] || t}
                        </label>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => applyQuickFill(mId)}
                        className="flex-1 py-2 text-white text-xs font-semibold rounded-lg transition-opacity hover:opacity-90"
                        style={{ backgroundColor: D }}>
                        Aplicar
                      </button>
                      <button
                        onClick={() => {
                          setDietasData(prev => {
                            const pM = { ...(prev[mId] || {}) };
                            for (const d of allDates) pM[d] = {};
                            return { ...prev, [mId]: pM };
                          });
                        }}
                        className="px-4 py-2 text-stone-500 text-xs rounded-lg border border-stone-200 hover:bg-stone-50 transition-colors">
                        Limpiar todo
                      </button>
                    </div>
                  </div>
                )}

                {/* Day-by-day grid */}
                <div className="divide-y divide-stone-50">
                  {allDates.map(date => {
                    const entry = personEntries[date] || {};
                    const hasAny = Object.values(entry).some(Boolean);
                    return (
                      <div key={date} className={`flex items-center gap-3 px-5 py-2.5 ${isWeekend(date) ? "bg-stone-50" : ""}`}>
                        <div className={`w-16 flex-shrink-0 text-xs font-medium ${isWeekend(date) ? "text-stone-400" : "text-stone-700"}`}>
                          {fmtDate(date)}
                        </div>
                        <div className="flex flex-wrap gap-1.5 flex-1">
                          {allowTypes.map(t => (
                            <button key={t} onClick={() => toggleType(mId, date, t)}
                              className={`text-[10px] font-medium px-2 py-0.5 rounded-full border transition-all ${entry[t] ? "text-white border-transparent" : "border-stone-200 text-stone-400"}`}
                              style={entry[t] ? { backgroundColor: DIETA_COLORS[t] || "#6366f1" } : {}}>
                              {DIETA_LABELS[t] || t}
                            </button>
                          ))}
                        </div>
                        {hasAny && <div className="w-1.5 h-1.5 rounded-full bg-green-400 flex-shrink-0" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Submit */}
          <div className="bg-white border border-stone-100 rounded-2xl p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs text-stone-500">
                {totalFilledDays} día{totalFilledDays!==1?"s":""} con dietas marcadas sobre {people.length * allDates.length} posibles
              </p>
            </div>
            <button onClick={handleDietasSubmit} disabled={dietasSubmitting}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
              style={{ backgroundColor: D }}>
              {dietasSubmitting
                ? <><Loader2 size={15} className="animate-spin" /> Enviando…</>
                : "Enviar informe de dietas"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── BOX REQUEST form ──────────────────────────────────────────────────────

  if (formDoc?.type === "box_request") {
    const total = expenses.reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);
    const canSubmit = expenses.length > 0 && expenses.every((e) => e.description.trim() && e.amount && !e.uploading);
    const stillUploading = expenses.some((e) => e.uploading);

    return (
      <div className="min-h-screen" style={{ backgroundColor: "#FAF8F5" }}>
        {/* Top bar */}
        <div className="sticky top-0 z-10 bg-white border-b border-stone-100 shadow-sm">
          <div className="max-w-xl mx-auto px-4 py-3 flex items-center justify-between">
            <FormLogo />
            {formDoc.projectName && (
              <span className="text-xs font-medium" style={{ color: L }}>{formDoc.projectName}</span>
            )}
          </div>
        </div>

        <div className="max-w-xl mx-auto px-4 py-8 space-y-5">
          {/* Welcome */}
          <div className="bg-white border border-stone-100 rounded-2xl p-5 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: "rgba(201,183,156,0.2)" }}>
                <User size={18} style={{ color: D }} />
              </div>
              <div>
                <p className="text-sm font-semibold" style={{ color: D }}>
                  Hola, {formDoc.prefilled.requesterName || ""}
                </p>
                <p className="text-xs text-stone-500 mt-0.5">Solicitud de gastos de caja · {formDoc.projectName}</p>
                <p className="text-xs text-stone-400 mt-2 leading-relaxed">
                  <strong className="text-stone-600">{formDoc.createdByName}</strong> recibirá esta solicitud y te notificará la aprobación y la fecha de pago.
                </p>
                {formDoc.coordinatorMessage && (
                  <p className="text-sm text-stone-600 mt-2 italic border-l-2 pl-2" style={{ borderColor: L }}>
                    &quot;{formDoc.coordinatorMessage}&quot;
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Expenses */}
          <div className="bg-white border border-stone-100 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-5 py-4 border-b border-stone-50 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold" style={{ color: D }}>Gastos</h2>
                <p className="text-xs text-stone-400 mt-0.5">Añade cada gasto con su justificante</p>
              </div>
              {expenses.length > 0 && (
                <div className="text-right">
                  <p className="text-xs text-stone-400">Total</p>
                  <p className="text-base font-bold" style={{ color: D }}>{total.toFixed(2)} €</p>
                </div>
              )}
            </div>

            <div className="p-5 space-y-3">
              {expenses.length === 0 ? (
                <div className="text-center py-8">
                  <p className="text-sm text-stone-400">Aún no has añadido ningún gasto</p>
                </div>
              ) : (
                expenses.map((exp) => (
                  <ExpenseUploadRow
                    key={exp.localId}
                    expense={exp}
                    formId={formId}
                    onChange={updateExpense}
                    onRemove={removeExpense}
                  />
                ))
              )}
              <button type="button" onClick={addExpense}
                className="w-full flex items-center justify-center gap-2 py-3 border-2 border-dashed border-stone-200 rounded-xl text-sm font-medium text-stone-500 hover:border-stone-400 hover:text-stone-700 transition-all">
                <Plus size={15} /> Añadir gasto
              </button>
            </div>
          </div>

          {/* Notes */}
          <div className="bg-white border border-stone-100 rounded-2xl p-5 shadow-sm">
            <label className="block text-sm font-medium text-stone-700 mb-2">
              Notas adicionales <span className="text-stone-400 font-normal">(opcional)</span>
            </label>
            <textarea value={boxNotes} onChange={(e) => setBoxNotes(e.target.value)}
              placeholder="Cualquier detalle adicional sobre esta solicitud…"
              rows={2}
              className="w-full px-3 py-2.5 border border-stone-200 rounded-xl text-sm focus:outline-none resize-none bg-white"
            />
          </div>

          {/* Submit */}
          <button onClick={handleBoxSubmit} disabled={!canSubmit || boxSubmitting}
            className="w-full py-4 rounded-2xl text-white font-semibold text-sm hover:opacity-90 disabled:opacity-40 transition-opacity shadow-sm"
            style={{ backgroundColor: D }}>
            {boxSubmitting
              ? <span className="flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> Enviando…</span>
              : stillUploading
              ? <span className="flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> Subiendo archivos…</span>
              : `Enviar solicitud · ${total.toFixed(2)} €`}
          </button>

          <p className="text-center text-xs" style={{ color: L }}>
            Formulario seguro · Filma Workspace Forms
          </p>
        </div>
      </div>
    );
  }

  // ── CREW ONBOARDING form ──────────────────────────────────────────────────

  if (!formDoc) return null;
  return (
    <CrewOnboarding
      formId={formId}
      formDoc={formDoc}
      fc={fc}
      onSubmit={submitCrew}
      onDownload={async (data) => {
        const r = submittedData || { ...data, docs: Object.fromEntries(Object.entries(data.docs).map(([k, v]) => [k, v.url])) };
        await downloadResguardo(formDoc, r, formId);
      }}
    />
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function InfoScreen({ icon, title, message }: { icon: string; title: string; message: string }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6" style={{ backgroundColor: "#FAF8F5" }}>
      <div className="text-center max-w-sm">
        <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-5 text-2xl" style={{ backgroundColor: "rgba(52,42,33,0.07)" }}>{icon}</div>
        <h1 className="text-xl font-bold mb-2" style={{ color: D }}>{title}</h1>
        <p className="text-sm text-stone-500">{message}</p>
        <div className="mt-10"><FormLogo /></div>
      </div>
    </div>
  );
}

function SuccessScreen({ formDoc, responseData, formId }: { formDoc: FormDoc; responseData: any; formId: string }) {
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    setDownloading(true);
    try { await downloadResguardo(formDoc, responseData, formId); }
    finally { setDownloading(false); }
  };

  const isBox = formDoc.type === "box_request";
  const isDietas = formDoc.type === "dietas_request";
  const total = isBox ? (responseData?.expenses || []).reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0) : null;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6" style={{ backgroundColor: "#FAF8F5" }}>
      <div className="text-center max-w-sm w-full">
        <div className="w-20 h-20 rounded-3xl flex items-center justify-center mx-auto mb-6" style={{ backgroundColor: "rgba(52,42,33,0.07)" }}>
          <CheckCircle2 size={38} style={{ color: D }} />
        </div>
        <h1 className="text-2xl font-bold mb-3" style={{ color: D }}>
          {isBox ? "¡Solicitud enviada!" : isDietas ? "¡Informe enviado!" : "¡Ficha enviada!"}
        </h1>
        <p className="text-stone-500 text-sm leading-relaxed">
          {isBox
            ? <><strong className="text-stone-700">{formDoc.createdByName}</strong> recibirá tu solicitud de <strong className="text-stone-700">{total?.toFixed(2)} €</strong> y te notificará la aprobación y la fecha de pago.</>
            : isDietas
            ? <><strong className="text-stone-700">{formDoc.createdByName}</strong> recibirá el informe de dietas y lo importará en el sistema de nóminas.</>
            : <>Tu ficha para <strong className="text-stone-700">{formDoc.projectName}</strong>{formDoc.prefilled.role && <> como <strong className="text-stone-700">{formDoc.prefilled.role}</strong></>} ha sido recibida correctamente.</>
          }
        </p>

        {/* Download resguardo (not for dietas) */}
        {!isDietas && (
          <div className="mt-6 bg-white border border-stone-200 rounded-2xl p-5">
            <p className="text-sm font-semibold mb-1" style={{ color: D }}>Descarga tu resguardo</p>
            <p className="text-xs text-stone-400 mb-4">Guarda este documento como confirmación del envío</p>
            <button onClick={handleDownload} disabled={downloading}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
              style={{ backgroundColor: D }}>
              {downloading
                ? <><Loader2 size={15} className="animate-spin" /> Generando PDF…</>
                : <>⬇ Descargar resguardo PDF</>}
            </button>
          </div>
        )}

        <div className="mt-6 p-3 bg-white rounded-xl border border-stone-100">
          <p className="text-xs text-stone-400">Puedes cerrar esta ventana con seguridad.</p>
        </div>
        <div className="mt-8"><FormLogo /></div>
      </div>
    </div>
  );
}
