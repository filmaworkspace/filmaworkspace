"use client";

// ─── Framework ────────────────────────────────────────────────────────────────
import { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { confirmDialog, toast } from "@/lib/toast";
import Link from "next/link";
import { inter } from "@/lib/fonts";
import { Button, IconButton, Menu, MenuItem, MenuSeparator, Modal, Page, PageHeader } from "@/components/ds";

// ─── Firebase ────────────────────────────────────────────────────────────────
import { auth, db, storage } from "@/lib/firebase";
import {
  doc,
  getDoc,
  addDoc,
  updateDoc,
  collection,
  Timestamp,
} from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";

// ─── Icons ───────────────────────────────────────────────────────────────────
import {
  Camera,
  Check,
  ChevronDown,
  ClipboardCopy,
  Download,
  FileText,
  Link as LinkIcon,
  Mail,
  MailCheck,
  Pencil,
  Phone,
  RefreshCw,
  Save,
  Send,
  Upload,
  X,
  QrCode,
  MoreHorizontal,
} from "lucide-react";

// ─── Internal ────────────────────────────────────────────────────────────────
import { useUser } from "@/contexts/UserContext";
import { CERT, DEFAULT_CERT_MONTHS, EXPIRING_DOCS, certValidUntil, expiryIssues, expiryText, type ExpiryKey } from "@/lib/team/docExpiry";

// ─── Constants ───────────────────────────────────────────────────────────────

const CREW_SECTIONS = {
  technical:   { label: "Equipo técnico", textColor: "text-slate-700", bgColor: "bg-[#F4F4F5]", borderColor: "border-slate-200" },
  cast:        { label: "Cast",           textColor: "text-slate-700", bgColor: "bg-[#F4F4F5]", borderColor: "border-slate-200" },
  specialists: { label: "Especialistas",  textColor: "text-slate-700", bgColor: "bg-[#F4F4F5]", borderColor: "border-slate-200" },
} as const;

type CrewSection = keyof typeof CREW_SECTIONS;

const STATUS_MAP = {
  active:   { label: "Activo",    bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  inactive: { label: "Inactivo",  bg: "bg-slate-100",  text: "text-slate-500",  dot: "bg-slate-400"   },
  pending:  { label: "Pendiente", bg: "bg-amber-50",   text: "text-amber-700",  dot: "bg-amber-500"   },
};

// Documentos requeridos — en orden de aparición
const REQUIRED_DOCS = [
  { key: "photoAccreditation", label: "Foto acreditación",              accept: "image/*" },
  { key: "dniFront",           label: "DNI anverso",                    accept: "image/*,application/pdf" },
  { key: "dniBack",            label: "DNI reverso",                    accept: "image/*,application/pdf" },
  { key: "drivingFront",       label: "Carné de conducir anverso",      accept: "image/*,application/pdf" },
  { key: "drivingBack",        label: "Carné de conducir reverso",      accept: "image/*,application/pdf" },
  { key: "bankCertificate",    label: "Certificado titularidad bancaria", accept: "image/*,application/pdf" },
] as const;

// Documentos que no cuentan para "completo" pero se guardan en la ficha
const OPTIONAL_DOCS = [
  { key: "sexOffencesCert", label: "Certificado de delitos sexuales", accept: "image/*,application/pdf" },
  { key: "cv",              label: "Currículum",                      accept: "image/*,application/pdf" },
] as const;

type DocKey = typeof REQUIRED_DOCS[number]["key"] | typeof OPTIONAL_DOCS[number]["key"];

// ─── Types ───────────────────────────────────────────────────────────────────

type ApprovalStatus = "draft" | "pending_approval" | "approved" | "rejected";

const APPROVAL_CONFIG: Record<ApprovalStatus, { label: string; bg: string; text: string; dot: string }> = {
  draft:            { label: "Borrador",           bg: "bg-slate-100",   text: "text-slate-600",   dot: "bg-slate-400"   },
  pending_approval: { label: "Pendiente aprobación", bg: "bg-amber-50", text: "text-amber-700",   dot: "bg-amber-500"   },
  approved:         { label: "Aprobada",            bg: "bg-white",  text: "text-slate-800", dot: "bg-emerald-500" },
  rejected:         { label: "Rechazada",           bg: "bg-red-50",      text: "text-red-700",     dot: "bg-red-500"     },
};

interface CrewMember {
  id: string;
  crewNumber?: string;
  accreditation?: { token: string } | null;
  section: CrewSection;
  firstName?: string;
  lastName1?: string;
  lastName2?: string;
  name: string;           // legacy / display
  artisticName?: string;
  role: string;
  department: string;
  company?: string;
  status: "active" | "inactive" | "pending";
  approvalStatus?: ApprovalStatus;
  photoUrl?: string;
  // Contacto
  phone?: string;
  email?: string;
  address?: string;
  municipality?: string;
  postalCode?: string;
  // Personales
  dni?: string;
  socialSecurityNumber?: string;
  birthDate?: string;
  birthPlace?: string;
  nationality?: string;
  // Contrato
  contractReason?: string;
  startDate?: string;
  endDateApprox?: string;
  // Remuneración — técnicos
  salaryType?: "weekly" | "monthly";
  salaryAmount?: number;
  // Remuneración — cast & especialistas
  character?: string;
  sessions?: number;
  salaryPerSession?: number;
  // Datos fiscales (ficha)
  grossSalary?: number;
  irpfRate?: number;
  regime?: string;
  bankAccount?: string;
  // Documentos
  documents?: Partial<Record<DocKey, string>>; // URLs
  dniExpiry?: string;
  drivingExpiry?: string;
  sexOffencesIssued?: string;
  // Misc
  notes?: string;
  formSentAt?: Date;
  formSentBy?: string;
  submittedForApprovalAt?: Date;
  approvedAt?: Date;
  rejectedReason?: string;
  createdAt: Date;
  createdBy: string;
  createdByName: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const fmtCurrency = (n?: number) =>
  n !== undefined ? new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2 }).format(n) + " €" : "—";

// ─── Field ────────────────────────────────────────────────────────────────────

function Field({
  label, value, editing, type = "text", placeholder, onChange, span = 1, sensitive = false,
}: {
  label: string; value?: string | number; editing: boolean; type?: string;
  placeholder?: string; onChange?: (v: string) => void; span?: number; sensitive?: boolean;
}) {
  const [revealed, setRevealed] = useState(false);
  const display = value !== undefined && value !== "" && value !== null;
  const masked = sensitive && !revealed && display
    ? "•".repeat(Math.min(String(value).length, 16)) : undefined;

  return (
    <div className={`min-w-0 ${span === 2 ? "col-span-2" : ""}`}>
      <p className="mb-1 text-xs text-slate-500">{label}</p>
      {editing ? (
        <input type={type} value={value ?? ""} onChange={(e) => onChange?.(e.target.value)}
          placeholder={placeholder}
          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5 bg-white" />
      ) : (
        <div className="flex items-center gap-2">
          <p className={`truncate text-[13px] ${display ? "text-slate-900" : "text-slate-300"}`}>
            {display ? (sensitive && !revealed ? masked : String(value)) : "—"}
          </p>
          {sensitive && display && (
            <button onClick={() => setRevealed(!revealed)} className="text-[10px] text-slate-400 hover:text-slate-600 underline">
              {revealed ? "ocultar" : "ver"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─── SectionCard ─────────────────────────────────────────────────────────────

function SectionCard({
  title, editing, onEdit, children, action, flush,
}: {
  title: string; editing: boolean; onEdit?: () => void; children: React.ReactNode; action?: React.ReactNode; flush?: boolean;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-4 py-2.5 border-b border-slate-200 bg-[#FAFAFA] flex items-center justify-between">
        <p className="text-[13px] font-semibold text-slate-900">{title}</p>
        <div className="flex items-center gap-2">
          {action}
          {onEdit && !editing && (
            <button onClick={onEdit} className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 transition-colors">
              <Pencil size={11} />Editar
            </button>
          )}
        </div>
      </div>
      <div className={flush ? "" : "px-4 py-3.5"}>{children}</div>
    </div>
  );
}

// ─── EditActions ─────────────────────────────────────────────────────────────

function EditActions({ saving, onSave, onCancel }: { saving: boolean; onSave: () => void; onCancel: () => void }) {
  return (
    <div className="flex items-center justify-end gap-2">
      <button onClick={onCancel} className="px-3 py-2 text-xs text-slate-600 border border-slate-200 rounded-lg hover:bg-white transition-colors">
        Cancelar
      </button>
      <button onClick={onSave} disabled={saving}
        className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-[#E4E4E7] bg-[#F1F1F3] text-slate-900 hover:bg-[#E8E8EB] rounded-lg disabled:opacity-50 transition-opacity">
        {saving ? <RefreshCw size={12} className="animate-spin" /> : <Save size={12} />}
        {saving ? "Guardando…" : "Guardar"}
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

export default function CrewMemberPage() {
  const params    = useParams();
  const router    = useRouter();
  const projectId = params?.id as string;
  const memberId  = params?.memberId as string;

  const { user, isLoading: userLoading } = useUser();

  const [member, setMember]               = useState<CrewMember | null>(null);
  const [loading, setLoading]             = useState(true);
  const [editingSection, setEditingSection] = useState<string | null>(null);
  const [draft, setDraft]                 = useState<Partial<CrewMember>>({});
  const [saving, setSaving]               = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingDoc, setUploadingDoc]   = useState<DocKey | null>(null);
  const [showFormModal, setShowFormModal] = useState(false);
  const [sendingForm, setSendingForm]     = useState(false);
  const [formSent, setFormSent]           = useState(false);
  const [linkCopied, setLinkCopied]       = useState(false);
  const [statusOpen, setStatusOpen]       = useState(false);
  const [submittingApproval, setSubmittingApproval] = useState(false);
  const [exportingPdf, setExportingPdf]   = useState(false);
  const [projectName, setProjectName]     = useState("");
  const [workingTitle, setWorkingTitle]   = useState("");
  const [certMonths, setCertMonths]       = useState(DEFAULT_CERT_MONTHS);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const docInputRef   = useRef<HTMLInputElement>(null);
  const pendingDocKey = useRef<DocKey | null>(null);
  const statusRef     = useRef<HTMLDivElement>(null);

  const userId   = user?.uid  || "";
  const userName = user?.name || "Usuario";

  // Form URL — enlace que se envía al miembro para que rellene su ficha
  const formUrl = typeof window !== "undefined"
    ? `${window.location.origin}/form/crew/${projectId}/${memberId}`
    : "";

  useEffect(() => { if (userId && projectId && memberId) loadMember(); }, [userId, projectId, memberId]);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (statusRef.current && !statusRef.current.contains(e.target as Node)) setStatusOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const loadMember = async () => {
    try {
      setLoading(true);
      const projSnap = await getDoc(doc(db, "projects", projectId));
      if (projSnap.exists()) setProjectName(projSnap.data().name || "");
      const prodSnap = await getDoc(doc(db, `projects/${projectId}/config`, "production"));
      if (prodSnap.exists()) setWorkingTitle(prodSnap.data().workingTitle || "");
      const fcSnap = await getDoc(doc(db, `projects/${projectId}/teamConfig`, "formConfig")).catch(() => null);
      setCertMonths(Number(fcSnap?.data()?.certMonths) || DEFAULT_CERT_MONTHS);
      const snap = await getDoc(doc(db, `projects/${projectId}/crew`, memberId));
      if (!snap.exists()) { router.push(`/project/${projectId}/team/crew`); return; }
      const d = snap.data();
      const firstName = d.firstName || "";
      const lastName1 = d.lastName1 || "";
      const lastName2 = d.lastName2 || "";
      const displayName = [firstName, lastName1, lastName2].filter(Boolean).join(" ") || d.name || "";
      setMember({
        id: snap.id,
        crewNumber:           d.crewNumber           || "",
        section:              d.section              || "technical",
        firstName,
        lastName1,
        lastName2,
        name:                 displayName,
        artisticName:         d.artisticName         || "",
        role:                 d.role                 || "",
        department:           d.department           || "",
        company:              d.company              || "",
        status:               d.status               || "active",
        photoUrl:             d.photoUrl             || "",
        phone:                d.phone                || "",
        email:                d.email                || "",
        address:              d.address              || "",
        municipality:         d.municipality         || "",
        postalCode:           d.postalCode           || "",
        dni:                  d.dni                  || "",
        socialSecurityNumber: d.socialSecurityNumber || "",
        birthDate:            d.birthDate            || "",
        birthPlace:           d.birthPlace           || "",
        nationality:          d.nationality          || "",
        contractReason:       d.contractReason       || "",
        startDate:            d.startDate            || "",
        endDateApprox:        d.endDateApprox        || "",
        salaryType:           d.salaryType           || "monthly",
        salaryAmount:         d.salaryAmount,
        character:            d.character            || "",
        sessions:             d.sessions,
        salaryPerSession:     d.salaryPerSession,
        grossSalary:          d.grossSalary,
        irpfRate:             d.irpfRate,
        regime:               d.regime               || "",
        bankAccount:          d.bankAccount          || "",
        documents:                  d.documents                        || {},
        dniExpiry:                  d.dniExpiry                        || "",
        drivingExpiry:              d.drivingExpiry                    || "",
        sexOffencesIssued:          d.sexOffencesIssued                || "",
        accreditation:              d.accreditation                    || null,
        notes:                      d.notes                            || "",
        formSentAt:                 d.formSentAt?.toDate(),
        formSentBy:                 d.formSentBy                       || "",
        approvalStatus:             d.approvalStatus                   || undefined,
        submittedForApprovalAt:     d.submittedForApprovalAt?.toDate(),
        approvedAt:                 d.approvedAt?.toDate(),
        rejectedReason:             d.rejectedReason                   || "",
        createdAt:                  d.createdAt?.toDate()              || new Date(),
        createdBy:                  d.createdBy                        || "",
        createdByName:              d.createdByName                    || "",
      });
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  // ── Edit ─────────────────────────────────────────────────────────────────────
  const startEdit = (section: string) => { if (!member) return; setDraft({ ...member }); setEditingSection(section); };
  const cancelEdit = () => { setEditingSection(null); setDraft({}); };

  const saveEdit = async () => {
    if (!member) return;
    setSaving(true);
    try {
      const payload = Object.fromEntries(Object.entries({ ...member, ...draft }).filter(([, v]) => v !== undefined && v !== null));
      await updateDoc(doc(db, `projects/${projectId}/crew`, memberId), { ...payload, updatedAt: Timestamp.now(), updatedBy: userId });
      setMember({ ...member, ...draft } as CrewMember);
      setEditingSection(null); setDraft({});
    } catch (e) { console.error(e); }
    finally { setSaving(false); }
  };

  const setField = (key: keyof CrewMember, value: any) => setDraft((d) => ({ ...d, [key]: value }));
  const get = (key: keyof CrewMember): any => editingSection ? (draft[key] ?? member?.[key]) : member?.[key];

  // ── Photo ─────────────────────────────────────────────────────────────────────
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !member) return;
    setUploadingPhoto(true);
    try {
      const storageRef = ref(storage, `projects/${projectId}/crew/${memberId}/photo`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      await updateDoc(doc(db, `projects/${projectId}/crew`, memberId), { photoUrl: url });
      setMember({ ...member, photoUrl: url });
    } catch (e) { console.error(e); }
    finally { setUploadingPhoto(false); }
  };

  // ── Documents ─────────────────────────────────────────────────────────────────
  const triggerDocUpload = (key: DocKey) => {
    pendingDocKey.current = key;
    docInputRef.current?.click();
  };

  const handleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const key  = pendingDocKey.current;
    if (!file || !key || !member) return;
    setUploadingDoc(key);
    try {
      const storageRef = ref(storage, `projects/${projectId}/crew/${memberId}/docs/${key}`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      const newDocs = { ...(member.documents || {}), [key]: url };
      await updateDoc(doc(db, `projects/${projectId}/crew`, memberId), { documents: newDocs });
      setMember({ ...member, documents: newDocs });
    } catch (e) { console.error(e); }
    finally { setUploadingDoc(null); e.target.value = ""; }
  };

  // ── Caducidad de documentos ───────────────────────────────────────────────
  const saveExpiry = async (key: ExpiryKey, value: string) => {
    if (!member || (member[key] || "") === value) return;
    await updateDoc(doc(db, `projects/${projectId}/crew`, memberId), { [key]: value, updatedAt: Timestamp.now(), updatedBy: userId });
    setMember({ ...member, [key]: value });
  };

  // ── Status ────────────────────────────────────────────────────────────────────
  const handleStatusChange = async (status: CrewMember["status"]) => {
    if (!member) return;
    await updateDoc(doc(db, `projects/${projectId}/crew`, memberId), { status, updatedAt: Timestamp.now(), updatedBy: userId });
    setMember({ ...member, status });
    setStatusOpen(false);
  };

  // ── Send form ─────────────────────────────────────────────────────────────────
  const handleSendForm = async () => {
    if (!member?.email) return;
    setSendingForm(true);
    try {
      // Create the form document and generate the real URL + PIN
      const pin = String(Math.floor(1000 + Math.random() * 9000));
      const expires = new Date();
      const fc = await getDoc(doc(db, `projects/${projectId}/teamConfig`, "formConfig")).catch(() => null);
      expires.setDate(expires.getDate() + (Number(fc?.data()?.linkDays) || 14));
      const formRef = await addDoc(collection(db, "forms"), {
        type: "crew_onboarding",
        pin,
        status: "pending",
        projectId,
        projectName: projectName || "",
        crewMemberId: memberId,
        createdBy: userId,
        createdByName: userName,
        createdAt: Timestamp.now(),
        expiresAt: Timestamp.fromDate(expires),
        prefilled: {
          firstName:    member.firstName  || "",
          lastName1:    member.lastName1  || "",
          lastName2:    member.lastName2  || "",
          artisticName: member.artisticName || "",
          email:        member.email      || "",
          phone:        member.phone      || "",
          role:         member.role       || "",
          department:   member.department || "",
          section:      member.section    || "technical",
        },
      });
      const realFormUrl = `${window.location.origin}/form/${formRef.id}`;

      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/send-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          to:          member.email,
          firstName:   member.firstName || member.name || "",
          projectName: projectName || "la producción",
          workingTitle,
          role:        member.role || "",
          formUrl:     realFormUrl,
          pin,
          senderName:  userName || "El equipo de producción",
          memberId,
        }),
      });
      if (!res.ok) {
        const { error } = await res.json();
        throw new Error(error || "Error al enviar el email");
      }
      await updateDoc(doc(db, `projects/${projectId}/crew`, memberId), {
        formSentAt: Timestamp.now(), formSentBy: userId, formSentByName: userName,
      });
      // Log
      try {
        await addDoc(collection(db, `projects/${projectId}/logs`), {
          type: "form_created",
          actorName: userName || "Equipo",
          targetName: `${member.firstName || ""} ${member.lastName1 || ""}`.trim() || member.name || "",
          targetEmail: member.email || "",
          createdAt: Timestamp.now(),
        });
      } catch (_) {}
      setMember({ ...member, formSentAt: new Date(), formSentBy: userId });
      setFormSent(true);
      setTimeout(() => setFormSent(false), 3000);
      setShowFormModal(false);
    } catch (e) { console.error(e); }
    finally { setSendingForm(false); }
  };

  // ── Submit for approval ───────────────────────────────────────────────────────
  const submitForApproval = async () => {
    if (!member) return;
    setSubmittingApproval(true);
    try {
      await updateDoc(doc(db, `projects/${projectId}/crew`, memberId), {
        approvalStatus: "pending_approval",
        submittedForApprovalAt: Timestamp.now(),
        submittedForApprovalBy: userId,
        submittedForApprovalByName: userName,
      });
      setMember({ ...member, approvalStatus: "pending_approval" });
    } catch (e) { console.error(e); }
    finally { setSubmittingApproval(false); }
  };

  // ── Download PDF ficha ────────────────────────────────────────────────────────
  const downloadPdf = async () => {
    if (!member) return;
    setExportingPdf(true);
    try {
      const { downloadProjectDoc, safeFile } = await import("@/lib/docs/export");
      const money = (n: number) => `${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(n)} €`;
      const dmy = (s?: string) => (s ? new Date(`${s.slice(0, 10)}T12:00:00`).toLocaleDateString("es-ES") : "—");
      const masked = (v?: string) => (v ? `••••${v.slice(-3)}` : "—");
      const number = member.crewNumber ? `CRW-${String(member.crewNumber).padStart(4, "0")}` : "CRW";
      const contract: [string, string][] = [["Alta", dmy(member.startDate)], ["Baja aprox.", dmy(member.endDateApprox)]];
      if (member.contractReason) contract.push(["Motivo de contratación", member.contractReason]);
      if (member.salaryAmount) contract.push(["Salario bruto", `${money(member.salaryAmount)} / ${member.salaryType === "weekly" ? "semana" : "mes"}`]);
      if (member.salaryPerSession) contract.push(["Salario por sesión", `${money(member.salaryPerSession)}${member.sessions ? ` · ${member.sessions} sesiones` : ""}`]);
      contract.push(["Retención IRPF", member.irpfRate ? `${member.irpfRate} %` : "—"], ["Régimen", member.regime || "—"]);
      await downloadProjectDoc({
        db, projectId, user: userName,
        fileName: `${number} · ${safeFile(member.name)}.pdf`,
        spec: {
          docLabel: "Ficha de crew", docType: "crew", number,
          status: { label: member.status === "inactive" ? "Baja" : member.status === "pending" ? "Pendiente de alta" : "Activo", tone: member.status === "active" ? "ok" : "warn" },
          meta: [["Puesto", member.role || "—"], ["Departamento", member.department || "—"], ["Alta", dmy(member.startDate)], ["Baja aprox.", dmy(member.endDateApprox)]],
          party: { title: "Persona", name: member.name, lines: [member.artisticName && member.artisticName !== member.name ? `«${member.artisticName}»` : "", member.company || ""].filter(Boolean) },
          extraSections: [
            { title: "Contacto", rows: [["Email", member.email || "—"], ["Teléfono", member.phone || "—"], ["Domicilio", [member.address, [member.postalCode, member.municipality].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "—"]] },
            { title: "Datos personales", rows: [["DNI / NIE", masked(member.dni)], ["Nº Seguridad Social", masked(member.socialSecurityNumber)], ["Fecha de nacimiento", dmy(member.birthDate)], ["Lugar de nacimiento", member.birthPlace || "—"], ["Nacionalidad", member.nationality || "—"]] },
            { title: "Contrato y remuneración", rows: contract },
          ],
          notes: member.notes || undefined,
        },
      });
    } catch (e) { console.error(e); toast.error("No se pudo generar el PDF"); }
    finally { setExportingPdf(false); }
  };

  // ── Acreditación con QR ──────────────────────────────────────────────────────
  const [accrBusy, setAccrBusy] = useState(false);
  const downloadAccreditation = async (reissue: boolean) => {
    if (!member) return;
    setAccrBusy(true);
    try {
      const { accreditationsPdf, reissueAccreditation, savePdf } = await import("@/lib/team/accreditation");
      const proj = await getDoc(doc(db, "projects", projectId)).catch(() => null);
      const person = {
        id: member.id, name: member.artisticName?.trim() || member.name, role: member.role, department: member.department,
        crewNumber: member.crewNumber, startDate: member.startDate, endDate: member.endDateApprox,
        photoUrl: (member.documents as Record<string, string> | undefined)?.photoAccreditation || member.photoUrl || undefined,
        accreditation: member.accreditation || null,
      };
      if (reissue) await reissueAccreditation(projectId, person, userName);
      const pdf = await accreditationsPdf({ projectId, projectName: proj?.data()?.name || "Proyecto", coverUrl: proj?.data()?.coverUrl || null, people: [person], user: userName });
      setMember({ ...member, accreditation: person.accreditation });
      savePdf(pdf, `Acreditación · ${member.name}.pdf`);
      if (reissue) toast.success("QR reemitido: el anterior ya no vale");
    } catch (e) { console.error(e); toast.error("No se pudo generar la acreditación"); }
    finally { setAccrBusy(false); }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(formUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2500);
    } catch { /* fallback silencioso */ }
  };

  // ── Helpers ───────────────────────────────────────────────────────────────────
  const fmt = (d?: string) => {
    if (!d) return "—";
    try { return new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(d)); }
    catch { return d; }
  };

  const fmtShort = (d: string) => {
    try { return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" }).format(new Date(d.slice(0, 10) + "T12:00:00")).replace(".", ""); }
    catch { return d; }
  };

  const fmtTs = (d?: Date) => {
    if (!d) return "—";
    return new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
  };

  const completeness = (() => {
    if (!member) return 0;
    const fields = [member.phone, member.email, member.address, member.dni,
      member.socialSecurityNumber, member.birthDate, member.nationality, member.bankAccount];
    const filled = fields.filter((f) => f !== undefined && f !== "" && f !== null).length;
    return Math.round((filled / fields.length) * 100);
  })();

  const docsUploaded = member ? REQUIRED_DOCS.filter((d) => member.documents?.[d.key]).length : 0;
  const todayISO = (() => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; })();
  const expiry = member ? expiryIssues(member, todayISO, certMonths) : [];

  // ─────────────────────────────────────────────────────────────────────────────
  if (loading || userLoading) {
    return (
      <div className={`min-h-screen bg-white flex items-center justify-center ${inter.className}`}>
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-slate-700" />
      </div>
    );
  }
  if (!member) return null;

  const sc     = CREW_SECTIONS[member.section];
  const stConf = STATUS_MAP[member.status] || STATUS_MAP.active;
  const isEdit = (s: string) => editingSection === s;

  const isTechnical   = member.section === "technical";
  const isCastOrSpec  = member.section === "cast" || member.section === "specialists";

  return (
    <Page>
      <PageHeader
        title={
          <span className="flex min-w-0 items-center gap-3">
            <Link href={`/project/${projectId}/team/crew`} className="flex-shrink-0 text-slate-400 transition-colors hover:text-slate-900">Crew</Link>
            <span className="flex-shrink-0 text-slate-300">/</span>
            <span className="relative flex-shrink-0">
              <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-md bg-slate-100 text-sm font-semibold text-slate-500">
                {member.photoUrl ? <img src={member.photoUrl} alt="" className="h-full w-full object-cover" /> : member.name.charAt(0).toUpperCase()}
              </span>
              <button onClick={() => photoInputRef.current?.click()} disabled={uploadingPhoto} aria-label="Cambiar foto" title="Cambiar foto"
                className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded border border-slate-200 bg-white text-slate-500 hover:text-slate-900 disabled:opacity-50">
                {uploadingPhoto ? <RefreshCw size={10} className="animate-spin" /> : <Camera size={10} />}
              </button>
              <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
            </span>
            <span className="truncate">{member.name}</span>
            {member.crewNumber && <span className="flex-shrink-0 font-mono text-xs font-normal text-slate-400">{member.crewNumber}</span>}
          </span>
        }
        actions={<>
          <Menu trigger={(toggle) => (
            <button onClick={toggle}
              className={`flex h-9 flex-shrink-0 items-center gap-2 whitespace-nowrap rounded-md border px-3 text-[13px] font-medium ${stConf.bg} ${stConf.text} border-slate-200`}>
              <span className={`h-1.5 w-1.5 rounded-full ${stConf.dot}`} />{stConf.label}<ChevronDown size={13} className="opacity-60" />
            </button>
          )}>
            {(close) => (Object.entries(STATUS_MAP) as [CrewMember["status"], typeof STATUS_MAP.active][]).map(([key, conf]) => (
              <MenuItem key={key} onClick={() => { close(); void handleStatusChange(key); }}>
                <span className={`h-1.5 w-1.5 rounded-full ${conf.dot}`} />{conf.label}{member.status === key && <Check size={12} className="ml-auto" />}
              </MenuItem>
            ))}
          </Menu>
          <Menu trigger={(toggle) => <IconButton label="Más acciones" onClick={toggle}><MoreHorizontal size={16} /></IconButton>}>
            {(close) => <>
              <MenuItem onClick={() => { close(); void downloadPdf(); }}><Download size={14} />{exportingPdf ? "Generando ficha…" : "Ficha PDF"}</MenuItem>
              <MenuItem onClick={() => { close(); if (member.status !== "inactive") void downloadAccreditation(false); }}><QrCode size={14} />{accrBusy ? "Generando…" : "Acreditación con QR"}</MenuItem>
              {member.accreditation?.token && member.status !== "inactive" && (
                <MenuItem onClick={async () => { close(); if (await confirmDialog({ title: "Reemitir acreditación", message: "El QR actual dejará de valer. Úsalo si la tarjeta se ha perdido.", confirmLabel: "Reemitir" })) void downloadAccreditation(true); }}>
                  <RefreshCw size={14} />Reemitir QR
                </MenuItem>
              )}
              {(member.approvalStatus === "draft" || member.approvalStatus === "rejected") && (
                <><MenuSeparator /><MenuItem onClick={() => { close(); void submitForApproval(); }}><Send size={14} />Enviar para aprobación</MenuItem></>
              )}
            </>}
          </Menu>
          <Button variant="primary" onClick={() => setShowFormModal(true)} disabled={!member.email}>
            {formSent ? <MailCheck size={14} /> : <Send size={14} />}
            <span className="whitespace-nowrap">{formSent ? "Enviado" : member.formSentAt ? "Reenviar ficha" : "Enviar ficha de alta"}</span>
          </Button>
        </>}
      />

      {/* Resumen */}
      <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-slate-500">
        <span className="font-medium text-slate-900">{member.role || "Sin cargo"}</span>
        {member.department && <><span className="text-slate-300">·</span><span>{member.department}</span></>}
        <span className="text-slate-300">·</span><span>{sc.label}</span>
        {member.section === "cast" && member.character && <><span className="text-slate-300">·</span><span>{member.character}</span></>}
        {member.artisticName && <><span className="text-slate-300">·</span><span>«{member.artisticName}»</span></>}
        {member.company && <><span className="text-slate-300">·</span><span>{member.company}</span></>}
        {member.approvalStatus && (() => { const cfg = APPROVAL_CONFIG[member.approvalStatus]; return (
          <span className={`ml-1 inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ${cfg.bg} ${cfg.text}`}><span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />{cfg.label}</span>
        ); })()}
      </div>

      <div className="mt-5 grid grid-cols-2 overflow-hidden rounded-lg border border-slate-200 lg:grid-cols-4">
        {(() => {
          const left = member.endDateApprox ? Math.round((new Date(member.endDateApprox + "T00:00:00").getTime() - new Date(new Date().toDateString()).getTime()) / 86400000) : null;
          const pay = isTechnical
            ? (member.salaryAmount ? [fmtCurrency(member.salaryAmount), member.salaryType === "weekly" ? "a la semana" : "al mes"] : ["—", "Sin salario"])
            : (member.salaryPerSession ? [fmtCurrency(member.salaryPerSession), `por sesión${member.sessions ? ` · ${member.sessions} sesiones` : ""}`] : ["—", "Sin salario"]);
          const cells: { label: string; value: React.ReactNode; note: React.ReactNode; warn?: boolean }[] = [
            { label: "Contrato", value: <span className="tabular-nums">{member.startDate ? fmtShort(member.startDate) : "—"} → {member.endDateApprox ? fmtShort(member.endDateApprox) : "—"}</span>,
              note: left === null ? "Sin fecha de baja" : left < 0 ? `Terminó hace ${-left} días` : left === 0 ? "Termina hoy" : `Quedan ${left} días`, warn: left !== null && left >= 0 && left <= 14 },
            { label: "Remuneración", value: <span className="tabular-nums">{pay[0]}</span>, note: pay[1] },
            { label: "Documentos", value: <span className="tabular-nums">{docsUploaded} de {REQUIRED_DOCS.length}</span>,
              note: expiry[0] ? <span className={expiry[0].kind === "expired" ? "text-red-600" : ""}>{expiryText(expiry[0])}</span> : docsUploaded >= REQUIRED_DOCS.length ? "Completos" : `Faltan ${REQUIRED_DOCS.length - docsUploaded}`,
              warn: docsUploaded < REQUIRED_DOCS.length || expiry.length > 0 },
            { label: "Ficha", value: <span className="tabular-nums">{completeness} %</span>,
              note: member.formSentAt ? `Enviada el ${fmtTs(member.formSentAt)}` : "Sin enviar", warn: completeness < 100 && !member.formSentAt },
          ];
          return cells.map((c, i) => (
            <div key={c.label} className={`min-w-0 px-4 py-3 ${i % 2 ? "border-l border-slate-200" : ""} ${i >= 2 ? "border-t border-slate-200 lg:border-t-0" : ""} ${i === 2 ? "lg:border-l" : ""}`}>
              <p className="text-xs text-slate-500">{c.label}</p>
              <p className="mt-1 truncate text-[15px] font-semibold text-slate-900">{c.value}</p>
              <p className={`mt-0.5 truncate text-xs ${c.warn ? "text-amber-700" : "text-slate-400"}`}>{c.note}</p>
              {c.label === "Ficha" && (
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-slate-900 transition-all" style={{ width: `${completeness}%` }} />
                </div>
              )}
            </div>
          ));
        })()}
      </div>

      {/* ── Contenido ─────────────────────────────────────────────────────── */}
      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard title="Contacto" editing={isEdit("contact")} onEdit={() => startEdit("contact")}>
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-3">
              <Field label="Email"    value={get("email")}   editing={isEdit("contact")} onChange={(v) => setField("email", v)}   placeholder="correo@ejemplo.com" />
              <Field label="Teléfono" value={get("phone")}   editing={isEdit("contact")} onChange={(v) => setField("phone", v)}   placeholder="+34 600 000 000" />
              <Field label="Domicilio" value={get("address")} editing={isEdit("contact")} onChange={(v) => setField("address", v)} placeholder="Calle, número, piso" />
              <Field label="Municipio"     value={get("municipality")} editing={isEdit("contact")} onChange={(v) => setField("municipality", v)} placeholder="Ciudad" />
              <Field label="Código postal" value={get("postalCode")}   editing={isEdit("contact")} onChange={(v) => setField("postalCode", v)}   placeholder="28001" />
            </div>
            {isEdit("contact") && <div className="mt-4 border-t border-slate-100 pt-4"><EditActions saving={saving} onSave={saveEdit} onCancel={cancelEdit} /></div>}
          </SectionCard>

          <SectionCard title="Datos personales" editing={isEdit("personal")} onEdit={() => startEdit("personal")}>
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-3">
              <Field label="DNI / NIE"           value={get("dni")}                  editing={isEdit("personal")} onChange={(v) => setField("dni", v)}                  placeholder="00000000X"            sensitive />
              <Field label="Nº Seguridad Social"  value={get("socialSecurityNumber")} editing={isEdit("personal")} onChange={(v) => setField("socialSecurityNumber", v)} placeholder="00 000000000 00"      sensitive />
              <Field label="Fecha de nacimiento"  value={isEdit("personal") ? get("birthDate") : (get("birthDate") ? fmt(get("birthDate")) : "")} editing={isEdit("personal")} type="date" onChange={(v) => setField("birthDate", v)} />
              <Field label="Lugar de nacimiento"  value={get("birthPlace")}           editing={isEdit("personal")} onChange={(v) => setField("birthPlace", v)}           placeholder="Ciudad, país" />
              <Field label="Nacionalidad"         value={get("nationality")}          editing={isEdit("personal")} onChange={(v) => setField("nationality", v)}           placeholder="Española" />
            </div>
            {isEdit("personal") && <div className="mt-4 border-t border-slate-100 pt-4"><EditActions saving={saving} onSave={saveEdit} onCancel={cancelEdit} /></div>}
          </SectionCard>

          <SectionCard title="Contrato y remuneración" editing={isEdit("contract")} onEdit={() => startEdit("contract")}>
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-3">
              <Field label="Fecha de alta"   value={isEdit("contract") ? get("startDate") : (get("startDate") ? fmt(get("startDate")) : "")}         editing={isEdit("contract")} type="date" onChange={(v) => setField("startDate", v)} />
              <Field label="Baja aproximada" value={isEdit("contract") ? get("endDateApprox") : (get("endDateApprox") ? fmt(get("endDateApprox")) : "")} editing={isEdit("contract")} type="date" onChange={(v) => setField("endDateApprox", v)} />
              <Field label="Motivo de contratación" value={get("contractReason")} editing={isEdit("contract")} onChange={(v) => setField("contractReason", v)} placeholder="Largometraje, serie…" />

              {isTechnical && (isEdit("contract") ? (
                <>
                  <div>
                    <p className="mb-1 text-xs text-slate-500">Periodicidad</p>
                    <div className="grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-0.5">
                      {(["weekly", "monthly"] as const).map((t) => (
                        <button key={t} type="button" onClick={() => setField("salaryType", t)}
                          className={`rounded px-2 py-1 text-xs font-medium ${get("salaryType") === t ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>
                          {t === "weekly" ? "Semanal" : "Mensual"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Field label={`Salario bruto ${get("salaryType") === "weekly" ? "semanal" : "mensual"} (€)`} value={get("salaryAmount") ?? ""} editing type="number"
                    onChange={(v) => setField("salaryAmount", v ? Number(v) : undefined)} placeholder="0,00" />
                </>
              ) : (
                <>
                  <Field label="Periodicidad" value={member.salaryType === "weekly" ? "Semanal" : "Mensual"} editing={false} />
                  <Field label={`Salario bruto ${member.salaryType === "weekly" ? "semanal" : "mensual"}`} value={member.salaryAmount !== undefined ? fmtCurrency(member.salaryAmount) : ""} editing={false} />
                </>
              ))}
              {isCastOrSpec && (
                <>
                  <Field label="Nº de sesiones"        value={get("sessions")}         editing={isEdit("contract")} type="number" onChange={(v) => setField("sessions", Number(v))}         placeholder="0" />
                  <Field label="Salario por sesión (€)" value={get("salaryPerSession")} editing={isEdit("contract")} type="number" onChange={(v) => setField("salaryPerSession", Number(v))} placeholder="0,00" />
                </>
              )}
              <Field label="Retención IRPF (%)" value={get("irpfRate")}    editing={isEdit("contract")} type="number" onChange={(v) => setField("irpfRate", Number(v))} placeholder="15" />
              <Field label="Régimen"            value={get("regime")}      editing={isEdit("contract")} onChange={(v) => setField("regime", v)} placeholder="General, autónomo…" />
              <Field label="Cuenta bancaria"    value={get("bankAccount")} editing={isEdit("contract")} onChange={(v) => setField("bankAccount", v)} placeholder="ES00 0000 0000 0000 0000 0000" sensitive span={2} />
            </div>
            {isEdit("contract") && <div className="mt-4 border-t border-slate-100 pt-4"><EditActions saving={saving} onSave={saveEdit} onCancel={cancelEdit} /></div>}
          </SectionCard>
        </div>

        {/* Lateral */}
        <div className="grid min-w-0 gap-6 lg:grid-cols-2 xl:grid-cols-1">
          <SectionCard title="Documentos" editing={false} action={<span className="text-xs tabular-nums text-slate-400">{docsUploaded} de {REQUIRED_DOCS.length}</span>} flush>
            <ul className="divide-y divide-slate-100">
              {[...REQUIRED_DOCS, ...OPTIONAL_DOCS.filter((o) => o.key !== "cv" || member.documents?.cv)].map((docDef) => {
                const url = member.documents?.[docDef.key];
                const uploading = uploadingDoc === docDef.key;
                return (
                  <li key={docDef.key} className="group flex items-center gap-2.5 px-4 py-2">
                    <span className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full ${url ? "bg-slate-900 text-white" : "border border-slate-300"}`}>{url && <Check size={10} strokeWidth={3} />}</span>
                    {url
                      ? <a href={url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-[13px] text-slate-900 hover:underline">{docDef.label}</a>
                      : <span className="min-w-0 flex-1 truncate text-[13px] text-slate-500">{docDef.label}</span>}
                    <button onClick={() => triggerDocUpload(docDef.key)} disabled={uploading}
                      className={`flex-shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-xs disabled:opacity-50 ${url ? "text-slate-400 opacity-0 hover:text-slate-900 group-hover:opacity-100 focus:opacity-100" : "font-medium text-slate-700 hover:bg-slate-100"}`}>
                      {uploading ? "Subiendo…" : url ? "Cambiar" : "Subir"}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="border-t border-slate-200 bg-[#FAFAFA] px-4 py-2.5">
              <p className="mb-1.5 text-xs text-slate-500">Caducidad</p>
              {[...EXPIRING_DOCS.map((d) => ({ ...d, hint: "" })), { ...CERT, label: "Delitos sexuales", hint: member[CERT.key] ? `Fecha de expedición · vale hasta ${fmt(certValidUntil(member[CERT.key]!, certMonths))}` : `Fecha de expedición · vale ${certMonths} ${certMonths === 1 ? "mes" : "meses"}` }].map((d) => {
                const issue = expiry.find((i) => i.key === d.key);
                return (
                  <div key={d.key}>
                  <div className="flex items-center gap-2 py-1">
                    <span className="min-w-0 flex-1 truncate text-[13px] text-slate-700">{d.label}</span>
                    <input type="date" value={member[d.key] || ""} aria-label={`Caducidad ${d.label}`}
                      onChange={(e) => void saveExpiry(d.key, e.target.value)}
                      className={`h-7 w-[132px] rounded-md border bg-white px-2 text-xs tabular-nums focus:border-slate-400 focus:outline-none ${issue ? (issue.kind === "expired" ? "border-red-300 text-red-700" : "border-amber-300 text-amber-800") : "border-slate-200 text-slate-700"}`} />
                  </div>
                  {d.hint && <p className="-mt-0.5 pb-1 text-[11px] text-slate-400">{d.hint}</p>}
                  </div>
                );
              })}
              {expiry.map((i) => (
                <p key={i.key} className={`mt-1 text-xs ${i.kind === "expired" ? "text-red-600" : "text-amber-700"}`}>{expiryText(i)}</p>
              ))}
            </div>
            <input ref={docInputRef} type="file" className="hidden" onChange={handleDocUpload} />
          </SectionCard>

          <div className="flex min-w-0 flex-col gap-6">
            <SectionCard title="Notas" editing={isEdit("notes")} onEdit={() => startEdit("notes")}>
              {isEdit("notes") ? (
                <div className="space-y-3">
                  <textarea value={get("notes") || ""} onChange={(e) => setField("notes", e.target.value)} rows={4} placeholder="Observaciones…"
                    className="w-full resize-none rounded-md border border-slate-200 px-2.5 py-1.5 text-[13px] focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/5" />
                  <EditActions saving={saving} onSave={saveEdit} onCancel={cancelEdit} />
                </div>
              ) : member.notes
                ? <p className="whitespace-pre-line text-[13px] leading-relaxed text-slate-600">{member.notes}</p>
                : <p className="text-[13px] text-slate-400">Sin notas</p>}
            </SectionCard>

            <div className="space-y-1 text-xs text-slate-400">
              {member.email && <a href={`mailto:${member.email}`} className="flex items-center gap-2 hover:text-slate-900"><Mail size={12} />{member.email}</a>}
              {member.phone && <a href={`tel:${member.phone}`} className="flex items-center gap-2 tabular-nums hover:text-slate-900"><Phone size={12} />{member.phone}</a>}
              <p className="pt-2">Alta creada por {member.createdByName || "—"} · {fmtTs(member.createdAt)}</p>
            </div>
          </div>
        </div>
      </div>

      {/* ── Send form modal ─────────────────────────────────────────────────── */}
      <Modal open={showFormModal} onClose={() => setShowFormModal(false)}
        title={member.formSentAt ? "Reenviar formulario" : "Enviar formulario de alta"}
        subtitle="Formulario para que el miembro complete sus datos"
        footer={<><Button variant="ghost" onClick={() => setShowFormModal(false)}>Cancelar</Button>
          <Button variant="primary" onClick={handleSendForm} disabled={sendingForm || !member.email}>
            {sendingForm ? <><RefreshCw size={14} className="animate-spin" />Enviando…</> : <><Send size={14} />{member.formSentAt ? "Reenviar" : "Enviar"}</>}
          </Button></>}>
            <div className="space-y-4">
              <div className="bg-slate-50 rounded-md p-4 space-y-2">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="text-slate-500">Destinatario</span>
                  <span className="font-medium text-slate-900">{member.name}</span>
                </div>
                <div className="flex items-center justify-between text-[13px]">
                  <span className="text-slate-500">Email</span>
                  <span className="font-mono text-slate-700 text-xs">{member.email}</span>
                </div>
                {member.formSentAt && (
                  <div className="flex items-center justify-between text-[13px] pt-2 border-t border-slate-200">
                    <span className="text-slate-500">Último envío</span>
                    <span className="text-xs text-slate-500">{fmtTs(member.formSentAt)}</span>
                  </div>
                )}
              </div>

              <p className="text-xs text-slate-500">
                Se enviará un enlace a <span className="font-semibold text-slate-700">{member.email}</span> para que el miembro complete su ficha: datos personales, DNI, cuenta bancaria y demás información de alta.
              </p>

              {/* Enlace copiable */}
              <div>
                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Enlace del formulario</p>
                <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-md px-3 py-2.5">
                  <LinkIcon size={13} className="text-slate-400 flex-shrink-0" />
                  <span className="text-xs text-slate-600 font-mono flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
                    {formUrl}
                  </span>
                  <button onClick={handleCopyLink}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors flex-shrink-0 border"
                    style={linkCopied
                      ? { backgroundColor: "rgba(15,23,42,0.08)", borderColor: "rgba(15,23,42,0.3)", color: "#0F172A" }
                      : { borderColor: "#e2e8f0", color: "#64748b" }}>
                    {linkCopied ? <><Check size={11} />Copiado</> : <><ClipboardCopy size={11} />Copiar</>}
                  </button>
                </div>
              </div>
            </div>
      </Modal>
    </Page>
  );
}
