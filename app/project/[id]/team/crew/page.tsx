"use client";
import { toast as toastX } from "@/lib/toast";

// ─── Framework ────────────────────────────────────────────────────────────────
import { Fragment, useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { inter } from "@/lib/fonts";
import { Button, Checkbox, EmptyState, IconButton, buttonClass, Menu, MenuItem, MenuSeparator, Modal, Page, PageHeader, Segmented, Select } from "@/components/ds";
import SearchBar, { type SearchField } from "@/components/SearchBar";
import { matchWords, norm } from "@/lib/search";
import { nextDocNumber } from "@/lib/docCounter";

// ─── Firebase ────────────────────────────────────────────────────────────────
import { auth, db } from "@/lib/firebase";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDoc,
  orderBy,
  query,
  Timestamp,
  updateDoc,
  setDoc,
  writeBatch,
} from "firebase/firestore";

// ─── Icons ───────────────────────────────────────────────────────────────────
import {
  Check,
  ChevronDown,
  ClipboardCopy,
  ExternalLink,
  FileDown,
  Filter,
  Link2,
  MailPlus,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Search,
  Send,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  X,
} from "lucide-react";

// ─── Internal ────────────────────────────────────────────────────────────────
import { useUser } from "@/contexts/UserContext";
import { syncPendingOnboarding } from "@/lib/team/onboardingSync";
import { DEFAULT_CERT_MONTHS, expiryIssues as expiryIssuesFor, expiryText } from "@/lib/team/docExpiry";

// ─── Constants ───────────────────────────────────────────────────────────────

const CREW_SECTIONS = {
  technical:   { key: "technical",   label: "Equipo técnico", bgColor: "bg-sky-50",    textColor: "text-sky-700",    borderColor: "border-sky-200"    },
  cast:        { key: "cast",        label: "Cast",           bgColor: "bg-[#F7F7F8]", textColor: "text-slate-900", borderColor: "border-slate-200" },
  specialists: { key: "specialists", label: "Especialistas",  bgColor: "bg-amber-50",  textColor: "text-amber-700",  borderColor: "border-amber-200"  },
} as const;

type CrewSection = keyof typeof CREW_SECTIONS;

const DEPARTMENTS_TECHNICAL = [
  "Producción Ejecutiva", "Legal", "Guion", "Dirección", "Producción",
  "Localizaciones", "Fotografía", "Arte", "Vestuario", "Maquillaje & Peluquería",
  "Sonido", "Eléctricos & Maquinistas", "Transportes", "Transportes Pesados",
  "VFX", "SFX", "Montaje", "Postproducción",
];

const DEPARTMENTS_SPECIALISTS = [
  "Especialistas de Acción", "Dobles", "Coordinación de Especialistas",
  "Pirotecnia", "Conducción Especializada",
];

const STATUS_OPTIONS = [
  { value: "all",      label: "Todos los estados" },
  { value: "active",   label: "Activo"            },
  { value: "inactive", label: "Inactivo"          },
  { value: "pending",  label: "Pendiente"         },
];

const STATUS_MEMBER_OPTIONS = [
  { value: "active",   label: "Activo"    },
  { value: "pending",  label: "Pendiente" },
  { value: "inactive", label: "Inactivo"  },
];

type CrewSearchField = "all" | "name" | "role" | "department" | "contact" | "character";
const CREW_FIELDS: SearchField<CrewSearchField>[] = [
  { value: "all",        label: "Buscar en todo",   placeholder: "Nombre, cargo, dpto., teléfono…" },
  { value: "name",       label: "Nombre",           placeholder: "Nombre o nombre artístico" },
  { value: "role",       label: "Cargo",            placeholder: "Ej. ayudante de cámara" },
  { value: "department", label: "Departamento",     placeholder: "Ej. arte" },
  { value: "contact",    label: "Teléfono o email", placeholder: "600… o @", mono: true },
  { value: "character",  label: "Personaje",        placeholder: "Personaje (cast)" },
];
// Documentos de la ficha (ver crew/[memberId]: REQUIRED_DOCS)
const REQUIRED_DOC_KEYS = ["photoAccreditation", "dniFront", "dniBack", "drivingFront", "drivingBack", "bankCertificate"] as const;
const REQUIRED_DOC_COUNT = REQUIRED_DOC_KEYS.length;
const DOC_LABELS = ["Foto acreditación", "DNI anverso", "DNI reverso", "Carné de conducir anverso", "Carné de conducir reverso", "Certificado de titularidad bancaria"];
// Meses de validez del certificado de delitos sexuales (configuración del equipo)
let certMonthsCfg = DEFAULT_CERT_MONTHS;
const expiryIssues = (m: Parameters<typeof expiryIssuesFor>[0], today: string) => expiryIssuesFor(m, today, certMonthsCfg);
const todayStr = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
const docsUploaded = (docs?: Record<string, unknown>) => REQUIRED_DOC_KEYS.filter((k) => docs?.[k]).length;

// ─── Types ───────────────────────────────────────────────────────────────────

interface CrewMember {
  id: string;
  crewNumber: string;       // e.g. "0001"
  accreditation?: { token: string } | null;
  section: CrewSection;
  firstName: string;
  lastName1: string;
  lastName2?: string;
  artisticName?: string;
  role: string;
  department: string;
  company?: string;
  status: "active" | "inactive" | "pending";
  phone?: string;
  email?: string;
  // Cast & Especialistas
  character?: string;
  sessions?: number;
  salaryPerSession?: number;
  // Técnicos
  salaryType?: "weekly" | "monthly"; // semanal o mensual
  salaryAmount?: number;             // importe bruto
  // Común (ficha detalle)
  grossSalary?: number;
  irpfRate?: number;
  regime?: string;
  startDate?: string;
  endDateApprox?: string;
  contractReason?: string;
  notes?: string;
  documents?: Record<string, string>;
  photoUrl?: string;
  dniExpiry?: string;
  drivingExpiry?: string;
  sexOffencesIssued?: string;
  formSentAt?: Date;
  approvalStatus?: string;
  createdAt: Date;
  createdBy: string;
  createdByName: string;
}

type FormData = Omit<CrewMember, "id" | "crewNumber" | "createdAt" | "createdBy" | "createdByName" | "photoUrl" | "formSentAt" | "approvalStatus">;

const EMPTY_FORM: FormData = {
  section: "technical", firstName: "", lastName1: "", lastName2: "",
  artisticName: "", role: "", department: "", company: "", status: "active",
  phone: "", email: "", character: "",
  salaryType: "monthly", regime: "",
  startDate: "", endDateApprox: "", contractReason: "", notes: "",
};

// ─── CustomSelect ─────────────────────────────────────────────────────────────

function CustomSelect({
  value, onChange, options, placeholder = "Seleccionar",
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const toggle = () => {
    if (!open && ref.current) {
      const rect = ref.current.getBoundingClientRect();
      setPos({ top: rect.bottom + 4, left: rect.left, width: rect.width });
    }
    setOpen(!open);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={toggle}
        className="w-full flex items-center justify-between px-3 py-1.5 border border-slate-200 rounded-md text-[13px] bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 hover:border-slate-300 transition-colors"
      >
        <span className={selected ? "text-slate-900" : "text-slate-400"}>
          {selected?.label || placeholder}
        </span>
        <ChevronDown size={14} className={`text-slate-400 transition-transform flex-shrink-0 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && pos && typeof document !== "undefined" && createPortal(
        <div
          data-floating-layer=""
          className="fixed z-[200] bg-white border border-slate-200 rounded-md shadow-xl overflow-hidden max-h-52 overflow-y-auto"
          style={{ top: pos.top, left: pos.left, width: pos.width }}
        >
          {options.map((o) => (
            <button
              key={o.value} type="button"
              onMouseDown={() => { onChange(o.value); setOpen(false); }}
              className={`w-full text-left px-4 py-1.5 text-[13px] flex items-center justify-between transition-colors ${
                value === o.value ? "bg-[#F4F4F5] text-slate-900 font-medium" : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              {o.label}
              {value === o.value && <Check size={13} className="text-slate-900" />}
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}

// ─── DepartmentSelect (autocomplete) ─────────────────────────────────────────

function DepartmentSelect({
  value, onChange, options, placeholder = "Seleccionar departamento",
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(value);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const filtered = q ? options.filter((o) => o.toLowerCase().includes(q.toLowerCase())) : options;

  useEffect(() => { setQ(value); }, [value]);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        if (q && !options.includes(q)) onChange(q);
      }
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [q, options, onChange]);

  const openDropdown = () => {
    if (ref.current) {
      const rect = ref.current.getBoundingClientRect();
      setPos({ top: rect.bottom + 4, left: rect.left, width: rect.width });
    }
    setOpen(true);
  };

  return (
    <div className="relative" ref={ref}>
      <input
        type="text" value={q} placeholder={placeholder}
        onFocus={openDropdown}
        onChange={(e) => { setQ(e.target.value); onChange(e.target.value); openDropdown(); }}
        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5 pr-8 bg-white"
      />
      <ChevronDown size={14} className={`absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none transition-transform ${open ? "rotate-180" : ""}`} />
      {open && filtered.length > 0 && pos && typeof document !== "undefined" && createPortal(
        <div
          data-floating-layer=""
          className="fixed z-[200] bg-white border border-slate-200 rounded-md shadow-xl overflow-hidden max-h-52 overflow-y-auto"
          style={{ top: pos.top, left: pos.left, width: pos.width }}
        >
          {filtered.map((opt) => (
            <button
              key={opt} type="button"
              onMouseDown={() => { onChange(opt); setQ(opt); setOpen(false); }}
              className={`w-full text-left px-4 py-1.5 text-[13px] flex items-center justify-between transition-colors ${
                value === opt ? "bg-[#F4F4F5] text-slate-900 font-medium" : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              {opt}
              {value === opt && <Check size={13} className="text-slate-900" />}
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}

// ─── SalarySection (colapsable, solo técnicos) ───────────────────────────────

function SalarySection({
  formData,
  setFormData,
}: {
  formData: FormData;
  setFormData: (d: FormData) => void;
}) {
  const [open, setOpen] = useState(!!(formData.salaryAmount));

  return (
    <div className="border border-slate-200 rounded-md overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-2 bg-slate-50 hover:bg-slate-100 transition-colors"
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Remuneración</span>
          {formData.salaryAmount && (
            <span className="text-xs font-medium text-slate-900 bg-[#F4F4F5] px-2 py-0.5 rounded-md">
              {new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2 }).format(formData.salaryAmount)} € /
              {formData.salaryType === "weekly" ? " sem." : " mes"}
            </span>
          )}
        </div>
        <ChevronDown size={14} className={`text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="p-4 space-y-3">
          {/* Tipo: semanal / mensual */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Periodicidad</label>
            <div className="grid grid-cols-2 gap-2">
              {([
                { value: "weekly",  label: "Semanal" },
                { value: "monthly", label: "Mensual" },
              ] as const).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFormData({ ...formData, salaryType: opt.value })}
                  className={`py-1.5 rounded-md border text-xs font-medium transition-all ${
                    formData.salaryType === opt.value
                      ? "border-slate-900 bg-[#F4F4F5] text-slate-900"
                      : "border-slate-200 text-slate-600 hover:border-slate-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Importe */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
              Salario bruto {formData.salaryType === "weekly" ? "semanal" : "mensual"} (€)
            </label>
            <input
              type="number" min={0}
              value={formData.salaryAmount ?? ""}
              onChange={(e) => setFormData({ ...formData, salaryAmount: e.target.value ? Number(e.target.value) : undefined })}
              placeholder="0.00"
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5"
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

/** Vista rápida: lo esencial de una persona sin salir de la lista. */
function CrewPeek({ member: m, name, position, paused, onClose, onMove, onOpen, onEdit, onSendForm, onToggleStatus }: {
  member: CrewMember; name: string; position: string; paused: boolean;
  onClose: () => void; onMove: (d: 1 | -1) => void; onOpen: () => void;
  onEdit: () => void; onSendForm: () => void; onToggleStatus: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (paused) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowDown" || e.key === "j") { e.preventDefault(); onMove(1); }
      else if (e.key === "ArrowUp" || e.key === "k") { e.preventDefault(); onMove(-1); }
      else if (e.key === "Enter") onOpen();
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (panel.current?.contains(t) || t.closest("[data-peek-row]") || t.closest("[role=menu]")) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, [paused, onClose, onMove, onOpen]);

  const day = (iso?: string) => {
    if (!iso) return "—";
    const d = new Date(iso + "T12:00:00");
    return isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" }).format(d).replace(".", "");
  };
  const t0 = new Date(); t0.setHours(12, 0, 0, 0);
  const diff = (iso?: string) => (iso ? Math.round((new Date(iso + "T12:00:00").getTime() - t0.getTime()) / 86400000) : null);
  const toStart = diff(m.startDate), toEnd = diff(m.endDateApprox);
  const span = m.startDate && m.endDateApprox ? Math.max(1, (diff(m.endDateApprox)! - diff(m.startDate)!)) : 0;
  const done = span ? Math.min(1, Math.max(0, -diff(m.startDate)! / span)) : 0;
  const contractNote = toStart !== null && toStart > 0 ? `Entra en ${toStart} ${toStart === 1 ? "día" : "días"}`
    : toEnd === null ? "Sin fecha de baja" : toEnd < 0 ? `Terminó hace ${-toEnd} días` : toEnd === 0 ? "Termina hoy" : `Quedan ${toEnd} días`;
  const money = (n?: number) => (n || n === 0 ? new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + " €" : "—");
  const pay = m.section === "technical"
    ? (m.salaryAmount ? `${money(m.salaryAmount)} ${m.salaryType === "weekly" ? "a la semana" : "al mes"}` : "—")
    : (m.salaryPerSession ? `${money(m.salaryPerSession)} por sesión${m.sessions ? ` · ${m.sessions} sesiones` : ""}` : "—");
  const docs = REQUIRED_DOC_KEYS.map((k, i) => ({ k, label: DOC_LABELS[i], url: m.documents?.[k] }));
  const nDocs = docs.filter((d) => d.url).length;
  const st = { active: ["Activo", "bg-emerald-500"], pending: ["Pendiente", "bg-amber-500"], inactive: ["Inactivo", "bg-slate-300"] }[m.status];
  const row = "grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-1.5 text-[13px]";

  return (
    <aside ref={panel} role="dialog" aria-label={`Vista rápida de ${name}`}
      className={`fixed bottom-0 right-0 top-0 z-50 flex w-full max-w-[400px] flex-col border-l border-slate-200 bg-white shadow-[-8px_0_24px_-12px_rgba(15,23,42,0.18)] ${inter.className}`}>
      <div className="flex h-12 flex-shrink-0 items-center gap-1 border-b border-slate-200 px-3">
        <IconButton label="Anterior (↑)" onClick={() => onMove(-1)}><ChevronDown size={15} className="rotate-180" /></IconButton>
        <IconButton label="Siguiente (↓)" onClick={() => onMove(1)}><ChevronDown size={15} /></IconButton>
        <span className="ml-1 text-xs tabular-nums text-slate-400">{position}</span>
        <div className="ml-auto flex items-center gap-1">
          <Button size="sm" onClick={onOpen}>Abrir ficha</Button>
          <IconButton label="Cerrar (Esc)" onClick={onClose}><X size={15} /></IconButton>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex items-start gap-3 px-5 pb-4 pt-5">
          <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center overflow-hidden rounded-md bg-slate-100 text-base font-semibold text-slate-500">
            {m.photoUrl ? <img src={m.photoUrl} alt="" className="h-full w-full object-cover" /> : name.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="flex items-baseline gap-2">
              <span className="truncate text-base font-semibold text-slate-900">{name}</span>
              <span className="flex-shrink-0 font-mono text-[11px] text-slate-400">{m.crewNumber}</span>
            </p>
            <p className="truncate text-[13px] text-slate-500">{[m.role, m.department].filter(Boolean).join(" · ") || "Sin cargo"}</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600"><span className={`h-1.5 w-1.5 rounded-full ${st[1]}`} />{st[0]}
              {m.section === "cast" && m.character && <span className="text-slate-400">· {m.character}</span>}
              {m.artisticName && <span className="truncate text-slate-400">· «{m.artisticName}»</span>}
            </p>
          </div>
        </div>

        <div className="flex gap-2 px-5 pb-4">
          {m.phone && <a href={`tel:${m.phone}`} className={buttonClass("secondary", "sm")}><Phone size={13} />Llamar</a>}
          {m.email && <a href={`mailto:${m.email}`} className={buttonClass("secondary", "sm")}>Email</a>}
          <Button size="sm" variant="ghost" onClick={onEdit}><Pencil size={13} />Editar</Button>
        </div>

        <section className="border-t border-slate-100 px-5 py-3">
          <p className="mb-1 text-xs font-medium text-slate-500">Contacto</p>
          <div className={row}><span className="text-slate-500">Teléfono</span><span className="truncate tabular-nums text-slate-900">{m.phone || "—"}</span></div>
          <div className={row}><span className="text-slate-500">Email</span><span className="truncate text-slate-900">{m.email || "—"}</span></div>
          {m.company && <div className={row}><span className="text-slate-500">Empresa</span><span className="truncate text-slate-900">{m.company}</span></div>}
        </section>

        <section className="border-t border-slate-100 px-5 py-3">
          <p className="mb-1 text-xs font-medium text-slate-500">Contrato</p>
          <div className={row}><span className="text-slate-500">Alta</span><span className="tabular-nums text-slate-900">{day(m.startDate)}</span></div>
          <div className={row}><span className="text-slate-500">Baja aprox.</span><span className="tabular-nums text-slate-900">{day(m.endDateApprox)}</span></div>
          <div className={row}><span className="text-slate-500">Salario</span><span className="truncate tabular-nums text-slate-900">{pay}</span></div>
          {span > 0 && (
            <div className="mt-2">
              <div className="relative h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className={`absolute inset-y-0 left-0 rounded-full ${toEnd !== null && toEnd >= 0 && toEnd <= 14 ? "bg-[#E2762D]" : "bg-slate-900"}`} style={{ width: `${done * 100}%` }} />
              </div>
              <p className={`mt-1 text-xs ${toEnd !== null && toEnd >= 0 && toEnd <= 14 ? "text-amber-700" : "text-slate-400"}`}>{contractNote}</p>
            </div>
          )}
        </section>

        <section className="border-t border-slate-100 px-5 py-3">
          <div className="mb-1 flex items-baseline justify-between">
            <p className="text-xs font-medium text-slate-500">Documentos</p>
            <span className={`text-xs tabular-nums ${nDocs < REQUIRED_DOC_COUNT ? "text-amber-700" : "text-slate-400"}`}>{nDocs} de {REQUIRED_DOC_COUNT}</span>
          </div>
          <ul>
            {docs.map((d) => (
              <li key={d.k} className="flex items-center gap-2.5 py-1 text-[13px]">
                <span className={`flex h-3.5 w-3.5 flex-shrink-0 items-center justify-center rounded-full ${d.url ? "bg-slate-900 text-white" : "border border-slate-300"}`}>{d.url && <Check size={9} strokeWidth={3} />}</span>
                {d.url ? <a href={d.url} target="_blank" rel="noopener noreferrer" className="truncate text-slate-900 hover:underline">{d.label}</a> : <span className="truncate text-slate-400">{d.label}</span>}
              </li>
            ))}
          </ul>
          {expiryIssues(m, todayStr()).map((i) => (
            <p key={i.key} className={`mt-1 text-xs ${i.kind === "expired" ? "text-red-600" : "text-amber-700"}`}>{expiryText(i)} · {day(i.date)}</p>
          ))}
        </section>

        <section className="border-t border-slate-100 px-5 py-3">
          <p className="mb-1 text-xs font-medium text-slate-500">Ficha de alta</p>
          <p className="text-[13px] text-slate-700">
            {m.approvalStatus === "pending_approval" ? "Pendiente de aprobación"
              : m.formSentAt ? `Enviada el ${new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" }).format(m.formSentAt).replace(".", "")}${m.status === "pending" ? ", sin completar" : ""}`
              : "Sin enviar"}
          </p>
        </section>

        {m.notes && (
          <section className="border-t border-slate-100 px-5 py-3">
            <p className="mb-1 text-xs font-medium text-slate-500">Notas</p>
            <p className="whitespace-pre-line text-[13px] leading-relaxed text-slate-700">{m.notes}</p>
          </section>
        )}
      </div>

      <div className="flex flex-shrink-0 items-center gap-2 border-t border-slate-200 px-4 py-3">
        <Button size="sm" variant="primary" onClick={onSendForm} disabled={!m.email}><Send size={13} />{m.formSentAt ? "Reenviar ficha" : "Enviar ficha de alta"}</Button>
        <Button size="sm" variant="ghost" onClick={onToggleStatus}>{m.status === "active" ? "Marcar inactivo" : "Marcar activo"}</Button>
      </div>
    </aside>
  );
}

/** Casilla de selección de fila (cuadrada, compacta). */
function PickBox({ checked, mixed, label, onClick }: { checked: boolean; mixed?: boolean; label: string; onClick?: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={mixed ? "mixed" : checked} aria-label={label} onClick={onClick}
      className={`flex h-4 w-4 items-center justify-center rounded-[3px] border transition-colors ${checked || mixed ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white hover:border-slate-500"}`}>
      {checked ? <Check size={11} strokeWidth={3} /> : mixed ? <span className="h-0.5 w-2 rounded bg-white" /> : null}
    </button>
  );
}

/** Filtro compacto: botón de ancho propio que abre una lista. */
function FilterMenu({ label, value, options, onChange }: {
  label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void;
}) {
  return (
    <Menu align="left" trigger={(toggle, open) => (
      <button type="button" onClick={toggle} aria-expanded={open}
        className={`flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-[13px] transition-colors ${value ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900"}`}>
        {label}{value && <span className="font-medium">: {value}</span>}
        <ChevronDown size={13} className="opacity-60" />
      </button>
    )}>
      {(close) => (
        <div className="max-h-72 overflow-y-auto">
          {options.map((o) => (
            <MenuItem key={o.value} onClick={() => { close(); onChange(o.value); }}>
              <span className="flex-1">{o.label}</span>
              {(o.value === "all" ? !value : o.label === value) && <Check size={12} />}
            </MenuItem>
          ))}
        </div>
      )}
    </Menu>
  );
}

export default function CrewPage() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string;
  const { user, isLoading: userLoading } = useUser();

  const [loading, setLoading]             = useState(true);
  const [crew, setCrew]                   = useState<CrewMember[]>([]);
  const [filteredCrew, setFilteredCrew]   = useState<CrewMember[]>([]);
  const [searchTerm, setSearchTerm]       = useState("");
  const [statusFilter, setStatusFilter]   = useState("all");
  const [sectionFilter, setSectionFilter] = useState<CrewSection | "all">("all");
  const [searchField, setSearchField]     = useState<CrewSearchField>("all");
  const [deptFilter, setDeptFilter]       = useState("all");
  const [docsFilter, setDocsFilter]       = useState<"all" | "missing" | "ending" | "starting" | "expiry">("all");
  const [peekId, setPeekId]               = useState<string | null>(null);
  const [grouped, setGrouped]             = useState(false);
  const [collapsed, setCollapsed]         = useState<Set<string>>(new Set());
  const [selected, setSelected]           = useState<Set<string>>(new Set());
  const lastPicked                        = useRef<string | null>(null);
  const [bulkSend, setBulkSend]           = useState<{ resend: boolean; progress: string | null } | null>(null);
  const [showStatusDropdown, setShowStatusDropdown] = useState(false);
  const [openMenuId, setOpenMenuId]       = useState<string | null>(null);
  const [menuPosition, setMenuPosition]   = useState<{ top: number; left: number } | null>(null);
  const [showModal, setShowModal]         = useState(false);
  const [editingMember, setEditingMember] = useState<CrewMember | null>(null);
  const [formData, setFormData]           = useState<FormData>(EMPTY_FORM);
  const [saving, setSaving]               = useState(false);
  const [sendingForm, setSendingForm]     = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string; message: string; confirmLabel?: string; danger?: boolean; onConfirm: () => void;
  } | null>(null);
  const [projectName, setProjectName]       = useState("");
  const [showCrewListModal, setShowCrewListModal] = useState(false);
  const [deptOrder, setDeptOrder]           = useState<string[]>([]);
  const [exportingPdf, setExportingPdf]     = useState(false);

  // Send form modal
  const [formTarget, setFormTarget]         = useState<CrewMember | null>(null);
  const [formMessage, setFormMessage]       = useState("");
  const [generatingForm, setGeneratingForm] = useState(false);
  const [generatedResult, setGeneratedResult] = useState<{ url: string; pin: string } | null>(null);
  const [copiedUrl, setCopiedUrl]           = useState(false);
  const [copiedPin, setCopiedPin]           = useState(false);

  const statusDropdownRef = useRef<HTMLDivElement>(null);
  const userId   = user?.uid  || "";
  const userName = user?.name || "Usuario";

  useEffect(() => { if (userId && id) loadData(); }, [userId, id]);

  // Filtro que llega desde el panel de coordinación (?f=pending|missing|ending|starting)
  const searchParams = useSearchParams();
  useEffect(() => {
    const f = searchParams?.get("f");
    if (f === "pending") setStatusFilter("pending");
    else if (f === "missing" || f === "ending" || f === "starting" || f === "expiry") setDocsFilter(f);
  }, [searchParams]);
  // Agrupar por departamento: preferencia de cada usuario en este navegador
  useEffect(() => { try { setGrouped(localStorage.getItem("crew.grouped") === "1"); } catch { /* sin almacenamiento */ } }, []);
  const toggleGrouped = () => setGrouped((g) => { try { localStorage.setItem("crew.grouped", g ? "0" : "1"); } catch { /* sin almacenamiento */ } return !g; });

  // Esc quita la selección (si no hay vista rápida ni ventanas abiertas)
  useEffect(() => {
    if (!selected.size || peekId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !showModal && !confirmDialog && !bulkSend) { setSelected(new Set()); lastPicked.current = null; }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  useEffect(() => { filterCrew(); }, [searchTerm, searchField, statusFilter, sectionFilter, deptFilter, docsFilter, crew]);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest(".menu-container")) { setOpenMenuId(null); setMenuPosition(null); }
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(t)) setShowStatusDropdown(false);
    };
    document.addEventListener("click", h);
    return () => document.removeEventListener("click", h);
  }, []);

  // ── Helpers ──────────────────────────────────────────────────────────────────

  const fullName = (m: CrewMember) =>
    [m.firstName, m.lastName1, m.lastName2].filter(Boolean).join(" ");

  // Siguiente número correlativo 0001, 0002… reservado en transacción
  // (lib/docCounter): dos altas a la vez no pueden recibir el mismo número.
  const getNextCrewNumber = (): Promise<string> => nextDocNumber(id, "crew");

  // ── Data ─────────────────────────────────────────────────────────────────────

  const loadData = async () => {
    try {
      setLoading(true);
      // Fichas de alta recibidas que aún no están en Crew
      const synced = await syncPendingOnboarding(db, id).catch((e) => { console.error(e); return 0; });
      if (synced) toastX.success(`${synced} ${synced === 1 ? "ficha de alta recibida" : "fichas de alta recibidas"} y añadida${synced === 1 ? "" : "s"} a Crew`);
      const [projectSnap, snap, deptOrderSnap, formCfgSnap] = await Promise.all([
        getDoc(doc(db, `projects/${id}`)),
        getDocs(query(collection(db, `projects/${id}/crew`), orderBy("createdAt", "desc"))),
        getDoc(doc(db, `projects/${id}/teamConfig`, "departmentOrder")),
        getDoc(doc(db, `projects/${id}/teamConfig`, "formConfig")).catch(() => null),
      ]);
      certMonthsCfg = Number(formCfgSnap?.data()?.certMonths) || DEFAULT_CERT_MONTHS;
      if (projectSnap.exists()) setProjectName(projectSnap.data().name || "");
      const data: CrewMember[] = snap.docs.map((d) => {
        const v = d.data();
        return {
          id: d.id,
          crewNumber:       v.crewNumber       || "0000",
          section:          v.section          || "technical",
          firstName:        v.firstName        || v.name || "",
          lastName1:        v.lastName1        || "",
          lastName2:        v.lastName2        || "",
          artisticName:     v.artisticName     || "",
          role:             v.role             || "",
          department:       v.department       || "",
          company:          v.company          || "",
          status:           v.status           || "active",
          phone:            v.phone            || "",
          email:            v.email            || "",
          character:        v.character        || "",
          sessions:         v.sessions,
          salaryPerSession: v.salaryPerSession,
          salaryType:       v.salaryType       || "monthly",
          salaryAmount:     v.salaryAmount,
          grossSalary:      v.grossSalary,
          irpfRate:         v.irpfRate,
          regime:           v.regime           || "",
          startDate:        v.startDate        || "",
          endDateApprox:    v.endDateApprox    || "",
          contractReason:   v.contractReason   || "",
          notes:            v.notes            || "",
          documents:        v.documents        || {},
          accreditation:    v.accreditation    || null,
          photoUrl:         v.photoUrl         || "",
          dniExpiry:        v.dniExpiry        || "",
          drivingExpiry:    v.drivingExpiry    || "",
          sexOffencesIssued: v.sexOffencesIssued || "",
          formSentAt:       v.formSentAt?.toDate?.() || undefined,
          approvalStatus:   v.approvalStatus   || undefined,
          createdAt:        v.createdAt?.toDate() || new Date(),
          createdBy:        v.createdBy        || "",
          createdByName:    v.createdByName    || "",
        };
      });
      setCrew(data);

      // Apply saved department order from teamConfig (stored as dept name strings)
      if (deptOrderSnap.exists()) {
        const savedOrder: string[] = deptOrderSnap.data().order || [];
        const allDepts = Array.from(
          new Set(data.filter((m) => m.status !== "inactive").map((m) => m.department?.trim() || CREW_SECTIONS[m.section].label))
        );
        const ordered = [
          ...savedOrder.filter((id) => allDepts.includes(id)),
          ...allDepts.filter((d) => !savedOrder.includes(d)),
        ];
        setDeptOrder(ordered);
      }
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const filterCrew = () => {
    let f = [...crew];
    if (sectionFilter !== "all") f = f.filter((m) => m.section === sectionFilter);
    if (statusFilter  !== "all") f = f.filter((m) => m.status  === statusFilter);
    if (deptFilter    !== "all") f = f.filter((m) => (m.department || "") === deptFilter);
    const inDays = (iso: string | undefined, max: number) => {
      if (!iso) return false;
      const d = new Date(iso + "T00:00:00"); const t = new Date(); t.setHours(0, 0, 0, 0);
      const n = Math.round((d.getTime() - t.getTime()) / 86400000);
      return n >= 0 && n <= max;
    };
    if (docsFilter === "missing")  f = f.filter((m) => docsUploaded(m.documents as Record<string, unknown>) < REQUIRED_DOC_COUNT);
    if (docsFilter === "ending")   f = f.filter((m) => m.status !== "inactive" && inDays(m.endDateApprox, 14));
    if (docsFilter === "starting") f = f.filter((m) => inDays(m.startDate, 14));
    if (docsFilter === "expiry")   f = f.filter((m) => m.status !== "inactive" && expiryIssues(m, todayStr()).length > 0);
    if (searchTerm.trim()) {
      const q = searchTerm;
      const digits = q.replace(/\D/g, "");
      f = f.filter((m) => {
        const contact = () => matchWords(q, m.email || "") || (digits.length >= 3 && (m.phone || "").replace(/\D/g, "").includes(digits));
        switch (searchField) {
          case "name":       return matchWords(q, fullName(m), m.artisticName || "");
          case "role":       return matchWords(q, m.role);
          case "department": return matchWords(q, m.department);
          case "contact":    return contact();
          case "character":  return matchWords(q, m.character || "");
          default:           return matchWords(q, fullName(m), m.artisticName || "", m.role, m.department, m.email || "", m.character || "", m.crewNumber) || contact();
        }
      });
    }
    // Orden: departamento y número de crew, como en una crew list
    f.sort((a, b) => (a.department || "~").localeCompare(b.department || "~") || a.crewNumber.localeCompare(b.crewNumber));
    setFilteredCrew(f);
  };

  const closeMenu = () => { setOpenMenuId(null); setMenuPosition(null); };

  // ── CRUD ─────────────────────────────────────────────────────────────────────

  const openCreate = () => {
    setEditingMember(null);
    setFormData({ ...EMPTY_FORM, section: sectionFilter !== "all" ? sectionFilter : "technical" });
    setShowModal(true);
  };

  const openEdit = (member: CrewMember) => {
    setEditingMember(member);
    setFormData({
      section: member.section, firstName: member.firstName, lastName1: member.lastName1,
      lastName2: member.lastName2 || "", artisticName: member.artisticName || "",
      role: member.role, department: member.department, company: member.company || "",
      status: member.status, phone: member.phone || "", email: member.email || "",
      character: member.character || "", sessions: member.sessions,
      salaryPerSession: member.salaryPerSession,
      salaryType: member.salaryType || "monthly",
      salaryAmount: member.salaryAmount,
      grossSalary: member.grossSalary,
      irpfRate: member.irpfRate, regime: member.regime || "", startDate: member.startDate || "",
      endDateApprox: member.endDateApprox || "", contractReason: member.contractReason || "",
      notes: member.notes || "",
    });
    setShowModal(true);
    closeMenu();
  };

  // Guarda sin enviar formulario
  // Firestore no acepta undefined ni null en campos numéricos — los elimina
  const sanitize = (obj: Record<string, any>): Record<string, any> =>
    Object.fromEntries(
      Object.entries(obj)
        .filter(([, v]) => v !== undefined && v !== null)
        .map(([k, v]) => [k, v !== null && typeof v === "object" && !Array.isArray(v) && !(v?.toMillis) ? sanitize(v) : v])
    );

  const handleSave = async () => {
    if (!formData.firstName.trim() || !formData.lastName1.trim() || !formData.role.trim()) return;
    setSaving(true);
    try {
      if (editingMember) {
        await updateDoc(doc(db, `projects/${id}/crew`, editingMember.id),
          sanitize({ ...formData, updatedAt: Timestamp.now(), updatedBy: userId })
        );
      } else {
        const crewNumber = await getNextCrewNumber();
        await setDoc(doc(collection(db, `projects/${id}/crew`)),
          sanitize({ ...formData, crewNumber, approvalStatus: "draft", createdAt: Timestamp.now(), createdBy: userId, createdByName: userName })
        );
      }
      await loadData();
      setShowModal(false);
    } catch (e) { console.error(e); }
    finally { setSaving(false); }
  };

  // Guarda Y envía el formulario de alta al miembro
  const handleSaveAndSend = async () => {
    if (!formData.firstName.trim() || !formData.lastName1.trim() || !formData.role.trim()) return;
    if (!formData.email?.trim()) return;
    setSendingForm(true);
    try {
      const crewNumber = editingMember ? editingMember.crewNumber : await getNextCrewNumber();
      const ref = editingMember
        ? doc(db, `projects/${id}/crew`, editingMember.id)
        : doc(collection(db, `projects/${id}/crew`));
      await setDoc(ref, sanitize({
        ...formData, crewNumber,
        ...(editingMember ? {} : { approvalStatus: "draft", createdAt: Timestamp.now(), createdBy: userId, createdByName: userName }),
        updatedAt: Timestamp.now(), updatedBy: userId,
        formSentAt: Timestamp.now(), formSentBy: userId, formSentByName: userName,
      }), { merge: true });
      // → aquí irá la llamada a Cloud Function / API de email
      await loadData();
      setShowModal(false);
    } catch (e) { console.error(e); }
    finally { setSendingForm(false); }
  };

  const handleDelete = (member: CrewMember) => {
    setConfirmDialog({
      title: "Eliminar miembro",
      message: `¿Eliminar a ${fullName(member)}? Esta acción no se puede deshacer.`,
      confirmLabel: "Eliminar", danger: true,
      onConfirm: async () => {
        setConfirmDialog(null);
        await deleteDoc(doc(db, `projects/${id}/crew`, member.id));
        await loadData(); closeMenu();
      },
    });
    closeMenu();
  };

  const handleToggleStatus = async (member: CrewMember) => {
    const next = member.status === "active" ? "inactive" : "active";
    await updateDoc(doc(db, `projects/${id}/crew`, member.id), {
      status: next, updatedAt: Timestamp.now(), updatedBy: userId,
    });
    await loadData(); closeMenu();
  };

  // ── Crew List PDF ─────────────────────────────────────────────────────────────

  const creditName = (m: CrewMember) => m.artisticName?.trim() || fullName(m);

  const openSendForm = (member: CrewMember) => {
    setFormTarget(member);
    setFormMessage("");
    setGeneratedResult(null);
    closeMenu();
  };

  const closeSendForm = () => {
    setFormTarget(null);
    setGeneratedResult(null);
    setFormMessage("");
  };

  const handleGenerateForm = async () => {
    if (!formTarget) return;
    setGeneratingForm(true);
    try {
      const pin = String(Math.floor(1000 + Math.random() * 9000));
      const expires = new Date();
      const fc = await getDoc(doc(db, `projects/${id}/teamConfig`, "formConfig")).catch(() => null);
      expires.setDate(expires.getDate() + (Number(fc?.data()?.linkDays) || 14));
      const docRef = await addDoc(collection(db, "forms"), {
        type: "crew_onboarding",
        pin,
        status: "pending",
        projectId: id,
        projectName,
        crewMemberId: formTarget.id,
        createdBy: userId,
        createdByName: userName,
        coordinatorMessage: formMessage.trim() || null,
        createdAt: Timestamp.now(),
        expiresAt: Timestamp.fromDate(expires),
        prefilled: {
          firstName:    formTarget.firstName,
          lastName1:    formTarget.lastName1,
          lastName2:    formTarget.lastName2    || "",
          artisticName: formTarget.artisticName || "",
          email:        formTarget.email        || "",
          phone:        formTarget.phone        || "",
          role:         formTarget.role,
          department:   formTarget.department,
          section:      formTarget.section,
        },
      });
      const url = `${window.location.origin}/form/${docRef.id}`;
      setGeneratedResult({ url, pin });
    } catch (e) {
      console.error(e);
    } finally {
      setGeneratingForm(false);
    }
  };

  const copyToClipboard = async (text: string, type: "url" | "pin") => {
    await navigator.clipboard.writeText(text);
    if (type === "url") { setCopiedUrl(true); setTimeout(() => setCopiedUrl(false), 2000); }
    else                { setCopiedPin(true); setTimeout(() => setCopiedPin(false), 2000); }
  };

  const copyFormMessage = async (url: string, pin: string) => {
    const msg = `Este es el enlace al formulario:\n${url}\n\nPara acceder a él, tendrás que usar esta clave: ${pin}`;
    await navigator.clipboard.writeText(msg);
    setCopiedUrl(true); setTimeout(() => setCopiedUrl(false), 2000);
  };

  const openCrewListModal = () => {
    // Use pre-loaded saved order; add any crew depts not in saved order at the end
    const activeDepts = Array.from(
      new Set(
        crew
          .filter((m) => m.status !== "inactive")
          .map((m) => m.department?.trim() || CREW_SECTIONS[m.section].label)
      )
    );
    const merged = [
      ...deptOrder.filter((d) => activeDepts.includes(d)),
      ...activeDepts.filter((d) => !deptOrder.includes(d)),
    ];
    setDeptOrder(merged);
    setShowCrewListModal(true);
  };

  // Acreditaciones con QR de lo que se ve en la lista (solo personas de alta)
  const [accrProgress, setAccrProgress] = useState<string | null>(null);
  const exportAccreditations = async (source: CrewMember[] = filteredCrew) => {
    const people = source.filter((m) => m.status === "active");
    if (!people.length) { toastX.error("No hay personas de alta en la lista"); return; }
    setAccrProgress(`0/${people.length}`);
    try {
      const { accreditationsPdf, savePdf } = await import("@/lib/team/accreditation");
      const proj = await getDoc(doc(db, "projects", id)).catch(() => null);
      const pdf = await accreditationsPdf({
        projectId: id, projectName: projectName || "Proyecto", coverUrl: proj?.data()?.coverUrl || null, user: userName,
        people: people.map((m) => ({ id: m.id, name: creditName(m), role: m.role, department: m.department?.trim() || CREW_SECTIONS[m.section].label, crewNumber: m.crewNumber, startDate: m.startDate, endDate: m.endDateApprox, photoUrl: (m.documents as Record<string, string> | undefined)?.photoAccreditation || undefined, accreditation: m.accreditation })),
        onProgress: (d, t) => setAccrProgress(`${d}/${t}`),
      });
      savePdf(pdf, `Acreditaciones · ${projectName || "Proyecto"}.pdf`);
      toastX.success(`${people.length} ${people.length === 1 ? "acreditación" : "acreditaciones"}`);
    } catch (e) { console.error(e); toastX.error("No se pudieron generar las acreditaciones"); }
    finally { setAccrProgress(null); }
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const { downloadProjectDoc } = await import("@/lib/docs/export");
      const now = new Date();
      const groups = deptOrder.map((dept) => {
        const members = crew.filter((m) => m.status !== "inactive" && (m.department?.trim() || CREW_SECTIONS[m.section].label) === dept);
        return {
          title: dept, note: `${members.length} ${members.length === 1 ? "persona" : "personas"}`,
          rows: members.map((m) => [m.role || "—", creditName(m), m.phone || "—", m.email || "—"]),
        };
      }).filter((g) => g.rows.length);
      const total = groups.reduce((a, g) => a + g.rows.length, 0);
      await downloadProjectDoc({
        db, projectId: id, user: userName,
        fileName: `Crew list · ${(projectName || "Proyecto")} · ${now.toISOString().slice(0, 10)}.pdf`,
        spec: {
          docLabel: "Crew list", docType: "crewList", number: "CREW LIST",
          meta: [["Fecha", now.toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })], ["Departamentos", String(groups.length)], ["Personas", String(total)]],
          table: {
            columns: [{ label: "Puesto", width: 52 }, { label: "Nombre en créditos", width: 50 }, { label: "Teléfono", width: 30 }, { label: "Email", width: 46 }],
            groups,
          },
        },
      });
      setShowCrewListModal(false);
    } catch (e) {
      console.error(e);
    } finally {
      setExportingPdf(false);
    }
  };

  // ── UI helpers ────────────────────────────────────────────────────────────────

  const getStatusBadge = (status: CrewMember["status"]) => {
    const map: Record<string, { bg: string; text: string; label: string }> = {
      active:   { bg: "bg-emerald-50", text: "text-emerald-700", label: "Activo"    },
      inactive: { bg: "bg-slate-100",  text: "text-slate-500",   label: "Inactivo"  },
      pending:  { bg: "bg-amber-50",   text: "text-amber-700",   label: "Pendiente" },
    };
    const c = map[status] || map.active;
    return <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium ${c.bg} ${c.text}`}>{c.label}</span>;
  };

  const getStatusLabel = () => STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label || "Todos los estados";

  const deptOptions = formData.section === "cast" ? [] : formData.section === "specialists" ? DEPARTMENTS_SPECIALISTS : DEPARTMENTS_TECHNICAL;

  const departments = Array.from(new Set(crew.map((m) => m.department).filter(Boolean))).sort((a, b) => a.localeCompare(b));

  const stats = {
    technical:   crew.filter((m) => m.section === "technical").length,
    cast:        crew.filter((m) => m.section === "cast").length,
    specialists: crew.filter((m) => m.section === "specialists").length,
    active:      crew.filter((m) => m.status === "active").length,
    total:       crew.length,
  };

  const canSend = formData.firstName.trim() && formData.lastName1.trim() && formData.role.trim() && formData.email?.trim();
  const canSave = formData.firstName.trim() && formData.lastName1.trim() && formData.role.trim();

  if (loading || userLoading) {
    return (
      <div className={`min-h-screen bg-white flex items-center justify-center ${inter.className}`}>
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-slate-700" />
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  const sectionCount = (s: CrewSection | "all") => (s === "all" ? crew.length : crew.filter((m) => m.section === s).length);
  const docsOf = (m: CrewMember) => docsUploaded(m.documents as Record<string, unknown>);
  const daysTo = (iso?: string) => {
    if (!iso) return null;
    const d = new Date(iso + "T00:00:00");
    if (isNaN(d.getTime())) return null;
    const t = new Date(); t.setHours(0, 0, 0, 0);
    return Math.round((d.getTime() - t.getTime()) / 86400000);
  };
  const shortDate = (iso?: string) => {
    if (!iso) return "";
    const d = new Date(iso + "T00:00:00");
    return isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short" }).format(d);
  };
  const STATUS_DOT: Record<CrewMember["status"], { c: string; l: string; t: string }> = {
    active:   { c: "bg-emerald-500", l: "Activo",    t: "text-slate-700" },
    pending:  { c: "bg-amber-500",   l: "Pendiente", t: "text-amber-800" },
    inactive: { c: "bg-slate-300",   l: "Inactivo",  t: "text-slate-500" },
  };

  // ── Acciones en bloque ──────────────────────────────────────────────────────
  const picked = crew.filter((m) => selected.has(m.id));
  const groupOf = (m: CrewMember) => m.department?.trim() || CREW_SECTIONS[m.section].label;
  const groups: { key: string; rows: CrewMember[] }[] = (() => {
    if (!grouped) return [{ key: "", rows: filteredCrew }];
    const map = new Map<string, CrewMember[]>();
    for (const m of filteredCrew) map.set(groupOf(m), [...(map.get(groupOf(m)) || []), m]);
    const rank = (k: string) => { const i = deptOrder.indexOf(k); return i < 0 ? 9999 : i; };
    return [...map.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], "es")).map(([key, rows]) => ({ key, rows }));
  })();
  const shownCrew = groups.flatMap((g) => (collapsed.has(g.key) ? [] : g.rows));
  const visibleIds = shownCrew.map((m) => m.id);
  const toggleGroupPick = (rows: CrewMember[]) => setSelected((prev) => {
    const next = new Set(prev);
    const all = rows.every((m) => prev.has(m.id));
    rows.forEach((m) => (all ? next.delete(m.id) : next.add(m.id)));
    return next;
  });
  const allVisiblePicked = visibleIds.length > 0 && visibleIds.every((x) => selected.has(x));
  const somePicked = visibleIds.some((x) => selected.has(x));
  const togglePick = (memberId: string, range: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const on = !prev.has(memberId);
      const a = lastPicked.current ? visibleIds.indexOf(lastPicked.current) : -1;
      const b = visibleIds.indexOf(memberId);
      if (range && a >= 0 && b >= 0) {
        for (const x of visibleIds.slice(Math.min(a, b), Math.max(a, b) + 1)) on ? next.add(x) : next.delete(x);
      } else on ? next.add(memberId) : next.delete(memberId);
      return next;
    });
    lastPicked.current = memberId;
  };
  const togglePickAll = () => setSelected((prev) => {
    const next = new Set(prev);
    if (allVisiblePicked) visibleIds.forEach((x) => next.delete(x)); else visibleIds.forEach((x) => next.add(x));
    return next;
  });
  const clearPicked = () => { setSelected(new Set()); lastPicked.current = null; };

  const bulkStatus = async (status: CrewMember["status"]) => {
    const list = picked.filter((m) => m.status !== status);
    if (!list.length) return;
    const batch = writeBatch(db);
    for (const m of list) batch.update(doc(db, `projects/${id}/crew`, m.id), { status, updatedAt: Timestamp.now(), updatedBy: userId });
    await batch.commit();
    setCrew((c) => c.map((m) => (selected.has(m.id) ? { ...m, status } : m)));
    toastX.success(`${list.length} ${list.length === 1 ? "persona" : "personas"}: ${STATUS_DOT[status].l.toLowerCase()}`);
  };

  const bulkDelete = () => {
    const n = picked.length;
    setConfirmDialog({
      title: `Eliminar ${n} ${n === 1 ? "persona" : "personas"}`,
      message: `Se eliminarán sus fichas y documentos asociados del equipo. Esta acción no se puede deshacer.`,
      confirmLabel: "Eliminar", danger: true,
      onConfirm: async () => {
        setConfirmDialog(null);
        const batch = writeBatch(db);
        for (const m of picked) batch.delete(doc(db, `projects/${id}/crew`, m.id));
        await batch.commit();
        clearPicked();
        await loadData();
        toastX.success(`${n} ${n === 1 ? "persona eliminada" : "personas eliminadas"}`);
      },
    });
  };

  const sendTargets = (resend: boolean) => picked.filter((m) => m.email && m.status !== "inactive" && (resend || !m.formSentAt));
  const runBulkSend = async () => {
    if (!bulkSend) return;
    const targets = sendTargets(bulkSend.resend);
    if (!targets.length) return;
    let ok = 0;
    try {
      const fc = await getDoc(doc(db, `projects/${id}/teamConfig`, "formConfig")).catch(() => null);
      const prod = await getDoc(doc(db, `projects/${id}/config`, "production")).catch(() => null);
      const workingTitle = prod?.data()?.workingTitle || "";
      const idToken = await auth.currentUser?.getIdToken();
      for (const [i, m] of targets.entries()) {
        setBulkSend((b) => (b ? { ...b, progress: `${i + 1}/${targets.length}` } : b));
        try {
          const pin = String(Math.floor(1000 + Math.random() * 9000));
          const expires = new Date();
          expires.setDate(expires.getDate() + (Number(fc?.data()?.linkDays) || 14));
          const formRef = await addDoc(collection(db, "forms"), {
            type: "crew_onboarding", pin, status: "pending", projectId: id, projectName: projectName || "",
            crewMemberId: m.id, createdBy: userId, createdByName: userName,
            createdAt: Timestamp.now(), expiresAt: Timestamp.fromDate(expires),
            prefilled: {
              firstName: m.firstName, lastName1: m.lastName1, lastName2: m.lastName2 || "", artisticName: m.artisticName || "",
              email: m.email || "", phone: m.phone || "", role: m.role, department: m.department, section: m.section,
            },
          });
          const res = await fetch("/api/send-invite", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
            body: JSON.stringify({
              to: m.email, firstName: m.firstName || fullName(m), projectName: projectName || "la producción", workingTitle,
              role: m.role || "", formUrl: `${window.location.origin}/form/${formRef.id}`, pin,
              senderName: userName || "El equipo de producción", memberId: m.id,
            }),
          });
          if (!res.ok) throw new Error(`send-invite ${res.status}`);
          await updateDoc(doc(db, `projects/${id}/crew`, m.id), { formSentAt: Timestamp.now(), formSentBy: userId, formSentByName: userName });
          await addDoc(collection(db, `projects/${id}/logs`), {
            type: "form_created", actorName: userName || "Equipo", targetName: fullName(m), targetEmail: m.email || "", createdAt: Timestamp.now(),
          }).catch(() => null);
          ok++;
        } catch (e) { console.error(e); }
      }
    } finally {
      setBulkSend(null);
      await loadData();
      if (ok === targets.length) toastX.success(`${ok} ${ok === 1 ? "ficha enviada" : "fichas enviadas"}`);
      else toastX.error(`Enviadas ${ok} de ${targets.length}. Revisa las que faltan.`);
    }
  };

  const exportCsv = (source: CrewMember[] = filteredCrew) => {
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = ["Nº", "Nombre", "Nombre artístico", "Sección", "Departamento", "Cargo", "Personaje", "Teléfono", "Email", "Alta", "Baja aprox.", "Estado", "Documentos"];
    const lines = source.map((m) => [
      m.crewNumber, fullName(m), m.artisticName, CREW_SECTIONS[m.section].label, m.department, m.role, m.character,
      m.phone, m.email, m.startDate, m.endDateApprox, STATUS_DOT[m.status].l, `${docsOf(m)}/${REQUIRED_DOC_COUNT}`,
    ].map(q).join(";"));
    const blob = new Blob(["﻿" + [head.map(q).join(";"), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `crew_${(projectName || "proyecto").replace(/\s+/g, "-").toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const filtersActive = statusFilter !== "all" || deptFilter !== "all" || docsFilter !== "all";

  return (
    <Page>
      <PageHeader
        title={<>Crew <span className="text-base font-normal text-slate-400">{crew.filter((m) => m.status !== "inactive").length}</span></>}
        actions={
          <>
            {accrProgress && <span className="text-xs tabular-nums text-slate-500">Generando acreditaciones {accrProgress}…</span>}
            <Menu trigger={(toggle) => <IconButton label="Más acciones" onClick={toggle}><MoreHorizontal size={16} /></IconButton>}>
              {(close) => (
                <>
                  <MenuItem onClick={() => { close(); openCrewListModal(); }}>Crew list (PDF)</MenuItem>
                  <MenuItem onClick={() => { close(); void exportAccreditations(); }}>Acreditaciones con QR (PDF)</MenuItem>
                  <MenuItem onClick={() => { close(); exportCsv(); }}>Exportar CSV</MenuItem>
                </>
              )}
            </Menu>
            <Button variant="primary" onClick={openCreate}><Plus size={14} /> Añadir miembro</Button>
          </>
        }
      />

      {(() => {
        const live = crew.filter((m) => sectionFilter === "all" || m.section === sectionFilter);
        const soon = (iso: string | undefined) => { const n = daysTo(iso); return n !== null && n >= 0 && n <= 14; };
        const tiles: { key: string; label: string; n: number; on: boolean; set: () => void; warn?: boolean }[] = [
          { key: "active", label: "Activos", n: live.filter((m) => m.status === "active").length, on: statusFilter === "active" && docsFilter === "all",
            set: () => { setDocsFilter("all"); setStatusFilter(statusFilter === "active" ? "all" : "active"); } },
          { key: "pending", label: "Pendientes de alta", n: live.filter((m) => m.status === "pending").length, on: statusFilter === "pending" && docsFilter === "all",
            set: () => { setDocsFilter("all"); setStatusFilter(statusFilter === "pending" ? "all" : "pending"); }, warn: true },
          { key: "missing", label: "Falta documentación", n: live.filter((m) => docsOf(m) < REQUIRED_DOC_COUNT).length, on: docsFilter === "missing",
            set: () => { setStatusFilter("all"); setDocsFilter(docsFilter === "missing" ? "all" : "missing"); }, warn: true },
          { key: "starting", label: "Entran en 14 días", n: live.filter((m) => soon(m.startDate)).length, on: docsFilter === "starting",
            set: () => { setStatusFilter("all"); setDocsFilter(docsFilter === "starting" ? "all" : "starting"); } },
          { key: "ending", label: "Salen en 14 días", n: live.filter((m) => m.status !== "inactive" && soon(m.endDateApprox)).length, on: docsFilter === "ending",
            set: () => { setStatusFilter("all"); setDocsFilter(docsFilter === "ending" ? "all" : "ending"); }, warn: true },
        ];
        return (
          <div className="mt-6 grid grid-cols-3 overflow-hidden rounded-lg border border-slate-200 lg:grid-cols-5">
            {tiles.map((t, i) => (
              <button key={t.key} type="button" onClick={t.set} aria-pressed={t.on}
                className={`min-w-0 border-slate-200 px-4 py-2.5 text-left transition-colors ${i % 3 ? "border-l" : ""} ${i >= 3 ? "border-t lg:border-t-0" : ""} ${i === 3 ? "lg:border-l" : ""} ${t.on ? "bg-slate-900 text-white" : "hover:bg-[#FAFAFA]"}`}>
                <span className={`block truncate text-xs ${t.on ? "text-slate-300" : "text-slate-500"}`}>{t.label}</span>
                <span className={`mt-0.5 block text-lg font-semibold tabular-nums ${t.on ? "text-white" : t.warn && t.n > 0 ? "text-amber-700" : "text-slate-900"}`}>{t.n}</span>
              </button>
            ))}
          </div>
        );
      })()}

      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Segmented
          value={sectionFilter}
          onChange={(v) => setSectionFilter(v as CrewSection | "all")}
          options={[
            { value: "all", label: `Todos · ${sectionCount("all")}` },
            ...Object.values(CREW_SECTIONS).map((s) => ({ value: s.key, label: `${s.key === "technical" ? "Técnico" : s.label} · ${sectionCount(s.key as CrewSection)}` })),
          ]}
        />
        <FilterMenu label="Departamento" value={deptFilter === "all" ? "" : deptFilter}
          options={[{ value: "all", label: "Todos" }, ...departments.map((d) => ({ value: d, label: d }))]}
          onChange={setDeptFilter} />
        <FilterMenu label="Estado" value={statusFilter === "all" ? "" : STATUS_DOT[statusFilter as CrewMember["status"]]?.l || ""}
          options={STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.value === "all" ? "Todos" : o.label }))}
          onChange={setStatusFilter} />
        <button type="button" onClick={toggleGrouped} aria-pressed={grouped} title="Agrupar por departamento"
          className={`flex h-8 items-center whitespace-nowrap rounded-md border px-2.5 text-[13px] transition-colors ${grouped ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900"}`}>
          Agrupar<span className="hidden 2xl:inline">&nbsp;por departamento</span>
        </button>
        {filtersActive && (
          <button type="button" onClick={() => { setStatusFilter("all"); setDeptFilter("all"); setDocsFilter("all"); }}
            className="whitespace-nowrap text-xs text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline">Quitar filtros</button>
        )}
        <div className="ml-auto">
          <SearchBar fields={CREW_FIELDS} field={searchField} onField={setSearchField} value={searchTerm} onChange={setSearchTerm} count={filteredCrew.length} compact />
        </div>
      </div>

      <div className="mt-3">
        {filteredCrew.length === 0 ? (
          <EmptyState
            title={crew.length ? "Sin resultados" : "Aún no hay nadie en el equipo"}
            action={!crew.length ? <Button variant="primary" size="sm" onClick={openCreate}>Añadir miembro</Button> : undefined}
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="tbl w-full min-w-[760px] table-fixed border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-slate-200 bg-[#FAFAFA] text-[11px] text-slate-500">
                  <th scope="col" className="w-10 py-2 pl-4">
                    <PickBox checked={allVisiblePicked} mixed={!allVisiblePicked && somePicked} label="Seleccionar todos" onClick={togglePickAll} />
                  </th>
                  <th scope="col" className="w-14 px-2 py-2 text-left font-medium">Nº</th>
                  <th scope="col" className="px-3 py-2 text-left font-medium">Nombre</th>
                  <th scope="col" className="px-3 py-2 text-left font-medium">Cargo</th>
                  <th scope="col" className="hidden w-[22%] px-3 py-2 text-left font-medium xl:table-cell">Contacto</th>
                  <th scope="col" className="w-[13.5rem] px-3 py-2 text-left font-medium">Contrato</th>
                  <th scope="col" className="w-24 px-3 py-2 text-left font-medium">Docs</th>
                  <th scope="col" className="w-28 px-3 py-2 text-left font-medium">Estado</th>
                  <th scope="col" className="w-12 py-2 pr-3" />
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => {
                  const shut = collapsed.has(g.key);
                  const missing = g.rows.filter((m) => docsOf(m) < REQUIRED_DOC_COUNT).length;
                  const pend = g.rows.filter((m) => m.status === "pending").length;
                  const allIn = g.rows.every((m) => selected.has(m.id));
                  const someIn = g.rows.some((m) => selected.has(m.id));
                  return (
                  <Fragment key={g.key || "all"}>
                  {grouped && (
                    <tr className="border-b border-slate-200 bg-[#FAFAFA]">
                      <td className="py-1.5 pl-4"><PickBox checked={allIn} mixed={!allIn && someIn} label={`Seleccionar ${g.key}`} onClick={() => toggleGroupPick(g.rows)} /></td>
                      <td colSpan={3} className="px-2 py-1.5">
                        <button type="button" aria-expanded={!shut}
                          onClick={() => setCollapsed((c) => { const n = new Set(c); n.has(g.key) ? n.delete(g.key) : n.add(g.key); return n; })}
                          className="flex w-full items-center gap-2 text-left">
                          <ChevronDown size={13} className={`flex-shrink-0 text-slate-400 transition-transform ${shut ? "-rotate-90" : ""}`} />
                          <span className="truncate text-[13px] font-semibold text-slate-900">{g.key}</span>
                          <span className="text-xs tabular-nums text-slate-400">{g.rows.length}</span>
                        </button>
                      </td>
                      <td className="hidden xl:table-cell" />
                      <td colSpan={4} className="truncate px-3 py-1.5 text-xs text-amber-700">
                        {[pend ? `${pend} ${pend === 1 ? "pendiente" : "pendientes"} de alta` : "", missing ? `${missing} sin documentación completa` : ""].filter(Boolean).join(" · ")}
                      </td>
                    </tr>
                  )}
                  {!shut && g.rows.map((member) => {
                  const st = STATUS_DOT[member.status] || STATUS_DOT.active;
                  const docs = Math.min(docsOf(member), REQUIRED_DOC_COUNT);
                  const toEnd = daysTo(member.endDateApprox);
                  const toStart = daysTo(member.startDate);
                  const sub = member.section === "cast" && member.character ? member.character : member.artisticName;
                  return (
                    <tr
                      key={member.id}
                      data-peek-row
                      onClick={() => setPeekId(peekId === member.id ? null : member.id)}
                      onDoubleClick={() => router.push(`/project/${id}/team/crew/${member.id}`)}
                      className={`cursor-pointer border-b border-slate-100 last:border-0 ${peekId === member.id ? "bg-slate-100" : selected.has(member.id) ? "bg-[#2F52E0]/[0.05]" : "hover:bg-[#FAFAFA]"} ${member.status === "inactive" ? "text-slate-400" : ""}`}
                    >
                      <td className="py-1.5 pl-4" onClick={(e) => { e.stopPropagation(); togglePick(member.id, e.shiftKey); }} onDoubleClick={(e) => e.stopPropagation()}>
                        <PickBox checked={selected.has(member.id)} label={`Seleccionar a ${fullName(member)}`} />
                      </td>
                      <td className="px-2 py-1.5 font-mono text-xs text-slate-400">{member.crewNumber}</td>
                      <td className="truncate px-3 py-1.5" title={fullName(member)}>
                        <span className={`font-medium ${member.status === "inactive" ? "text-slate-400" : "text-slate-900"}`}>{fullName(member)}</span>
                        {sub && <span className="ml-2 text-xs text-slate-400">{sub}</span>}
                      </td>
                      <td className="truncate px-3 py-1.5" title={[member.role, member.department].filter(Boolean).join(" · ")}>
                        <span className="text-slate-800">{member.role || "—"}</span>
                        {member.department && <span className="ml-2 text-xs text-slate-400">{member.department}</span>}
                      </td>
                      <td className="hidden truncate px-3 py-1.5 xl:table-cell">
                        {member.phone && <a href={`tel:${member.phone}`} onClick={(e) => e.stopPropagation()} className="tabular-nums text-xs text-slate-700 hover:text-slate-900">{member.phone}</a>}
                        {member.email && <a href={`mailto:${member.email}`} onClick={(e) => e.stopPropagation()} className={`${member.phone ? "ml-2 " : ""}text-xs text-slate-400 hover:text-slate-900`}>{member.email}</a>}
                        {!member.phone && !member.email && <span className="text-slate-300">—</span>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-xs tabular-nums text-slate-600">
                        {member.startDate || member.endDateApprox ? (
                          <>
                            {shortDate(member.startDate) || "…"} → {shortDate(member.endDateApprox) || "…"}
                            {toStart !== null && toStart > 0 && toStart <= 14 ? <span className="ml-1.5 rounded bg-slate-100 px-1 text-[11px] text-slate-600" title={`Entra en ${toStart} días`}>entra {toStart}d</span>
                              : toEnd !== null && toEnd >= 0 && toEnd <= 14 && member.status !== "inactive" ? <span className="ml-1.5 rounded bg-amber-50 px-1 text-[11px] text-amber-800" title={`Sale en ${toEnd} días`}>sale {toEnd}d</span> : null}
                          </>
                        ) : <span className="text-slate-300">—</span>}
                      </td>
                      <td className="px-3 py-1.5">
                        <span className="flex items-center gap-2" title={`${docs} de ${REQUIRED_DOC_COUNT} documentos`}>
                          <span className="flex gap-px">
                            {Array.from({ length: REQUIRED_DOC_COUNT }, (_, k) => (
                              <span key={k} className={`h-2.5 w-1.5 rounded-[1px] ${k < docs ? (docs < REQUIRED_DOC_COUNT ? "bg-amber-500" : "bg-slate-700") : "bg-slate-200"}`} />
                            ))}
                          </span>
                          <span className={`text-xs tabular-nums ${docs < REQUIRED_DOC_COUNT ? "text-amber-800" : "text-slate-400"}`}>{docs}/{REQUIRED_DOC_COUNT}</span>
                          {(() => { const ex = member.status === "inactive" ? [] : expiryIssues(member, todayStr()); return ex[0] ? (
                            <span title={ex.map(expiryText).join(" · ")} className={`rounded px-1 text-[10px] font-medium ${ex[0].kind === "expired" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>{ex[0].kind === "expired" ? "Cad." : "Caduca"}</span>
                          ) : null; })()}
                        </span>
                      </td>
                      <td className="px-3 py-1.5">
                        <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs ${st.t}`}><span className={`h-1.5 w-1.5 rounded-full ${st.c}`} />{st.l}</span>
                      </td>
                      <td className="py-1.5 pr-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <Menu trigger={(toggle) => <IconButton label="Acciones" onClick={toggle}><MoreHorizontal size={15} /></IconButton>}>
                          {(close) => (
                            <>
                              <MenuItem onClick={() => { close(); openEdit(member); }}>Editar datos</MenuItem>
                              <MenuItem onClick={() => { close(); openSendForm(member); }}>Enviar ficha de alta</MenuItem>
                              <MenuItem onClick={() => { close(); handleToggleStatus(member); }}>{member.status === "active" ? "Marcar inactivo" : "Marcar activo"}</MenuItem>
                              <MenuSeparator />
                              <MenuItem danger onClick={() => { close(); handleDelete(member); }}>Eliminar</MenuItem>
                            </>
                          )}
                        </Menu>
                      </td>
                    </tr>
                  );
                })}
                  </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {picked.length > 0 && <div aria-hidden className="h-16" />}
      {picked.length > 0 && !peekId && (
        <div className={`fixed bottom-6 left-1/2 z-40 flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-1 rounded-lg border border-slate-200 bg-white p-1.5 shadow-[0_8px_30px_-10px_rgba(15,23,42,0.35)] ${inter.className}`}>
          <span className="whitespace-nowrap px-2.5 text-[13px] font-medium tabular-nums text-slate-900">{picked.length} {picked.length === 1 ? "seleccionada" : "seleccionadas"}</span>
          <span className="mx-1 h-5 w-px bg-slate-200" />
          <Button size="sm" variant="ghost" onClick={() => setBulkSend({ resend: false, progress: null })}><Send size={13} /><span className="whitespace-nowrap">Enviar fichas</span></Button>
          <Button size="sm" variant="ghost" onClick={() => void exportAccreditations(picked)}><span className="whitespace-nowrap">Acreditaciones</span></Button>
          <Button size="sm" variant="ghost" onClick={() => exportCsv(picked)}>CSV</Button>
          <Menu align="left" trigger={(toggle) => <Button size="sm" variant="ghost" onClick={toggle}><span className="whitespace-nowrap">Estado</span><ChevronDown size={13} className="opacity-60" /></Button>}>
            {(close) => (["active", "pending", "inactive"] as const).map((k) => (
              <MenuItem key={k} onClick={() => { close(); void bulkStatus(k); }}><span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[k].c}`} />{STATUS_DOT[k].l}</MenuItem>
            ))}
          </Menu>
          <Button size="sm" variant="ghost" onClick={bulkDelete}><span className="text-red-600">Eliminar</span></Button>
          <span className="mx-1 h-5 w-px bg-slate-200" />
          <IconButton label="Quitar selección (Esc)" onClick={clearPicked}><X size={15} /></IconButton>
        </div>
      )}

      <Modal open={!!bulkSend} onClose={() => { if (!bulkSend?.progress) setBulkSend(null); }}
        title="Enviar fichas de alta"
        subtitle="Cada persona recibe por email su enlace y su clave"
        footer={<>
          <Button variant="ghost" onClick={() => setBulkSend(null)} disabled={!!bulkSend?.progress}>Cancelar</Button>
          <Button variant="primary" onClick={() => void runBulkSend()} disabled={!!bulkSend?.progress || !sendTargets(!!bulkSend?.resend).length}>
            {bulkSend?.progress ? `Enviando ${bulkSend.progress}…` : `Enviar ${sendTargets(!!bulkSend?.resend).length}`}
          </Button>
        </>}>
        {bulkSend && (() => {
          const noMail = picked.filter((m) => !m.email);
          const inactive = picked.filter((m) => m.email && m.status === "inactive");
          const already = picked.filter((m) => m.email && m.status !== "inactive" && m.formSentAt);
          const targets = sendTargets(bulkSend.resend);
          return (
            <div className="space-y-4 text-[13px]">
              <div className="overflow-hidden rounded-md border border-slate-200">
                <div className="flex justify-between border-b border-slate-100 px-3 py-2"><span className="text-slate-600">Se enviará a</span><span className="font-semibold tabular-nums">{targets.length}</span></div>
                {already.length > 0 && <div className="flex justify-between border-b border-slate-100 px-3 py-2 last:border-0"><span className="text-slate-500">Ya la tienen enviada</span><span className="tabular-nums text-slate-500">{already.length}</span></div>}
                {noMail.length > 0 && <div className="flex justify-between border-b border-slate-100 px-3 py-2 last:border-0"><span className="text-slate-500">Sin email, se omiten</span><span className="tabular-nums text-amber-700">{noMail.length}</span></div>}
                {inactive.length > 0 && <div className="flex justify-between px-3 py-2"><span className="text-slate-500">Inactivas, se omiten</span><span className="tabular-nums text-slate-500">{inactive.length}</span></div>}
              </div>
              {already.length > 0 && (
                <Checkbox checked={bulkSend.resend} onChange={(v) => setBulkSend({ ...bulkSend, resend: v })}
                  label="Reenviar también a quienes ya la tienen" hint="Se genera un enlace y una clave nuevos" />
              )}
              {targets.length > 0 && (
                <p className="text-xs leading-relaxed text-slate-500">{targets.slice(0, 8).map((m) => fullName(m)).join(", ")}{targets.length > 8 ? ` y ${targets.length - 8} más` : ""}</p>
              )}
            </div>
          );
        })()}
      </Modal>

      {(() => {
        const idx = shownCrew.findIndex((m) => m.id === peekId);
        const m = idx >= 0 ? shownCrew[idx] : crew.find((c) => c.id === peekId);
        if (!m) return null;
        return (
          <CrewPeek
            member={m}
            name={fullName(m)}
            position={idx >= 0 ? `${idx + 1} de ${shownCrew.length}` : ""}
            paused={showModal || !!formTarget}
            onClose={() => setPeekId(null)}
            onMove={(d) => { if (idx < 0) return; const n = shownCrew[idx + d]; if (n) setPeekId(n.id); }}
            onOpen={() => router.push(`/project/${id}/team/crew/${m.id}`)}
            onEdit={() => openEdit(m)}
            onSendForm={() => openSendForm(m)}
            onToggleStatus={() => void handleToggleStatus(m)}
          />
        );
      })()}

      {/* ── Modal ────────────────────────────────────────────────────────────── */}
      <Modal open={showModal} onClose={() => setShowModal(false)} width="max-w-xl"
        title={editingMember ? `Editar · ${editingMember.crewNumber}` : "Nuevo miembro"}
        footer={<><Button variant="ghost" onClick={() => setShowModal(false)}>Cancelar</Button>
          <Button variant="primary" onClick={handleSave} disabled={saving || !canSave}>{saving ? "Guardando…" : editingMember ? "Guardar cambios" : "Guardar"}</Button></>}>
            <div className="space-y-5">

              {/* Sección */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Sección</label>
                <div className="grid grid-cols-3 gap-2">
                  {Object.values(CREW_SECTIONS).map((s) => {
                    const on = formData.section === s.key;
                    return (
                      <button key={s.key} type="button"
                        onClick={() => setFormData({ ...formData, section: s.key, department: "" })}
                        className={`py-2.5 rounded-md border text-xs font-medium transition-all ${
                          on ? `${s.borderColor} ${s.bgColor} ${s.textColor}` : "border-slate-200 text-slate-600 hover:border-slate-300"
                        }`}
                      >
                        {s.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Nombre + Apellido 1 + Apellido 2 */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                    Nombre <span className="text-red-400">*</span>
                  </label>
                  <input type="text" value={formData.firstName}
                    onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                    placeholder="Nombre"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                    Apellido 1 <span className="text-red-400">*</span>
                  </label>
                  <input type="text" value={formData.lastName1}
                    onChange={(e) => setFormData({ ...formData, lastName1: e.target.value })}
                    placeholder="Primer apellido"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Apellido 2</label>
                  <input type="text" value={formData.lastName2 || ""}
                    onChange={(e) => setFormData({ ...formData, lastName2: e.target.value })}
                    placeholder="Segundo apellido"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5" />
                </div>
              </div>

              {/* Nombre artístico */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Nombre artístico</label>
                <input type="text" value={formData.artisticName || ""}
                  onChange={(e) => setFormData({ ...formData, artisticName: e.target.value })}
                  placeholder="Alias o nombre de cartel"
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5" />
              </div>

              {/* Cargo + Empresa */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                    Cargo <span className="text-red-400">*</span>
                  </label>
                  <input type="text" value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    placeholder="p.ej. Director de fotografía"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Empresa</label>
                  <input type="text" value={formData.company || ""}
                    onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                    placeholder="Razón social"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5" />
                </div>
              </div>

              {/* Departamento */}
              {formData.section !== "cast" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Departamento</label>
                  <DepartmentSelect value={formData.department}
                    onChange={(v) => setFormData({ ...formData, department: v })}
                    options={deptOptions} placeholder="Selecciona o escribe un departamento" />
                </div>
              )}

              {/* Cast: personaje + sesiones + salario */}
              {formData.section === "cast" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Personaje</label>
                    <input type="text" value={formData.character || ""}
                      onChange={(e) => setFormData({ ...formData, character: e.target.value })}
                      placeholder="Nombre del personaje"
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Nº sesiones</label>
                      <input type="number" min={0} value={formData.sessions ?? ""}
                        onChange={(e) => setFormData({ ...formData, sessions: e.target.value ? Number(e.target.value) : undefined })}
                        placeholder="0"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Salario / sesión (€)</label>
                      <input type="number" min={0} value={formData.salaryPerSession ?? ""}
                        onChange={(e) => setFormData({ ...formData, salaryPerSession: e.target.value ? Number(e.target.value) : undefined })}
                        placeholder="0.00"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5" />
                    </div>
                  </div>
                </>
              )}

              {/* Especialistas: igual que cast, por sesión */}
              {formData.section === "specialists" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Nº sesiones</label>
                    <input type="number" min={0} value={formData.sessions ?? ""}
                      onChange={(e) => setFormData({ ...formData, sessions: e.target.value ? Number(e.target.value) : undefined })}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Salario / sesión (€)</label>
                    <input type="number" min={0} value={formData.salaryPerSession ?? ""}
                      onChange={(e) => setFormData({ ...formData, salaryPerSession: e.target.value ? Number(e.target.value) : undefined })}
                      placeholder="0.00"
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5" />
                  </div>
                </div>
              )}

              {/* Técnicos: remuneración colapsable */}
              {formData.section === "technical" && (
                <SalarySection formData={formData} setFormData={setFormData} />
              )}

              {/* Email + Teléfono */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Email</label>
                  <input type="email" value={formData.email || ""}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="correo@ejemplo.com"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Teléfono</label>
                  <input type="tel" value={formData.phone || ""}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+34 600 000 000"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5" />
                </div>
              </div>

              {/* Fechas + Estado */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Fecha alta</label>
                  <input type="date" value={formData.startDate || ""}
                    onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5 bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Baja aprox.</label>
                  <input type="date" value={formData.endDateApprox || ""}
                    onChange={(e) => setFormData({ ...formData, endDateApprox: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5 bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Estado</label>
                  <CustomSelect value={formData.status}
                    onChange={(v) => setFormData({ ...formData, status: v as CrewMember["status"] })}
                    options={STATUS_MEMBER_OPTIONS} />
                </div>
              </div>

              {/* Notas */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Notas</label>
                <textarea value={formData.notes || ""}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="Observaciones, disponibilidad, condiciones especiales"
                  rows={2}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5 resize-none" />
              </div>

              <p className="text-xs text-slate-400 bg-slate-50 rounded-md px-3 py-2.5">
                Los datos fiscales completos (DNI, NSS, IRPF, cuenta bancaria) se gestionan en la ficha individual de cada miembro.
              </p>
            </div>
      </Modal>

      {/* ── Send Form Modal ──────────────────────────────────────────────────── */}
      <Modal open={!!formTarget} onClose={closeSendForm} title="Enviar ficha de alta"
        subtitle={formTarget ? `${formTarget.firstName} ${formTarget.lastName1} · ${formTarget.role}` : undefined}
        footer={!generatedResult ? (
          <><Button variant="ghost" onClick={closeSendForm}>Cancelar</Button>
          <Button variant="primary" onClick={handleGenerateForm} disabled={generatingForm}>
            {generatingForm ? <><Send size={14} className="animate-pulse" /> Generando…</> : <><Link2 size={14} /> Generar enlace y código</>}
          </Button></>
        ) : <Button onClick={closeSendForm}>Cerrar</Button>}>
        {formTarget && (
            <div className="space-y-5">
              {!generatedResult ? (
                <>
                  {/* Pre-filled preview */}
                  <div className="bg-slate-50 border border-slate-200 rounded-md divide-y divide-slate-100 text-[13px]">
                    {[
                      ["Nombre", `${formTarget.firstName} ${formTarget.lastName1}${formTarget.lastName2 ? " " + formTarget.lastName2 : ""}`],
                      formTarget.email ? ["Email", formTarget.email] : null,
                      formTarget.phone ? ["Teléfono", formTarget.phone] : null,
                      ["Cargo", formTarget.role],
                      formTarget.department ? ["Departamento", formTarget.department] : null,
                    ].filter((row): row is string[] => row !== null).map(([label, value]) => (
                      <div key={label} className="flex items-center justify-between px-4 py-2.5 gap-3">
                        <span className="text-xs text-slate-400 flex-shrink-0">{label}</span>
                        <span className="text-[13px] text-slate-700 text-right truncate">{value}</span>
                      </div>
                    ))}
                  </div>

                  {/* Optional message */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                      Mensaje para {formTarget.firstName} <span className="font-normal text-slate-400">(opcional)</span>
                    </label>
                    <textarea
                      value={formMessage}
                      onChange={(e) => setFormMessage(e.target.value)}
                      placeholder={`Hola ${formTarget.firstName}, adjunto la ficha de alta para ${projectName || "la producción"}. Rellena todos los campos y adjunta los documentos indicados. ¡Gracias!`}
                      rows={3}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[13px] focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5 resize-none"
                    />
                  </div>

                  <p className="text-xs text-slate-400 bg-amber-50 border border-amber-100 rounded-md px-3 py-2.5">
                    Se generará un enlace único y un código de 4 dígitos con caducidad (Configuración de equipo).
                  </p>
                </>
              ) : (
                /* Result */
                <div className="space-y-4">
                  <div className="text-center py-2">
                    <div className="w-12 h-12 rounded-lg flex items-center justify-center mx-auto mb-3" style={{ backgroundColor: "rgba(15,23,42,0.1)" }}>
                      <Check size={22} style={{ color: "#0F172A" }} />
                    </div>
                    <h3 className="text-base font-semibold text-slate-900">¡Ficha generada!</h3>
                    <p className="text-xs text-slate-500 mt-1">Comparte el enlace y el código con {formTarget.firstName}</p>
                  </div>

                  {/* PIN */}
                  <div className="bg-slate-900 rounded-lg p-5 text-center">
                    <p className="text-xs text-slate-400 mb-2 uppercase tracking-wider font-medium">Código de acceso</p>
                    <div className="flex items-center justify-center gap-2 mb-3">
                      {generatedResult.pin.split("").map((d, i) => (
                        <div key={i} className="w-12 h-14 bg-white/10 rounded-md flex items-center justify-center">
                          <span className="text-2xl font-bold text-white">{d}</span>
                        </div>
                      ))}
                    </div>
                    <button
                      onClick={() => copyToClipboard(generatedResult.pin, "pin")}
                      className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors mx-auto"
                    >
                      {copiedPin ? <Check size={11} className="text-emerald-400" /> : <ClipboardCopy size={11} />}
                      {copiedPin ? "Copiado" : "Copiar código"}
                    </button>
                  </div>

                  {/* URL */}
                  <div className="border border-slate-200 rounded-md p-4 space-y-2">
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Enlace del formulario</p>
                    <p className="text-xs text-slate-600 break-all font-mono bg-slate-50 rounded-lg px-2 py-1.5">{generatedResult.url}</p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => copyFormMessage(generatedResult.url, generatedResult.pin)}
                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 border border-slate-200 text-slate-700 rounded-lg text-xs font-medium hover:bg-slate-50 transition-colors"
                      >
                        {copiedUrl ? <Check size={12} className="text-emerald-500" /> : <ClipboardCopy size={12} />}
                        {copiedUrl ? "Copiado" : "Copiar mensaje"}
                      </button>
                      <a
                        href={generatedResult.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 text-slate-700 rounded-lg text-xs font-medium hover:bg-slate-50 transition-colors"
                      >
                        <ExternalLink size={12} /> Abrir
                      </a>
                    </div>
                  </div>

                  <p className="text-xs text-slate-400 text-center">
                    El código solo sirve para este formulario
                  </p>
                </div>
              )}
            </div>
        )}
      </Modal>

      {/* ── Crew List Modal ──────────────────────────────────────────────────── */}
      <Modal open={showCrewListModal} onClose={() => setShowCrewListModal(false)} title="Exportar Crew List"
        subtitle="Orden según configuración de equipo"
        footer={<><Button variant="ghost" onClick={() => setShowCrewListModal(false)}>Cancelar</Button>
          <Button variant="primary" onClick={handleExportPdf} disabled={exportingPdf || deptOrder.length === 0}>
            <FileDown size={14} /> {exportingPdf ? "Generando PDF…" : "Exportar PDF"}
          </Button></>}>
            <div className="space-y-1.5">
              {deptOrder.length === 0 ? (
                <p className="text-[13px] text-slate-400 text-center py-8">No hay miembros activos</p>
              ) : (
                deptOrder.map((dept, idx) => {
                  const count = crew.filter(
                    (m) =>
                      m.status !== "inactive" &&
                      (m.department?.trim() || CREW_SECTIONS[m.section].label) === dept
                  ).length;
                  return (
                    <div
                      key={dept}
                      className="flex items-center gap-3 px-3 py-3 bg-slate-50 border border-slate-200 rounded-md"
                    >
                      <span className="text-xs tabular-nums text-slate-300 w-5 text-right flex-shrink-0">{idx + 1}</span>

                      <div
                        className="w-0.5 h-8 rounded-full flex-shrink-0"
                        style={{ backgroundColor: "#0F172A" }}
                      />

                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-medium text-slate-900 truncate">{dept}</p>
                        <p className="text-xs text-slate-400">{count} miembro{count !== 1 ? "s" : ""}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <div className="mt-4 truncate rounded-lg border border-slate-200 px-3 py-2 text-xs tabular-nums text-slate-500">
              {projectName || "Proyecto"} · CREW LIST · {new Date().toLocaleDateString("es-ES")}
            </div>
      </Modal>

      {/* ── Confirm ──────────────────────────────────────────────────────────── */}
      <Modal open={!!confirmDialog} onClose={() => setConfirmDialog(null)} title={confirmDialog?.title || ""}
        footer={<><Button variant="ghost" onClick={() => setConfirmDialog(null)}>Cancelar</Button>
          <Button variant={confirmDialog?.danger ? "danger" : "primary"} onClick={() => confirmDialog?.onConfirm()}>{confirmDialog?.confirmLabel || "Confirmar"}</Button></>}>
        <p className="text-[13px] text-slate-600">{confirmDialog?.message}</p>
      </Modal>
    </Page>
  );
}
