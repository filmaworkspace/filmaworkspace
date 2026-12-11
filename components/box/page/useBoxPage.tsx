"use client";
// Estado y acciones de la página de Cajas. Las vistas lo leen con useBox().
import { errorText } from "@/lib/toast";
import { toast as appToast } from "@/lib/toast";
import { type BoxTab } from "@/components/box/TodayPanel";
import { syncBudget } from "@/lib/ledgerClient";
import { sendEnvelopeToApproval } from "@/lib/boxApproval";
import { type SearchField } from "@/components/SearchBar";
import { matchCode, matchWords } from "@/lib/search";
import { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { auth, db, storage } from "@/lib/firebase";
import { addDoc, collection, deleteDoc, doc, getDocs, getDoc, onSnapshot, orderBy, query, setDoc, Timestamp, updateDoc, where, writeBatch } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { Send } from "lucide-react";
import { strFromU8, unzipSync } from "fflate";
import { useAccountingPermissions } from "@/hooks/useAccountingPermissions";
import { useBodyScrollLock } from "@/hooks/useBodyScrollLock";
import { type Box, type Envelope, type ConflictType, type LinkedCharge, type BoxExpense, type BoxSupplier, type AdvanceEntry, type TransferEnvelope, type TransferExpense, type SubAccount, capitalizeSupplierName, CONFLICT_CONFIG, type MainTab } from "./types";

export function useBoxPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = params?.id as string;
  const { loading: permissionsLoading } = useAccountingPermissions(projectId);

  // Common State
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [userName, setUserName] = useState("");
  const [projectName, setProjectName] = useState("");
  const [hasAccess, setHasAccess] = useState(false);
  const [accessError, setAccessError] = useState("");
  const [mainTab, setMainTab] = useState<MainTab>("hoy");
  const [inboxCount, setInboxCount] = useState(0);
  const [showReconcile, setShowReconcile] = useState(false);
  useEffect(() => {
    if (!projectId) return;
    return onSnapshot(query(collection(db, `projects/${projectId}/boxInbox`), where("status", "==", "new")), (s) => setInboxCount(s.size), () => setInboxCount(0));
  }, [projectId]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [subAccounts, setSubAccounts] = useState<SubAccount[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  // Búsqueda dentro de un sobre de tarjeta
  const [envSearch, setEnvSearch] = useState("");
  const [trfSearch, setTrfSearch] = useState("");
  const [trfField, setTrfField] = useState<"all" | "supplier" | "account" | "amount">("all");
  const [envField, setEnvField] = useState<"all" | "number" | "supplier" | "account" | "amount">("all");
  const [envStatus, setEnvStatus] = useState<"all" | "pending" | "reviewed" | "conflict" | "nodoc">("all");
  const ENV_FIELDS: SearchField<"all" | "number" | "supplier" | "account" | "amount">[] = [
    { value: "all", label: "Buscar en todo", placeholder: "Nº, proveedor o cuenta" },
    { value: "number", label: "Nº de gasto", placeholder: "Ej. TP-02-T01", mono: true },
    { value: "supplier", label: "Proveedor", placeholder: "Nombre o NIF" },
    { value: "account", label: "Cuenta", placeholder: "Ej. 04.02", mono: true },
    { value: "amount", label: "Importe", placeholder: "50 · >100 · 20-80", mono: true },
  ];
  const [nextTransferNumber, setNextTransferNumber] = useState(1);

  // Export config (demo / preview — no conectado todavía a ningún servicio real)
  const [showExportConfigModal, setShowExportConfigModal] = useState(false);
  const [exportConfig, setExportConfig] = useState({
    providerName: "",
    format: "csv" as "csv" | "excel" | "api",
    frequency: "manual" as "manual" | "daily" | "weekly",
    mapCategories: true,
    mapReceipts: true,
  });

  // PLEO State
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [envelopes, setEnvelopes] = useState<Envelope[]>([]);
  const [expenses, setExpenses] = useState<BoxExpense[]>([]);
  const [cardSuppliers, setBoxSuppliers] = useState<BoxSupplier[]>([]);
  const [selectedBox, setSelectedBox] = useState<Box | null>(null);
  const [selectedEnvelope, setSelectedEnvelope] = useState<Envelope | null>(null);
  const [showCreateBoxModal, setShowCreateBoxModal] = useState(false);
  const [showEditBoxModal, setShowEditBoxModal] = useState(false);
  const [showDeleteBoxModal, setShowDeleteBoxModal] = useState(false);
  const [showCreateEnvelopeModal, setShowCreateEnvelopeModal] = useState(false);
  const [showDeleteEnvelopeModal, setShowDeleteEnvelopeModal] = useState<Envelope | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showReceiptImportModal, setShowReceiptImportModal] = useState(false);
  const [receiptFiles, setReceiptFiles] = useState<File[]>([]);
  const [uploadingReceipts, setUploadingReceipts] = useState(false);
  const [showManualExpenseModal, setShowManualExpenseModal] = useState(false);
  const [cardExpensesList, setCardExpensesList] = useState<Array<{
    id: string; type: "invoice" | "ticket"; supplier: string; supplierTaxId: string;
    supplierNumber: string; date: string; irpfRate: number; file: File | null;
    items: Array<{ id: string; subAccountCode: string; subAccountDescription: string; description: string; baseAmount: number; vatRate: number; }>;
  }>>([]);
  const [manualExpenseSaving, setManualExpenseSaving] = useState(false);
  const [showCardTypeDropdown, setShowCardTypeDropdown] = useState<number | null>(null);
  const [cardTypeDropdownPos, setCardTypeDropdownPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const [showCardAccountSelector, setShowCardAccountSelector] = useState(false);
  const [cardAccountSearch, setCardAccountSearch] = useState("");
  const [cardAccountSelectorPos, setCardAccountSelectorPos] = useState<{ top: number; left: number } | null>(null);
  const [editingCardExpenseIndex, setEditingCardExpenseIndex] = useState<number | null>(null);
  const [boxForm, setBoxForm] = useState({ name: "", code: "", department: "" });
  const [editBoxForm, setEditBoxForm] = useState({ name: "", code: "" });
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<any[]>([]);
  const [importing, setImporting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Expense drawer
  const [drawerExpense, setDrawerExpense] = useState<BoxExpense | null>(null);
  const [drawerShowPreview, setDrawerShowPreview] = useState(false);
  const [drawerForm, setDrawerForm] = useState({
    supplier: "", supplierTaxId: "", supplierNumber: "",
    subAccountCode: "", subAccountDescription: "", description: "",
    date: "", baseAmount: "", vatAmount: "", irpfRate: "", irpfAmount: "", totalAmount: "",
    conflictType: "" as ConflictType | "",
    conflictNote: "",
  });
  const [drawerSaving, setDrawerSaving] = useState(false);
  const [drawerItems, setDrawerItems] = useState<Array<{
    id: string; subAccountCode: string; subAccountDescription: string;
    description: string; baseAmount: number; vatRate: number;
  }>>([]);
  // Linked charges for invoice_covers_multiple
  const [drawerLinkedCharges, setDrawerLinkedCharges] = useState<LinkedCharge[]>([]);
  const [showDrawerAccountSelector, setShowDrawerAccountSelector] = useState(false);
  const [drawerAccountSearch, setDrawerAccountSearch] = useState("");
  const [drawerAccountSelectorItemIdx, setDrawerAccountSelectorItemIdx] = useState<number | null>(null);

  // FORM SUBMISSIONS State (box_request)
  const [formSubmissions, setFormSubmissions] = useState<{
    id: string; requesterName: string; createdByName: string; submittedAt: Date;
    totalAmount: number; expenseCount: number; importedToEnvelopeId?: string | null;
    targetEnvelopeId?: string | null;
    expenses: { description: string; amount: number; fileUrl?: string; fileName?: string }[];
    notes?: string;
  }[]>([]);
  const [showSendBoxFormModal, setShowSendBoxFormModal] = useState(false);
  const [boxFormRequesterName, setBoxFormRequesterName] = useState("");
  const [boxFormMessage, setBoxFormMessage] = useState("");
  const [boxFormTargetEnvelopeId, setBoxFormTargetEnvelopeId] = useState("");
  const [generatingBoxForm, setGeneratingBoxForm] = useState(false);
  const [generatedBoxResult, setGeneratedBoxResult] = useState<{ url: string; pin: string } | null>(null);
  const [copiedBoxUrl, setCopiedBoxUrl] = useState(false);
  const [copiedBoxPin, setCopiedBoxPin] = useState(false);
  const [volcandoFormId, setVolcandoFormId] = useState<string | null>(null);
  const [showVolcarModal, setShowVolcarModal] = useState<string | null>(null);
  const [showVolcadas, setShowVolcadas] = useState(false);
  const [volcarTargetEnvelopeId, setVolcarTargetEnvelopeId] = useState("");
  const [showVolcarEnvDropdown, setShowVolcarEnvDropdown] = useState(false);
  // Per-expense completion data when volcando (codificación: proveedor real,
  // no la persona que solicitó — factura/ticket, cuenta(s) de presupuesto, IVA, IRPF)
  const [volcarExpenseData, setVolcarExpenseData] = useState<Array<{
    supplier: string;
    supplierTaxId: string;
    type: "invoice" | "ticket";
    date: string;
    irpfRate: number;
    items: Array<{
      id: string;
      subAccountCode: string;
      subAccountDescription: string;
      baseAmount: number;
      vatRate: number;
      showSubAccountDropdown: boolean;
      subAccountSearch: string;
    }>;
  }>>([]);
  const [showVolcarSupplierDropdown, setShowVolcarSupplierDropdown] = useState<number | null>(null);
  const [volcarSupplierDropdownPos, setVolcarSupplierDropdownPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const [volcarAccountDropdownPos, setVolcarAccountDropdownPos] = useState<{ top: number; left: number; width: number } | null>(null);

  // TRANSFERS State
  const [transferEnvelopes, setTransferEnvelopes] = useState<TransferEnvelope[]>([]);
  const [transferExpenses, setTransferExpenses] = useState<TransferExpense[]>([]);
  const [selectedTransferEnvelope, setSelectedTransferEnvelope] = useState<TransferEnvelope | null>(null);
  const [showCreateTransferEnvelopeModal, setShowCreateTransferEnvelopeModal] = useState(false);
  const [showDeleteTransferEnvelopeModal, setShowDeleteTransferEnvelopeModal] = useState<TransferEnvelope | null>(null);
  // Firmas del sobre abierto en vivo (se firman en el móvil del cajero)
  const selTrfId = selectedTransferEnvelope?.id;
  useEffect(() => {
    if (!selTrfId || !projectId) return;
    return onSnapshot(doc(db, `projects/${projectId}/transferEnvelopes`, selTrfId), (snap) => {
      const d = snap.data();
      if (!d) return;
      setSelectedTransferEnvelope((cur) => (cur && cur.id === selTrfId ? ({ ...cur, signatures: d.signatures, signatureRequests: d.signatureRequests } as any) : cur));
    });
  }, [selTrfId, projectId]);
  const [showAddExpenseModal, setShowAddExpenseModal] = useState(false);
  const [showSettleModal, setShowSettleModal] = useState(false);
  const [showAddAdvanceModal, setShowAddAdvanceModal] = useState(false);
  const [advanceForm, setAdvanceForm] = useState({
    amount: "", method: "bank" as "bank" | "cash", date: new Date().toISOString().slice(0, 10),
    iban: "", proofFile: null as File | null,
  });
  const [addingAdvance, setAddingAdvance] = useState(false);
  const [transferEnvelopeForm, setTransferEnvelopeForm] = useState({
    notes: "", personName: "", personDepartment: "",
  });
  const [expensesList, setExpensesList] = useState<Array<{
    id: string; type: "invoice" | "ticket"; supplier: string; supplierTaxId: string;
    date: string; irpfRate: number; file: File | null;
    items: Array<{ id: string; subAccountCode: string; subAccountDescription: string; description: string; baseAmount: number; vatRate: number; }>;
  }>>([]);
  const [settleForm, setSettleForm] = useState({ reference: "", proofFile: null as File | null });

  // Bloquea el scroll de la página de detrás mientras cualquiera de los
  // modales a pantalla completa de esta página está abierto (un solo lock,
  // vale para todos: da igual cuál esté abierto). Los selectores de cuenta
  // anclados (showAccountSelector/showCardAccountSelector) no cuentan: son
  // paneles pequeños, no modales a pantalla completa con su propio scroll.
  useBodyScrollLock(
    showCreateBoxModal || showEditBoxModal || showDeleteBoxModal || showCreateEnvelopeModal ||
    !!showDeleteEnvelopeModal || showManualExpenseModal || showImportModal || showReceiptImportModal ||
    showCreateTransferEnvelopeModal || !!showDeleteTransferEnvelopeModal || showAddExpenseModal ||
    showSettleModal || showAddAdvanceModal || showSendBoxFormModal || !!showVolcarModal || showExportConfigModal
  );

  // Dropdowns
  const [showDepartmentDropdown, setShowDepartmentDropdown] = useState(false);
  const [showExpenseDepartmentDropdown, setShowExpenseDepartmentDropdown] = useState(false);
  const [showAccountSelector, setShowAccountSelector] = useState(false);
  const [accountSearchTerm, setAccountSearchTerm] = useState("");
  const [accountSelectorPos, setAccountSelectorPos] = useState<{ top: number; left: number } | null>(null);
  const [editingExpenseIndex, setEditingExpenseIndex] = useState<number | null>(null);
  const [showTypeDropdown, setShowTypeDropdown] = useState<number | null>(null);
  const [typeDropdownPos, setTypeDropdownPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const [showExpenseSupplierDropdown, setShowExpenseSupplierDropdown] = useState<number | null>(null);
  const [expenseSupplierDropdownPos, setExpenseSupplierDropdownPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const departmentDropdownRef = useRef<HTMLDivElement>(null);
  const expenseDepartmentDropdownRef = useRef<HTMLDivElement>(null);
  const accountSelectorRef = useRef<HTMLDivElement>(null);

  // Utils
  const showToast = (type: "success" | "error" | "warning" | "info", message: string) => { if (type === "error") appToast.error(message); else appToast[type](message); };

  // Desde el panel «Hoy»: abre la pestaña y, si se indica, el sobre.
  const goTo = (tab: BoxTab, target?: { kind: "card" | "transfer"; id: string; cardId?: string }) => {
    setSearchTerm("");
    setSelectedBox(null); setSelectedEnvelope(null); setSelectedTransferEnvelope(null);
    setMainTab(tab);
    if (target?.kind === "card") {
      const env = envelopes.find((e) => e.id === target.id);
      const box = boxes.find((b) => b.id === (target.cardId || env?.boxId));
      if (box) setSelectedBox(box);
      if (env) setSelectedEnvelope(env);
    } else if (target?.kind === "transfer") {
      const env = transferEnvelopes.find((e) => e.id === target.id);
      if (env) setSelectedTransferEnvelope(env);
    }
  };
  const fmt = (n: number) =>
    new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(n || 0);
  const fmtDate = (date: Date | any) => {
    if (!date) return "-";
    const d = date.toDate ? date.toDate() : new Date(date);
    return new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
  };

  // Effects
  useEffect(() => {
    const unsub = auth.onAuthStateChanged(user => {
      if (!user) router.push("/");
      else { setUserId(user.uid); setUserName(user.displayName || user.email || "Usuario"); }
    });
    return () => unsub();
  }, [router]);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (departmentDropdownRef.current && !departmentDropdownRef.current.contains(e.target as Node))
        setShowDepartmentDropdown(false);
      if (expenseDepartmentDropdownRef.current && !expenseDepartmentDropdownRef.current.contains(e.target as Node))
        setShowExpenseDepartmentDropdown(false);
      if (accountSelectorRef.current && !accountSelectorRef.current.contains(e.target as Node))
        setShowAccountSelector(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  useEffect(() => {
    if (userId && projectId && !permissionsLoading) loadData();
  }, [userId, projectId, permissionsLoading]);

  // ─── Load Data ───────────────────────────────────────────────────────────────
  const loadData = async () => {
    // Cada cambio en cajas recarga la página: es el momento de recalcular el
    // presupuesto desde los documentos (lib/budgetLedger). No bloquea la carga.
    syncBudget(projectId);
    try {
      setLoading(true);
      const ups = await getDoc(doc(db, `userProjects/${userId}/projects/${projectId}`));
      if (!ups.exists()) { setAccessError("No tienes acceso a este proyecto"); setLoading(false); return; }
      if (!ups.data().permissions?.accounting) { setAccessError("No tienes permisos de contabilidad"); setLoading(false); return; }

      // Verificar nivel de acceso BOX — solo visitor, accounting y accounting_extended
      const memberSnap = await getDoc(doc(db, `projects/${projectId}/members`, userId!));
      if (memberSnap.exists()) {
        const level = memberSnap.data().accountingAccessLevel || "user";
        const boxLevels = ["visitor", "accounting", "accounting_extended"];
        if (!boxLevels.includes(level)) {
          setAccessError("Tu nivel de acceso no incluye el módulo BOX. Contacta con el administrador del proyecto.");
          setLoading(false);
          return;
        }
      }

      setHasAccess(true);

      const projectDoc = await getDoc(doc(db, `projects/${projectId}`));
      if (projectDoc.exists()) {
        setDepartments(projectDoc.data().departments || []);
        setNextTransferNumber(projectDoc.data().nextTransferNumber || 1);
        setProjectName(projectDoc.data().name || "");
      }

      const accountsSnap = await getDocs(query(collection(db, `projects/${projectId}/accounts`), orderBy("code")));
      const allSubAccounts: SubAccount[] = [];
      for (const accDoc of accountsSnap.docs) {
        const accData = accDoc.data();
        const subSnap = await getDocs(query(
          collection(db, `projects/${projectId}/accounts/${accDoc.id}/subaccounts`), orderBy("code")
        ));
        subSnap.docs.forEach(subDoc => {
          const subData = subDoc.data();
          allSubAccounts.push({
            id: subDoc.id, code: subData.code || "", description: subData.description || "",
            accountId: accDoc.id, accountCode: accData.code || "", accountDescription: accData.description || "",
          });
        });
      }
      setSubAccounts(allSubAccounts);

      const boxesSnap = await getDocs(query(collection(db, `projects/${projectId}/cards`), orderBy("name")));
      setBoxes(boxesSnap.docs.map(d => ({
        id: d.id, ...d.data(), createdAt: d.data().createdAt?.toDate() || new Date(),
      })) as Box[]);

      const envSnap = await getDocs(query(collection(db, `projects/${projectId}/cardEnvelopes`), orderBy("createdAt", "desc")));
      setEnvelopes(envSnap.docs.map(d => ({
        id: d.id, ...d.data(),
        createdAt: d.data().createdAt?.toDate() || new Date(),
        closedAt: d.data().closedAt?.toDate(),
      })) as Envelope[]);

      const expSnap = await getDocs(query(collection(db, `projects/${projectId}/cardExpenses`), orderBy("date", "desc")));
      setExpenses(expSnap.docs.map(d => ({
        id: d.id, ...d.data(),
        date: d.data().date?.toDate() || new Date(),
        reviewedAt: d.data().reviewedAt?.toDate(),
      })) as BoxExpense[]);

      const supSnap = await getDocs(collection(db, `projects/${projectId}/cardSuppliers`));
      setBoxSuppliers(supSnap.docs.map(d => ({ taxId: d.id, ...d.data() })) as BoxSupplier[]);

      const trfEnvSnap = await getDocs(query(collection(db, `projects/${projectId}/transferEnvelopes`), orderBy("createdAt", "desc")));
      setTransferEnvelopes(trfEnvSnap.docs.map(d => ({
        id: d.id, ...d.data(),
        createdAt: d.data().createdAt?.toDate() || new Date(),
        settledAt: d.data().settledAt?.toDate(),
        advances: (d.data().advances || []).map((a: any) => ({ ...a, addedAt: a.addedAt?.toDate?.() || new Date() })),
      })) as TransferEnvelope[]);

      const trfExpSnap = await getDocs(query(collection(db, `projects/${projectId}/transferExpenses`), orderBy("createdAt", "desc")));
      setTransferExpenses(trfExpSnap.docs.map(d => ({
        id: d.id, ...d.data(), createdAt: d.data().createdAt?.toDate() || new Date(),
      })) as TransferExpense[]);

      // Load submitted box_request forms for this project
      const formsSnap = await getDocs(query(
        collection(db, "forms"),
        where("projectId", "==", projectId),
        where("type", "==", "box_request"),
        where("status", "==", "submitted"),
        orderBy("submittedAt", "desc"),
      ));
      setFormSubmissions(formsSnap.docs.map(d => {
        const v = d.data();
        const rd = v.responseData || {};
        return {
          id: d.id,
          requesterName: rd.requesterName || v.prefilled?.requesterName || "—",
          createdByName: v.createdByName || "",
          submittedAt: v.submittedAt?.toDate() || new Date(),
          totalAmount: rd.totalAmount || 0,
          expenseCount: (rd.expenses || []).length,
          importedToEnvelopeId: v.importedToEnvelopeId ?? null,
          targetEnvelopeId: v.targetEnvelopeId ?? null,
          expenses: rd.expenses || [],
          notes: rd.notes || "",
        };
      }));

    } catch (e) {
      console.error(e);
      showToast("error", "No se ha podido cargar datos");
    } finally {
      setLoading(false);
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════════
  // PLEO FUNCTIONS
  // ═══════════════════════════════════════════════════════════════════════════════

  // ─── Expense Drawer helpers ──────────────────────────────────────────────────
  const openDrawer = (expense: BoxExpense, showPreview = false) => {
    setDrawerExpense(expense);
    setDrawerShowPreview(showPreview);
    setDrawerForm({
      supplier: expense.supplier,
      supplierTaxId: expense.supplierTaxId || "",
      supplierNumber: expense.supplierNumber || "",
      subAccountCode: expense.subAccountCode || "",
      subAccountDescription: expense.subAccountDescription || "",
      description: expense.description || "",
      date: expense.date instanceof Date
        ? expense.date.toLocaleDateString("es-ES")
        : (expense.date as any)?.toDate?.()?.toLocaleDateString("es-ES") ?? "",
      baseAmount: String(expense.baseAmount ?? ""),
      vatAmount: String(expense.vatAmount ?? ""),
      irpfRate: String(expense.irpfRate ?? ""),
      irpfAmount: String(expense.irpfAmount ?? ""),
      totalAmount: String(expense.totalAmount ?? ""),
      conflictType: expense.conflictType ?? "",
      conflictNote: expense.conflictNote ?? "",
    });
    const items = expense.items && expense.items.length > 0
      ? expense.items.map((it: any, i: number) => ({
          id: crypto.randomUUID(),
          subAccountCode: it.subAccountCode ?? (i === 0 ? expense.subAccountCode || "" : ""),
          subAccountDescription: it.subAccountDescription ?? (i === 0 ? expense.subAccountDescription || "" : ""),
          description: it.description ?? (i === 0 ? expense.description || "" : ""),
          baseAmount: it.baseAmount || 0,
          vatRate: it.vatRate ?? 21,
        }))
      : [{ id: crypto.randomUUID(), subAccountCode: expense.subAccountCode || "",
           subAccountDescription: expense.subAccountDescription || "",
           description: expense.description || "",
           baseAmount: expense.baseAmount || 0, vatRate: 21 }];
    setDrawerItems(items);
    setDrawerLinkedCharges(expense.linkedCharges || []);
    setDrawerAccountSearch("");
    setShowDrawerAccountSelector(false);
    setDrawerAccountSelectorItemIdx(null);
  };

  const closeDrawer = () => {
    setDrawerExpense(null);
    setDrawerShowPreview(false);
    setShowDrawerAccountSelector(false);
  };

  const handleSaveDrawer = async () => {
    if (!drawerExpense) return;
    setDrawerSaving(true);
    try {
      const newSupplier = drawerForm.supplier.trim();
      const cif = drawerForm.supplierTaxId.trim();
      if (cif && newSupplier && newSupplier !== drawerExpense.supplier) {
        await setDoc(doc(db, `projects/${projectId}/cardSuppliers`, cif),
          { taxId: cif, name: newSupplier, originalName: drawerExpense.supplier, updatedAt: Timestamp.now() },
          { merge: true });
        setBoxSuppliers(prev => {
          const without = prev.filter(s => s.taxId !== cif);
          return [...without, { taxId: cif, name: newSupplier, originalName: drawerExpense.supplier }];
        });
      }
      const irpfRate   = parseFloat(drawerForm.irpfRate) || 0;
      const baseAmount = drawerItems.reduce((s, it) => s + (it.baseAmount || 0), 0);
      const vatAmount  = drawerItems.reduce((s, it) =>
        s + Math.round((it.baseAmount || 0) * (it.vatRate || 0) / 100 * 100) / 100, 0);
      const irpfAmount = Math.round(baseAmount * irpfRate / 100 * 100) / 100;
      const totalAmount = Math.round((baseAmount + vatAmount - irpfAmount) * 100) / 100;
      const first = drawerItems[0] ?? { subAccountCode: "", subAccountDescription: "", description: "" };
      const updates: any = {
        supplier: drawerForm.supplier.trim(),
        supplierTaxId: drawerForm.supplierTaxId.trim(),
        supplierNumber: drawerForm.supplierNumber.trim(),
        subAccountCode: first.subAccountCode,
        subAccountDescription: first.subAccountDescription,
        description: first.description,
        baseAmount, vatAmount, irpfRate, irpfAmount, totalAmount,
        items: drawerItems.map(it => ({
          subAccountCode: it.subAccountCode,
          subAccountDescription: it.subAccountDescription,
          description: it.description,
          baseAmount: it.baseAmount,
          vatRate: it.vatRate,
          vatAmount: Math.round((it.baseAmount || 0) * (it.vatRate || 0) / 100 * 100) / 100,
        })),
        conflictType: drawerForm.conflictType || null,
        conflictNote: drawerForm.conflictNote.trim(),
        linkedCharges: drawerLinkedCharges,
      };
      if (drawerForm.date) {
        const parts = drawerForm.date.split("/");
        if (parts.length === 3) {
          updates.date = Timestamp.fromDate(new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0])));
        }
      }
      await updateDoc(doc(db, `projects/${projectId}/cardExpenses`, drawerExpense.id), updates);
      showToast("success", "Gasto actualizado");
      closeDrawer();
      loadData();
    } catch { showToast("error", "No se ha podido guardar"); } finally { setDrawerSaving(false); }
  };

  // Resolve: only for resolvable conflicts (missing_document)
  const handleResolveConflict = async () => {
    if (!drawerExpense) return;
    setDrawerSaving(true);
    try {
      await updateDoc(doc(db, `projects/${projectId}/cardExpenses`, drawerExpense.id), {
        conflictType: null, conflictNote: "",
        conflictResolvedAt: Timestamp.now(), conflictResolvedBy: userId, conflictResolvedByName: userName,
      });
      showToast("success", "Incidencia resuelta");
      closeDrawer();
      loadData();
    } catch { showToast("error", "No se ha podido resolver incidencia"); } finally { setDrawerSaving(false); }
  };

  // Annotate: for non-resolvable conflicts — saves note + timestamp but keeps conflictType
  const handleAnnotateConflict = async () => {
    if (!drawerExpense) return;
    setDrawerSaving(true);
    try {
      await updateDoc(doc(db, `projects/${projectId}/cardExpenses`, drawerExpense.id), {
        conflictNote: drawerForm.conflictNote.trim(),
        linkedCharges: drawerLinkedCharges,
        conflictAnnotatedAt: Timestamp.now(),
        conflictAnnotatedBy: userId,
        conflictAnnotatedByName: userName,
      });
      showToast("success", "Incidencia anotada para cuadre");
      closeDrawer();
      loadData();
    } catch { showToast("error", "No se ha podido anotar incidencia"); } finally { setDrawerSaving(false); }
  };

  const handleCreateBox = async () => {
    if (!boxForm.name.trim() || !boxForm.code.trim()) return showToast("error", "Nombre y código obligatorios");
    if (boxes.some(b => b.code.toUpperCase() === boxForm.code.toUpperCase())) return showToast("error", "Código ya en uso");
    setSaving(true);
    try {
      await addDoc(collection(db, `projects/${projectId}/cards`), {
        name: boxForm.name.trim(), code: boxForm.code.toUpperCase().trim(),
        department: boxForm.department || "",
        nextInvoiceNumber: 1, nextTicketNumber: 1, nextEnvelopeNumber: 1,
        createdAt: Timestamp.now(), createdBy: userId, createdByName: userName,
      });
      showToast("success", "Caja creada");
      setShowCreateBoxModal(false);
      setBoxForm({ name: "", code: "", department: "" });
      loadData();
    } catch { showToast("error", "No se ha podido crear caja"); } finally { setSaving(false); }
  };

  const handleEditBox = async () => {
    if (!selectedBox || !editBoxForm.name.trim() || !editBoxForm.code.trim()) return;
    if (boxes.some(b => b.id !== selectedBox.id && b.code.toUpperCase() === editBoxForm.code.toUpperCase()))
      return showToast("error", "Código ya en uso");
    setSaving(true);
    try {
      await updateDoc(doc(db, `projects/${projectId}/cards`, selectedBox.id), {
        name: editBoxForm.name.trim(), code: editBoxForm.code.toUpperCase().trim(),
      });
      showToast("success", "Caja actualizada");
      setShowEditBoxModal(false);
      loadData();
    } catch { showToast("error", "No se ha podido actualizar"); } finally { setSaving(false); }
  };

  const canDeleteBox = (box: Box) =>
    !expenses.filter(e => e.boxId === box.id).some(e => e.status === "reviewed" || e.status === "accounted");

  const handleDeleteBox = async () => {
    if (!selectedBox) return;
    setSaving(true);
    try {
      const batch = writeBatch(db);
      expenses.filter(e => e.boxId === selectedBox.id).forEach(e =>
        batch.delete(doc(db, `projects/${projectId}/cardExpenses`, e.id)));
      envelopes.filter(e => e.boxId === selectedBox.id).forEach(e =>
        batch.delete(doc(db, `projects/${projectId}/cardEnvelopes`, e.id)));
      batch.delete(doc(db, `projects/${projectId}/cards`, selectedBox.id));
      await batch.commit();
      showToast("success", "Caja eliminada");
      setShowDeleteBoxModal(false);
      setSelectedBox(null);
      loadData();
    } catch { showToast("error", "No se ha podido eliminar caja"); } finally { setSaving(false); }
  };

  const handleCreateEnvelope = async () => {
    if (!selectedBox) return;
    setSaving(true);
    try {
      const num = selectedBox.nextEnvelopeNumber || 1;
      const displayNumber = `BOX-${selectedBox.code}${String(num).padStart(3, "0")}`;
      await addDoc(collection(db, `projects/${projectId}/cardEnvelopes`), {
        boxId: selectedBox.id, boxCode: selectedBox.code, number: num, displayNumber,
        status: "open", totalBase: 0, totalVat: 0, totalAmount: 0,
        expenseCount: 0, reviewedCount: 0,
        nextInvoiceNumber: 1, nextTicketNumber: 1,
        createdAt: Timestamp.now(), createdBy: userId, createdByName: userName,
      });
      await updateDoc(doc(db, `projects/${projectId}/cards`, selectedBox.id), {
        nextEnvelopeNumber: num + 1,
      });
      showToast("success", `Sobre ${displayNumber} creado`);
      setShowCreateEnvelopeModal(false);
      loadData();
    } catch { showToast("error", "No se ha podido crear sobre"); } finally { setSaving(false); }
  };

  const canDeleteEnvelope = (envelope: Envelope) =>
    !expenses.filter(e => e.envelopeId === envelope.id).some(e => e.status === "reviewed" || e.status === "accounted");

  const handleDeleteEnvelope = async (envelope: Envelope) => {
    setSaving(true);
    try {
      const batch = writeBatch(db);
      expenses.filter(e => e.envelopeId === envelope.id).forEach(e =>
        batch.delete(doc(db, `projects/${projectId}/cardExpenses`, e.id)));
      batch.delete(doc(db, `projects/${projectId}/cardEnvelopes`, envelope.id));
      await batch.commit();
      showToast("success", "Sobre eliminado");
      setShowDeleteEnvelopeModal(null);
      if (selectedEnvelope?.id === envelope.id) setSelectedEnvelope(null);
      loadData();
    } catch { showToast("error", "No se ha podido eliminar sobre"); } finally { setSaving(false); }
  };

  // ── Parser XLSX ──────────────────────────────────────────────────────────────
  const parsePleoExcel = async (file: File): Promise<any[]> => {
    const ab = await file.arrayBuffer();
    const zip = unzipSync(new Uint8Array(ab));

    const readEntry = (name: string): string | null => {
      const entry = zip[name];
      return entry ? strFromU8(entry) : null;
    };

    // 1. SharedStrings
    const sharedStrings: string[] = [];
    const ssXml = readEntry("xl/sharedStrings.xml");
    if (ssXml) {
      let ssp = 0;
      while (true) {
        const siS = ssXml.indexOf("<si>", ssp);
        if (siS < 0) break;
        const siE = ssXml.indexOf("</si>", siS);
        if (siE < 0) break;
        const siContent = ssXml.substring(siS + 4, siE);
        let text = "";
        let tp = 0;
        while (true) {
          const tS = siContent.indexOf("<t", tp);
          if (tS < 0) break;
          const tTagE = siContent.indexOf(">", tS);
          if (tTagE < 0) break;
          const tE = siContent.indexOf("</t>", tTagE);
          if (tE < 0) break;
          text += siContent.substring(tTagE + 1, tE);
          tp = tE + 4;
        }
        sharedStrings.push(text);
        ssp = siE + 5;
      }
    }

    // 2. Sheet
    const sheetXml = readEntry("xl/worksheets/sheet1.xml");
    if (!sheetXml) throw new Error("No se encontró la hoja de cálculo en el XLSX");
    const rowBlocks: string[] = [];
    { let rp = 0;
      while (true) {
        const rs = sheetXml.indexOf("<row", rp);
        if (rs < 0) break;
        const re = sheetXml.indexOf("</row>", rs);
        if (re < 0) break;
        rowBlocks.push(sheetXml.substring(rs, re + 6));
        rp = re + 6;
      }
    }
    if (rowBlocks.length < 2) throw new Error("El archivo no contiene filas de datos");

    const parseRow = (rowXml: string): Record<string, string> => {
      const result: Record<string, string> = {};
      let pos = 0;
      while (true) {
        const cStart = rowXml.indexOf("<c ", pos);
        if (cStart < 0) break;
        const cEnd = rowXml.indexOf(">", cStart);
        if (cEnd < 0) break;
        const tag = rowXml.substring(cStart + 1, cEnd);
        const rIdx = tag.indexOf(" r=");
        if (rIdx < 0) { pos = cEnd + 1; continue; }
        let ci = rIdx + 3;
        if (tag[ci] === '"' || tag[ci] === "'") ci++;
        let col = "";
        while (ci < tag.length && tag[ci] >= "A" && tag[ci] <= "Z") col += tag[ci++];
        if (!col) { pos = cEnd + 1; continue; }
        const tIdx = tag.indexOf(" t=");
        const isShared = tIdx >= 0 && tag.substring(tIdx + 3).replace(/^["']/, "")[0] === "s";
        const closeIdx = rowXml.indexOf("</c>", cEnd);
        if (closeIdx < 0) break;
        const inner = rowXml.substring(cEnd + 1, closeIdx);
        const vO = inner.indexOf("<v>"), vC = inner.indexOf("</v>");
        let v = vO >= 0 && vC > vO ? inner.substring(vO + 3, vC).trim() : "";
        if (isShared && v !== "") v = sharedStrings[parseInt(v, 10)] ?? v;
        result[col] = v;
        pos = closeIdx + 4;
      }
      return result;
    };

    const colToHeader = parseRow(rowBlocks[0]);

    // 3. Group rows by RECIBO PLEO
    const grouped: Record<string, Record<string, string>[]> = {};
    for (let i = 1; i < rowBlocks.length; i++) {
      const raw = parseRow(rowBlocks[i]);
      const record: Record<string, string> = {};
      for (const [col, val] of Object.entries(raw)) {
        const h = colToHeader[col]; if (h) record[h] = val;
      }
      const id = record["RECIBO PLEO"];
      if (!id) continue;
      (grouped[id] ??= []).push(record);
    }

    // 4. Build result — FIX: each item reads its own subAccountCode from its row
    const pn = (v?: string) => parseFloat((v ?? "0").replace(",", ".")) || 0;
    const result: any[] = [];

    for (const [receiptId, records] of Object.entries(grouped)) {
      const first = records[0];
      const type: "ticket" | "invoice" =
        (first["TIPO DE DOCUMENTO"] ?? "").toUpperCase() === "TICKET" ? "ticket" : "invoice";

      // ── FIX: each item reads subAccountCode/Description from its own row,
      //         falling back to first row if empty
      const items = records.map(r => ({
        baseAmount:            pn(r["ANTES DE IMPUESTOS"]),
        vatRate:               pn(r["PORCENTAJE IMPUESTO"]),
        vatAmount:             pn(r["TOTAL IMPUESTO"]),
        subAccountCode:        (r["CODIGO PRESUPUESTO"]         || first["CODIGO PRESUPUESTO"]         || "").trim(),
        subAccountDescription: (r["DESCRIPCIÓN NUMERO CUENTA"]  || first["DESCRIPCIÓN NUMERO CUENTA"]  || "").trim(),
      }));

      const totalBase  = Math.round(items.reduce((s, it) => s + it.baseAmount, 0) * 100) / 100;
      const totalVat   = Math.round(items.reduce((s, it) => s + it.vatAmount,  0) * 100) / 100;
      const irpfRate   = pn(first["IRPF %"]);
      const irpfAmount = pn(first["IRPF TOTAL"]);
      result.push({
        pleoReceiptId:         receiptId,
        type,
        employee:              (first["EMPLEADO"]                  ?? "").trim(),
        supplier:              (first["PROVEEDOR"]                 ?? "").trim(),
        supplierTaxId:         (first["CIF"]                       ?? "").trim(),
        supplierNumber:        (first["Número de Factura"]         ?? "").trim(),
        subAccountCode:        (first["CODIGO PRESUPUESTO"]        ?? "").trim(),
        subAccountDescription: (first["DESCRIPCIÓN NUMERO CUENTA"] ?? "").trim(),
        description:           (first["DESCRIPCION"] || first["NOTAS"] || "").replace(/\s+/g, " ").trim(),
        date:                  (first["FECHA FACTURA/TICKET"] || first["FECHA FACTURA"] || "").trim(),
        pleoUrl:               (first["URL"]                       ?? "").trim(),
        items,
        baseAmount:  totalBase,
        vatAmount:   totalVat,
        irpfRate,
        irpfAmount,
        totalAmount: Math.round((totalBase + totalVat - irpfAmount) * 100) / 100,
        pleoAmount:  Math.round(records.reduce((s, r) => s + pn(r["IMPORTE"]), 0) * 100) / 100,
      });
    }

    if (result.length === 0) throw new Error("No se encontraron gastos en el archivo");
    return result;
  };

  const handleFileSelect = async (file: File) => {
    setImportFile(file);
    setImportPreview([]);
    try {
      const result = await parsePleoExcel(file);
      setImportPreview(result);
    } catch (err: any) {
      console.error("[parsePleoExcel] Error:", err);
      showToast("error", errorText(err, "No se ha podido leer el archivo"));
      setImportFile(null);
      setImportPreview([]);
    }
  };

  const handleImportExpenses = async () => {
    if (!selectedEnvelope || !selectedBox || importPreview.length === 0) return;
    setImporting(true);
    try {
      const batch = writeBatch(db);
      let invoiceNum = selectedEnvelope.nextInvoiceNumber ?? 1, ticketNum = selectedEnvelope.nextTicketNumber ?? 1;
      let totalBase = selectedEnvelope.totalBase, totalVat = selectedEnvelope.totalVat;
      let totalAmount = selectedEnvelope.totalAmount, expenseCount = selectedEnvelope.expenseCount;
      const existingPleoIds = new Set(expenses.map(e => e.pleoReceiptId));
      const existingInvoiceKeys = new Set(
        expenses
          .filter(e => e.type === "invoice" && e.supplierTaxId && e.supplierNumber)
          .map(e => `${e.supplierTaxId}||${e.supplierNumber}`)
      );
      const localSuppliers = [...cardSuppliers];
      for (const exp of importPreview) {
        if (existingPleoIds.has(exp.pleoReceiptId)) continue;
        const invoiceKey = exp.type === "invoice" && exp.supplierTaxId && exp.supplierNumber
          ? `${exp.supplierTaxId}||${exp.supplierNumber}` : null;
        if (invoiceKey && existingInvoiceKeys.has(invoiceKey)) continue;
        let supplierName = exp.supplier;
        const found = localSuppliers.find(s => s.taxId === exp.supplierTaxId);
        if (found) {
          supplierName = found.name;
        } else if (exp.supplierTaxId) {
          const normalized = capitalizeSupplierName(exp.supplier);
          await setDoc(doc(db, `projects/${projectId}/cardSuppliers`, exp.supplierTaxId),
            { taxId: exp.supplierTaxId, name: normalized, originalName: exp.supplier, updatedAt: Timestamp.now() },
            { merge: true });
          supplierName = normalized;
          localSuppliers.push({ taxId: exp.supplierTaxId, name: normalized, originalName: exp.supplier });
        }
        const isTicket = exp.type === "ticket";
        const num = isTicket ? ticketNum++ : invoiceNum++;
        const displayNumber = `${selectedEnvelope.displayNumber}-${isTicket ? "T" : "F"}${String(num).padStart(3, "0")}`;
        let expenseDate = new Date();
        if (exp.date) {
          const p = exp.date.split("/");
          if (p.length === 3) expenseDate = new Date(parseInt(p[2]), parseInt(p[1]) - 1, parseInt(p[0]));
        }
        const pleoAmount = exp.pleoAmount || 0;
        const computedTotal = exp.totalAmount || 0;
        const autoConflicts: ConflictType[] = [];
        if (!exp.pleoUrl || exp.pleoUrl.trim() === "") autoConflicts.push("missing_document");
        if (pleoAmount > 0 && Math.abs(pleoAmount - computedTotal) > 0.02) autoConflicts.push("amount_diff");
        const autoConflictType: ConflictType | null = autoConflicts[0] ?? null;
        const autoConflictNote = autoConflicts.length > 0
          ? autoConflicts.map(c => CONFLICT_CONFIG[c].label).join(", ") + " (detectado automáticamente)"
          : "";

        const expRef = doc(collection(db, `projects/${projectId}/cardExpenses`));
        batch.set(expRef, {
          envelopeId: selectedEnvelope.id, boxId: selectedBox.id, boxCode: selectedBox.code,
          number: num, displayNumber, type: exp.type, pleoReceiptId: exp.pleoReceiptId,
          pleoUrl: exp.pleoUrl || "", documentUrl: "", supplier: supplierName,
          supplierTaxId: exp.supplierTaxId || "", supplierNumber: exp.supplierNumber || "",
          subAccountCode: exp.subAccountCode || "", subAccountDescription: exp.subAccountDescription || "",
          description: exp.description || "", date: Timestamp.fromDate(expenseDate),
          items: exp.items || [],
          baseAmount: exp.baseAmount || 0, vatAmount: exp.vatAmount || 0,
          irpfRate: exp.irpfRate || 0, irpfAmount: exp.irpfAmount || 0, totalAmount: exp.totalAmount || 0,
          pleoAmount,
          conflictType: autoConflictType,
          conflictNote: autoConflictNote,
          linkedCharges: [],
          status: "pending", createdAt: Timestamp.now(), createdBy: userId, createdByName: userName,
        });
        totalBase += exp.baseAmount || 0;
        totalVat += exp.vatAmount || 0;
        totalAmount += exp.totalAmount || 0;
        expenseCount++;
      }
      batch.update(doc(db, `projects/${projectId}/cardEnvelopes`, selectedEnvelope.id), {
        totalBase, totalVat, totalAmount, expenseCount,
        nextInvoiceNumber: invoiceNum, nextTicketNumber: ticketNum,
      });
      await batch.commit();
      showToast("success", `${importPreview.length} gastos importados`);
      setShowImportModal(false);
      setImportFile(null);
      setImportPreview([]);
      loadData();
    } catch (e) { console.error(e); showToast("error", "No se ha podido importar"); } finally { setImporting(false); }
  };

  const handleImportReceipts = async () => {
    if (!selectedEnvelope || receiptFiles.length === 0) return;
    setUploadingReceipts(true);
    const envelopeExps = expenses.filter(e => e.envelopeId === selectedEnvelope.id);
    let matched = 0, skipped = 0;
    try {
      for (const file of receiptFiles) {
        const nameNoExt = file.name.replace(/\.[^.]+$/, "");
        const expense = envelopeExps.find(e =>
          e.pleoReceiptId && nameNoExt.includes(String(e.pleoReceiptId))
        );
        if (!expense) { skipped++; continue; }
        const ext = file.name.split(".").pop() ?? "pdf";
        const sRef = ref(storage,
          `projects/${projectId}/cardExpenses/${expense.id}/receipt.${ext}`);
        await uploadBytes(sRef, file);
        const url = await getDownloadURL(sRef);
        const updates: any = { documentUrl: url };
        if (expense.conflictType === "missing_document") {
          updates.conflictType = null;
          updates.conflictNote = "";
          updates.conflictResolvedAt = Timestamp.now();
          updates.conflictResolvedBy = userId;
          updates.conflictResolvedByName = userName;
        }
        await updateDoc(doc(db, `projects/${projectId}/cardExpenses`, expense.id), updates);
        matched++;
      }
      showToast("success",
        `${matched} recibo${matched !== 1 ? "s" : ""} vinculado${matched !== 1 ? "s" : ""}${skipped > 0 ? ` · ${skipped} sin emparejar` : ""}`
      );
      setShowReceiptImportModal(false);
      setReceiptFiles([]);
      loadData();
    } catch (e) {
      console.error(e);
      showToast("error", "No se ha podido subir recibos");
    } finally {
      setUploadingReceipts(false);
    }
  };


  const handleReviewExpense = async (expense: BoxExpense) => {
    try {
      await updateDoc(doc(db, `projects/${projectId}/cardExpenses`, expense.id), {
        status: "reviewed", reviewedAt: Timestamp.now(), reviewedBy: userId, reviewedByName: userName,
      });
      const envelope = envelopes.find(e => e.id === expense.envelopeId);
      if (envelope) {
        await updateDoc(doc(db, `projects/${projectId}/cardEnvelopes`, envelope.id), {
          reviewedCount: (envelope.reviewedCount || 0) + 1,
        });
      }
      showToast("success", "Gasto revisado");
      loadData();
    } catch { showToast("error", "No se ha podido revisar"); }
  };

  // helpers for card expense list
  const createEmptyCardItem = () => ({
    id: crypto.randomUUID(),
    subAccountCode: "", subAccountDescription: "", description: "",
    baseAmount: 0, vatRate: 21,
  });

  const createEmptyCardExpense = () => ({
    id: crypto.randomUUID(),
    type: "invoice" as "invoice" | "ticket",
    supplier: "", supplierTaxId: "", supplierNumber: "",
    date: new Date().toLocaleDateString("es-ES"),
    irpfRate: 0,
    file: null as File | null,
    items: [createEmptyCardItem()],
  });

  const updateCardExpense = (index: number, field: string, value: any) =>
    setCardExpensesList(prev => prev.map((e, i) => i === index ? { ...e, [field]: value } : e));

  const updateCardItem = (expIdx: number, itemIdx: number, field: string, value: any) =>
    setCardExpensesList(prev => prev.map((e, i) => {
      if (i !== expIdx) return e;
      return { ...e, items: e.items.map((it, j) => j === itemIdx ? { ...it, [field]: value } : it) };
    }));

  const addCardItem = (expIdx: number) =>
    setCardExpensesList(prev => prev.map((e, i) =>
      i === expIdx ? { ...e, items: [...e.items, createEmptyCardItem()] } : e));

  const removeCardItem = (expIdx: number, itemIdx: number) =>
    setCardExpensesList(prev => prev.map((e, i) =>
      i === expIdx && e.items.length > 1
        ? { ...e, items: e.items.filter((_, j) => j !== itemIdx) }
        : e));

  const removeCardExpense = (index: number) =>
    setCardExpensesList(prev => prev.filter((_, i) => i !== index));

  const handleAddManualExpense = async () => {
    if (!selectedEnvelope || !selectedBox) return;
    const valid = cardExpensesList.filter(
      e => e.supplier.trim() && e.items.some(it => it.baseAmount > 0 && it.subAccountCode)
    );
    if (valid.length === 0) return showToast("error", "Añade al menos un gasto con proveedor, cuenta e importe");
    const missingCif = valid.find(e => e.type === "invoice" && !e.supplierTaxId.trim());
    if (missingCif) return showToast("error", `El CIF es obligatorio en facturas (gasto: ${missingCif.supplier || "sin proveedor"})`);
    setManualExpenseSaving(true);
    try {
      const envSnap = await getDoc(doc(db, `projects/${projectId}/cardEnvelopes`, selectedEnvelope.id));
      const envData = envSnap.data() || {};
      let nextInvoice = envData.nextInvoiceNumber ?? 1;
      let nextTicket  = envData.nextTicketNumber  ?? 1;
      let addedBase = 0, addedVat = 0, addedTotal = 0;
      const batch = writeBatch(db);

      for (const exp of valid) {
        const isTicket = exp.type === "ticket";
        const num = isTicket ? nextTicket++ : nextInvoice++;
        const displayNumber = `${selectedEnvelope.displayNumber}-${isTicket ? "T" : "F"}${String(num).padStart(3, "0")}`;
        const { baseAmount, vatAmount, irpfAmount, totalAmount } = computeExpenseTotal(exp);

        const dateParts = exp.date.split("/");
        const expenseDate = dateParts.length === 3
          ? new Date(parseInt(dateParts[2]), parseInt(dateParts[1]) - 1, parseInt(dateParts[0]))
          : new Date();

        let documentUrl = "";
        if (exp.file) {
          const extFile = exp.file.name.split(".").pop() ?? "pdf";
          const sRef = ref(storage, `projects/${projectId}/cardExpenses/${displayNumber}.${extFile}`);
          await uploadBytes(sRef, exp.file);
          documentUrl = await getDownloadURL(sRef);
        }

        const supplierName = capitalizeSupplierName(exp.supplier.trim());
        const firstItem = exp.items[0];
        const expRef = doc(collection(db, `projects/${projectId}/cardExpenses`));
        batch.set(expRef, {
          envelopeId: selectedEnvelope.id, boxId: selectedBox.id, boxCode: selectedBox.code,
          number: num, displayNumber, type: exp.type,
          pleoReceiptId: `MANUAL-${Date.now()}-${num}`,
          pleoUrl: "", documentUrl,
          supplier: supplierName, supplierTaxId: exp.supplierTaxId.trim(),
          supplierNumber: exp.supplierNumber.trim(),
          subAccountCode: firstItem?.subAccountCode ?? "",
          subAccountDescription: firstItem?.subAccountDescription ?? "",
          description: firstItem?.description ?? "",
          date: Timestamp.fromDate(expenseDate),
          items: exp.items.map(it => ({
            baseAmount: it.baseAmount, vatRate: it.vatRate,
            vatAmount: Math.round(it.baseAmount * it.vatRate / 100 * 100) / 100,
            subAccountCode: it.subAccountCode,
            subAccountDescription: it.subAccountDescription,
          })),
          baseAmount, vatAmount, irpfRate: exp.irpfRate, irpfAmount, totalAmount,
          pleoAmount: 0, conflictType: null, conflictNote: "", linkedCharges: [],
          status: "pending",
          createdAt: Timestamp.now(), createdBy: userId, createdByName: userName,
        });
        addedBase  += baseAmount;
        addedVat   += vatAmount;
        addedTotal += totalAmount;
      }

      batch.update(doc(db, `projects/${projectId}/cardEnvelopes`, selectedEnvelope.id), {
        totalBase:    (selectedEnvelope.totalBase   || 0) + addedBase,
        totalVat:     (selectedEnvelope.totalVat    || 0) + addedVat,
        totalAmount:  (selectedEnvelope.totalAmount || 0) + addedTotal,
        expenseCount: (selectedEnvelope.expenseCount || 0) + valid.length,
        nextInvoiceNumber: nextInvoice,
        nextTicketNumber:  nextTicket,
      });
      await batch.commit();
      showToast("success", `${valid.length} gasto${valid.length > 1 ? "s" : ""} añadido${valid.length > 1 ? "s" : ""}`);
      setShowManualExpenseModal(false);
      setCardExpensesList([]);
      loadData();
    } catch (e: any) {
      showToast("error", errorText(e, "No se ha podido añadir el gasto"));
    } finally { setManualExpenseSaving(false); }
  };

  const handleCloseEnvelope = async (envelope: Envelope) => {
    const envExpenses = expenses.filter(e => e.envelopeId === envelope.id);
    const pending = envExpenses.filter(e => e.status === "pending").length;
    if (pending > 0) return showToast("error", `${pending} gastos sin revisar`);
    // Si hay niveles de aprobación de sobres, primero se aprueba (lib/boxApproval).
    try {
      setSaving(true);
      const dept = boxes.find((b) => b.id === envelope.boxId)?.department;
      if (await sendEnvelopeToApproval(projectId, "card", envelope as any, dept, { uid: userId || "", name: userName })) {
        showToast("success", `${envelope.displayNumber} enviado a aprobación`);
        setSelectedEnvelope({ ...envelope, status: "pending_approval", approvedAt: undefined, rejectionReason: undefined });
        loadData();
        return;
      }
    } catch (e) { showToast("error", errorText(e, "No se ha podido enviar a aprobación")); return; } finally { setSaving(false); }
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, `projects/${projectId}/cardEnvelopes`, envelope.id), {
        status: "closed", closedAt: Timestamp.now(), closedBy: userId, closedByName: userName,
      });
      envExpenses.forEach(e =>
        batch.update(doc(db, `projects/${projectId}/cardExpenses`, e.id), {
          status: "accounted", accountedAt: Timestamp.now(),
        }));
      await batch.commit();
      showToast("success", "Sobre cerrado");
      loadData();
    } catch { showToast("error", "No se ha podido cerrar sobre"); }
  };

  // ═══════════════════════════════════════════════════════════════════════════════
  // TRANSFER FUNCTIONS
  // ═══════════════════════════════════════════════════════════════════════════════

  // ─── Send Box Form ────────────────────────────────────────────────────────────

  const handleGenerateBoxForm = async () => {
    if (!boxFormRequesterName.trim()) return;
    setGeneratingBoxForm(true);
    try {
      const pin = String(Math.floor(1000 + Math.random() * 9000));
      const expires = new Date();
      expires.setDate(expires.getDate() + 30);
      const docRef = await addDoc(collection(db, "forms"), {
        type: "box_request",
        pin,
        status: "pending",
        projectId,
        projectName,
        createdBy: userId,
        createdByName: userName,
        coordinatorMessage: boxFormMessage.trim() || null,
        createdAt: Timestamp.now(),
        expiresAt: Timestamp.fromDate(expires),
        importedToEnvelopeId: null,
        targetEnvelopeId: boxFormTargetEnvelopeId || null,
        prefilled: { requesterName: boxFormRequesterName.trim() },
      });
      setGeneratedBoxResult({ url: `${window.location.origin}/form/${docRef.id}`, pin });
    } catch (e) { console.error(e); showToast("error", "No se ha podido generar el formulario"); }
    finally { setGeneratingBoxForm(false); }
  };

  const copyBox = async (text: string, type: "url" | "pin") => {
    await navigator.clipboard.writeText(text);
    if (type === "url") { setCopiedBoxUrl(true); setTimeout(() => setCopiedBoxUrl(false), 2000); }
    else { setCopiedBoxPin(true); setTimeout(() => setCopiedBoxPin(false), 2000); }
  };

  const copyBoxMessage = async (url: string, pin: string) => {
    const msg = `Este es el enlace al formulario:\n${url}\n\nPara acceder a él, tendrás que usar esta clave: ${pin}`;
    await navigator.clipboard.writeText(msg);
    setCopiedBoxUrl(true); setTimeout(() => setCopiedBoxUrl(false), 2000);
  };

  const closeBoxFormModal = () => {
    setShowSendBoxFormModal(false);
    setBoxFormRequesterName("");
    setBoxFormMessage("");
    setBoxFormTargetEnvelopeId("");
    setGeneratedBoxResult(null);
  };

  // ─── Volcar solicitud a sobre ─────────────────────────────────────────────────

  const handleVolcarToEnvelope = async (formId: string) => {
    if (!volcarTargetEnvelopeId) return showToast("error", "Selecciona un sobre de transferencias");
    const submission = formSubmissions.find((f) => f.id === formId);
    if (!submission) return;
    setVolcandoFormId(formId);
    try {
      const envelope = transferEnvelopes.find((e) => e.id === volcarTargetEnvelopeId);
      if (!envelope) return;
      const batch = writeBatch(db);
      let addedBase = 0;
      let addedVat = 0;
      let addedTotal = 0;

      for (let i = 0; i < submission.expenses.length; i++) {
        const exp = submission.expenses[i];
        const ed = volcarExpenseData[i] || {
          supplier: "", supplierTaxId: "", type: "ticket" as "invoice" | "ticket",
          date: new Date().toISOString().slice(0, 10), irpfRate: 0,
          items: [{ id: crypto.randomUUID(), subAccountCode: "", subAccountDescription: "", baseAmount: Number(exp.amount) || 0, vatRate: 0, showSubAccountDropdown: false, subAccountSearch: "" }],
        };
        const { baseAmount, vatAmount, irpfAmount, totalAmount } = computeExpenseTotal(ed);

        const newExpRef = doc(collection(db, `projects/${projectId}/transferExpenses`));
        batch.set(newExpRef, {
          envelopeId: volcarTargetEnvelopeId,
          type: ed.type,
          personName: envelope.personName || submission.requesterName,
          personDepartment: envelope.personDepartment || "",
          personIban: envelope.personIban || "",
          supplier: ed.supplier || "",
          supplierTaxId: ed.supplierTaxId || "",
          items: ed.items.map((it) => ({
            subAccountCode: it.subAccountCode,
            subAccountDescription: it.subAccountDescription,
            description: exp.description,
            baseAmount: it.baseAmount,
            vatRate: it.vatRate,
            vatAmount: Math.round((it.baseAmount || 0) * (it.vatRate || 0) / 100 * 100) / 100,
          })),
          subAccountCode: ed.items[0]?.subAccountCode || "",
          subAccountDescription: ed.items[0]?.subAccountDescription || "",
          date: ed.date,
          baseAmount,
          vatAmount,
          irpfRate: ed.irpfRate,
          irpfAmount,
          totalAmount,
          attachmentUrl: exp.fileUrl || null,
          attachmentFileName: exp.fileName || null,
          fromFormId: formId,
          fromFormRequester: submission.requesterName,
          createdAt: Timestamp.now(),
          createdBy: userId,
          createdByName: userName,
        });

        addedBase  += baseAmount;
        addedVat   += vatAmount;
        addedTotal += totalAmount;
      }

      batch.update(doc(db, `projects/${projectId}/transferEnvelopes`, volcarTargetEnvelopeId), {
        totalBase:    (envelope.totalBase   || 0) + addedBase,
        totalVat:     (envelope.totalVat    || 0) + addedVat,
        totalAmount:  (envelope.totalAmount || 0) + addedTotal,
        expenseCount: (envelope.expenseCount || 0) + submission.expenses.length,
      });

      batch.update(doc(db, "forms", formId), { importedToEnvelopeId: volcarTargetEnvelopeId });

      await batch.commit();
      setShowVolcarModal(null);
      setVolcarTargetEnvelopeId("");
      setVolcarExpenseData([]);
      showToast("success", `${submission.expenses.length} gasto${submission.expenses.length !== 1 ? "s" : ""} volcado${submission.expenses.length !== 1 ? "s" : ""} al sobre`);
      await loadData();
    } catch (e) { console.error(e); showToast("error", "No se ha podido volcar los gastos"); }
    finally { setVolcandoFormId(null); }
  };

  // ─────────────────────────────────────────────────────────────────────────────

  const emptyTransferEnvelopeForm = {
    notes: "", personName: "", personDepartment: "",
  };

  const handleCreateTransferEnvelope = async () => {
    if (!transferEnvelopeForm.personName.trim()) return showToast("error", "Nombre de la persona obligatorio");
    setSaving(true);
    try {
      const num = nextTransferNumber;
      const displayNumber = `PC-${String(num).padStart(3, "0")}`;
      await addDoc(collection(db, `projects/${projectId}/transferEnvelopes`), {
        number: num, displayNumber,
        paymentDate: "",
        status: "draft", totalBase: 0, totalVat: 0, totalAmount: 0, expenseCount: 0,
        notes: transferEnvelopeForm.notes.trim() || "",
        personName: transferEnvelopeForm.personName.trim(),
        personDepartment: transferEnvelopeForm.personDepartment || "",
        personIban: "",
        advances: [],
        createdAt: Timestamp.now(), createdBy: userId, createdByName: userName,
      });
      await updateDoc(doc(db, `projects/${projectId}`), { nextTransferNumber: num + 1 });
      showToast("success", `Sobre ${displayNumber} creado`);
      setShowCreateTransferEnvelopeModal(false);
      setTransferEnvelopeForm(emptyTransferEnvelopeForm);
      loadData();
    } catch (e) { console.error(e); showToast("error", "No se ha podido crear sobre"); } finally { setSaving(false); }
  };

  // Un sobre puede recibir varios anticipos a lo largo del tiempo (p. ej. 500€
  // al principio y otros 200€ más adelante si hace falta antes de liquidar).
  const handleAddAdvance = async () => {
    if (!selectedTransferEnvelope) return;
    if (!Number(advanceForm.amount) || Number(advanceForm.amount) <= 0) return showToast("error", "Importe obligatorio");
    if (!advanceForm.proofFile) return showToast("error", "Adjunta el comprobante del anticipo");
    setAddingAdvance(true);
    try {
      const fileName = `${Date.now()}_${advanceForm.proofFile.name}`;
      const fileRef = ref(storage, `projects/${projectId}/transferEnvelopes/${selectedTransferEnvelope.id}/advances/${fileName}`);
      await uploadBytes(fileRef, advanceForm.proofFile);
      const proofUrl = await getDownloadURL(fileRef);
      const entry: AdvanceEntry = {
        id: crypto.randomUUID(),
        amount: Number(advanceForm.amount),
        method: advanceForm.method,
        date: advanceForm.date,
        proofUrl, proofFileName: advanceForm.proofFile.name,
        addedAt: new Date(), addedBy: userId || "", addedByName: userName,
      };
      const updates: any = { advances: [...selectedTransferEnvelope.advances, { ...entry, addedAt: Timestamp.now() }] };
      if (advanceForm.method === "bank" && advanceForm.iban.trim()) {
        updates.personIban = advanceForm.iban.trim();
      }
      await updateDoc(doc(db, `projects/${projectId}/transferEnvelopes`, selectedTransferEnvelope.id), updates);
      showToast("success", "Anticipo añadido");
      setShowAddAdvanceModal(false);
      setAdvanceForm({ amount: "", method: "bank", date: new Date().toISOString().slice(0, 10), iban: "", proofFile: null });
      loadData();
    } catch (e) { console.error(e); showToast("error", "No se ha podido añadir el anticipo"); } finally { setAddingAdvance(false); }
  };

  const canDeleteTransferEnvelope = (envelope: TransferEnvelope) => envelope.status !== "settled";

  const handleDeleteTransferEnvelope = async (envelope: TransferEnvelope) => {
    setSaving(true);
    try {
      const batch = writeBatch(db);
      transferExpenses.filter(e => e.envelopeId === envelope.id).forEach(e =>
        batch.delete(doc(db, `projects/${projectId}/transferExpenses`, e.id)));
      batch.delete(doc(db, `projects/${projectId}/transferEnvelopes`, envelope.id));
      await batch.commit();
      showToast("success", "Sobre eliminado");
      setShowDeleteTransferEnvelopeModal(null);
      if (selectedTransferEnvelope?.id === envelope.id) setSelectedTransferEnvelope(null);
      loadData();
    } catch { showToast("error", "No se ha podido eliminar sobre"); } finally { setSaving(false); }
  };

  const computeExpenseTotal = (exp: { items: Array<{ baseAmount: number; vatRate: number }>; irpfRate: number }) => {
    const baseAmount = exp.items.reduce((sum, item) => sum + (item.baseAmount || 0), 0);
    const vatAmount = exp.items.reduce((sum, item) =>
      sum + Math.round((item.baseAmount || 0) * (item.vatRate || 0) / 100 * 100) / 100, 0);
    const irpfAmount = Math.round(baseAmount * (exp.irpfRate || 0) / 100 * 100) / 100;
    return { baseAmount, vatAmount, irpfAmount, totalAmount: baseAmount + vatAmount - irpfAmount };
  };

  const createEmptyItem = () => ({
    id: crypto.randomUUID(),
    subAccountCode: "", subAccountDescription: "", description: "",
    baseAmount: 0, vatRate: 21,
  });

  const createEmptyExpense = () => ({
    id: crypto.randomUUID(),
    type: "ticket" as "invoice" | "ticket",
    supplier: "", supplierTaxId: "",
    date: new Date().toLocaleDateString("es-ES"),
    irpfRate: 0,
    file: null as File | null,
    items: [createEmptyItem()],
  });

  const updateExpenseInList = (index: number, field: string, value: any) =>
    setExpensesList(prev => prev.map((exp, i) => i === index ? { ...exp, [field]: value } : exp));

  const updateExpenseItem = (expIndex: number, itemIndex: number, field: string, value: any) =>
    setExpensesList(prev => prev.map((exp, i) => {
      if (i !== expIndex) return exp;
      return { ...exp, items: exp.items.map((item, j) => j === itemIndex ? { ...item, [field]: value } : item) };
    }));

  const addItemToExpense = (expIndex: number) =>
    setExpensesList(prev => prev.map((exp, i) =>
      i === expIndex ? { ...exp, items: [...exp.items, createEmptyItem()] } : exp));

  const removeItemFromExpense = (expIndex: number, itemIndex: number) =>
    setExpensesList(prev => prev.map((exp, i) => {
      if (i !== expIndex || exp.items.length <= 1) return exp;
      return { ...exp, items: exp.items.filter((_, j) => j !== itemIndex) };
    }));

  const removeExpenseFromList = (index: number) =>
    setExpensesList(prev => prev.filter((_, i) => i !== index));

  const handleAddAllExpenses = async () => {
    if (!selectedTransferEnvelope) return;
    const validExpenses = expensesList.filter(
      exp => exp.supplier.trim() && exp.items.some(item => item.baseAmount > 0 && item.subAccountCode)
    );
    if (validExpenses.length === 0) return showToast("error", "Añade al menos un gasto válido");
    setSaving(true);
    try {
      let addedTotalBase = 0, addedTotalVat = 0, addedTotalAmount = 0;
      for (const exp of validExpenses) {
        const { baseAmount, vatAmount, irpfAmount, totalAmount } = computeExpenseTotal(exp);
        let attachmentUrl = "", attachmentFileName = "";
        if (exp.file) {
          const fileName = `${Date.now()}_${exp.file.name}`;
          const fileRef = ref(storage, `projects/${projectId}/transferExpenses/${selectedTransferEnvelope.id}/${fileName}`);
          await uploadBytes(fileRef, exp.file);
          attachmentUrl = await getDownloadURL(fileRef);
          attachmentFileName = exp.file.name;
        }
        const itemsData = exp.items
          .filter(item => item.baseAmount > 0 && item.subAccountCode)
          .map(item => ({
            subAccountCode: item.subAccountCode,
            subAccountDescription: item.subAccountDescription,
            description: item.description || "",
            baseAmount: item.baseAmount,
            vatRate: item.vatRate,
            vatAmount: Math.round(item.baseAmount * item.vatRate / 100 * 100) / 100,
          }));
        await addDoc(collection(db, `projects/${projectId}/transferExpenses`), {
          envelopeId: selectedTransferEnvelope.id, type: exp.type,
          personName: selectedTransferEnvelope.personName,
          personDepartment: selectedTransferEnvelope.personDepartment || "",
          personIban: selectedTransferEnvelope.personIban || "",
          supplier: exp.supplier.trim(),
          supplierTaxId: exp.supplierTaxId.trim() || "",
          items: itemsData,
          date: exp.date,
          baseAmount, vatAmount, irpfRate: exp.irpfRate, irpfAmount, totalAmount,
          attachmentUrl, attachmentFileName,
          createdAt: Timestamp.now(), createdBy: userId, createdByName: userName,
        });
        addedTotalBase += baseAmount;
        addedTotalVat += vatAmount;
        addedTotalAmount += totalAmount;
      }
      await updateDoc(doc(db, `projects/${projectId}/transferEnvelopes`, selectedTransferEnvelope.id), {
        totalBase: selectedTransferEnvelope.totalBase + addedTotalBase,
        totalVat: selectedTransferEnvelope.totalVat + addedTotalVat,
        totalAmount: selectedTransferEnvelope.totalAmount + addedTotalAmount,
        expenseCount: selectedTransferEnvelope.expenseCount + validExpenses.length,
      });
      showToast("success", `${validExpenses.length} gasto${validExpenses.length > 1 ? "s" : ""} añadido${validExpenses.length > 1 ? "s" : ""}`);
      setShowAddExpenseModal(false);
      setExpensesList([]);
      loadData();
    } catch (e) { console.error(e); showToast("error", "No se ha podido añadir gastos"); } finally { setSaving(false); }
  };

  const handleDeleteExpense = async (expense: TransferExpense) => {
    if (!selectedTransferEnvelope) return;
    try {
      await deleteDoc(doc(db, `projects/${projectId}/transferExpenses`, expense.id));
      await updateDoc(doc(db, `projects/${projectId}/transferEnvelopes`, selectedTransferEnvelope.id), {
        totalBase: Math.max(0, selectedTransferEnvelope.totalBase - expense.baseAmount),
        totalVat: Math.max(0, selectedTransferEnvelope.totalVat - expense.vatAmount),
        totalAmount: Math.max(0, selectedTransferEnvelope.totalAmount - expense.totalAmount),
        expenseCount: Math.max(0, selectedTransferEnvelope.expenseCount - 1),
      });
      showToast("success", "Gasto eliminado");
      loadData();
    } catch { showToast("error", "No se ha podido eliminar gasto"); }
  };

  // Calcula quién liquida a quién: si el gasto no supera el anticipo, la
  // persona devuelve la diferencia; si lo supera, la productora se la paga.
  const getTotalAdvance = (envelope: TransferEnvelope) => (envelope.advances || []).reduce((s, a) => s + a.amount, 0);

  const getSettlementPreview = (envelope: TransferEnvelope) => {
    const diff = Math.round((envelope.totalAmount - getTotalAdvance(envelope)) * 100) / 100;
    if (diff > 0) return { diff, direction: "production_to_person" as const, label: `La productora paga a ${envelope.personName}` };
    if (diff < 0) return { diff: Math.abs(diff), direction: "person_to_production" as const, label: `${envelope.personName} devuelve a la productora` };
    return { diff: 0, direction: "none" as const, label: "Sin movimiento" };
  };

  const handleSettleEnvelope = async () => {
    if (!selectedTransferEnvelope) return;
    const preview = getSettlementPreview(selectedTransferEnvelope);
    if (preview.direction !== "none" && !settleForm.proofFile) return showToast("error", "Sube el extracto de la liquidación");
    setSaving(true);
    try {
      let settlementProofUrl = "", settlementProofFileName = "";
      if (settleForm.proofFile) {
        const fileName = `${Date.now()}_${settleForm.proofFile.name}`;
        const fileRef = ref(storage, `projects/${projectId}/transferEnvelopes/${selectedTransferEnvelope.id}/settlementProof/${fileName}`);
        await uploadBytes(fileRef, settleForm.proofFile);
        settlementProofUrl = await getDownloadURL(fileRef);
        settlementProofFileName = settleForm.proofFile.name;
      }
      await updateDoc(doc(db, `projects/${projectId}/transferEnvelopes`, selectedTransferEnvelope.id), {
        status: "settled", settledAt: Timestamp.now(),
        settledBy: userId, settledByName: userName,
        settlementDirection: preview.direction,
        settlementAmount: preview.diff,
        settlementReference: settleForm.reference.trim() || "",
        settlementProofUrl, settlementProofFileName,
      });
      showToast("success", "Sobre liquidado");
      setShowSettleModal(false);
      setSettleForm({ reference: "", proofFile: null });
      loadData();
    } catch (e) { console.error(e); showToast("error", "No se ha podido liquidar"); } finally { setSaving(false); }
  };

  // Derived Data
  const filteredBoxes = boxes.filter(b => matchWords(searchTerm, b.name, b.department) || matchCode(searchTerm, b.code));
  const filteredTransferEnvelopes = transferEnvelopes.filter(e =>
    matchWords(searchTerm, e.personName, e.personDepartment) || matchCode(searchTerm, e.displayNumber, e.paymentDate)
  );
  const cardEnvelopes = selectedBox ? envelopes.filter(e => e.boxId === selectedBox.id) : [];
  const envelopeExpenses = selectedEnvelope ? expenses.filter(e => e.envelopeId === selectedEnvelope.id) : [];
  const currentTransferExpenses = selectedTransferEnvelope
    ? transferExpenses.filter(e => e.envelopeId === selectedTransferEnvelope.id)
    : [];
  const openEnvelopes = envelopes.filter(e => e.status === "open").length;
  const pendingFormSubmissions = formSubmissions.filter((f) => !f.importedToEnvelopeId).length;
  const totalTarjetasAmount = expenses.reduce((s, e) => s + e.totalAmount, 0);
  const totalTransferAmount = transferEnvelopes.reduce((s, e) => s + e.totalAmount, 0);

  // Detect document type for preview — Firebase Storage URLs encode the filename in the `o` query param
  const getDocumentType = (url: string): "pdf" | "image" | null => {
    if (!url) return null;
    // Try to extract the actual filename from Firebase Storage URL (?o=path%2Ffile.pdf&...)
    let filename = url;
    try {
      const u = new URL(url);
      const o = u.searchParams.get("o") || u.pathname;
      filename = decodeURIComponent(o).toLowerCase();
    } catch { filename = url.toLowerCase(); }
    if (filename.includes(".pdf")) return "pdf";
    if (filename.includes(".jpg") || filename.includes(".jpeg") || filename.includes(".png") || filename.includes(".webp")) return "image";
    return "pdf"; // default
  };

  return {
    params,
    router,
    projectId,
    permissionsLoading,
    loading,
    setLoading,
    saving,
    setSaving,
    userId,
    setUserId,
    userName,
    setUserName,
    projectName,
    setProjectName,
    hasAccess,
    setHasAccess,
    accessError,
    setAccessError,
    mainTab,
    setMainTab,
    inboxCount,
    setInboxCount,
    showReconcile,
    setShowReconcile,
    departments,
    setDepartments,
    subAccounts,
    setSubAccounts,
    searchTerm,
    setSearchTerm,
    envSearch,
    setEnvSearch,
    trfSearch,
    setTrfSearch,
    trfField,
    setTrfField,
    envField,
    setEnvField,
    envStatus,
    setEnvStatus,
    ENV_FIELDS,
    nextTransferNumber,
    setNextTransferNumber,
    showExportConfigModal,
    setShowExportConfigModal,
    exportConfig,
    setExportConfig,
    boxes,
    setBoxes,
    envelopes,
    setEnvelopes,
    expenses,
    setExpenses,
    cardSuppliers,
    setBoxSuppliers,
    selectedBox,
    setSelectedBox,
    selectedEnvelope,
    setSelectedEnvelope,
    showCreateBoxModal,
    setShowCreateBoxModal,
    showEditBoxModal,
    setShowEditBoxModal,
    showDeleteBoxModal,
    setShowDeleteBoxModal,
    showCreateEnvelopeModal,
    setShowCreateEnvelopeModal,
    showDeleteEnvelopeModal,
    setShowDeleteEnvelopeModal,
    showImportModal,
    setShowImportModal,
    showReceiptImportModal,
    setShowReceiptImportModal,
    receiptFiles,
    setReceiptFiles,
    uploadingReceipts,
    setUploadingReceipts,
    showManualExpenseModal,
    setShowManualExpenseModal,
    cardExpensesList,
    setCardExpensesList,
    manualExpenseSaving,
    setManualExpenseSaving,
    showCardTypeDropdown,
    setShowCardTypeDropdown,
    cardTypeDropdownPos,
    setCardTypeDropdownPos,
    showCardAccountSelector,
    setShowCardAccountSelector,
    cardAccountSearch,
    setCardAccountSearch,
    cardAccountSelectorPos,
    setCardAccountSelectorPos,
    editingCardExpenseIndex,
    setEditingCardExpenseIndex,
    boxForm,
    setBoxForm,
    editBoxForm,
    setEditBoxForm,
    importFile,
    setImportFile,
    importPreview,
    setImportPreview,
    importing,
    setImporting,
    isDragging,
    setIsDragging,
    drawerExpense,
    setDrawerExpense,
    drawerShowPreview,
    setDrawerShowPreview,
    drawerForm,
    setDrawerForm,
    drawerSaving,
    setDrawerSaving,
    drawerItems,
    setDrawerItems,
    drawerLinkedCharges,
    setDrawerLinkedCharges,
    showDrawerAccountSelector,
    setShowDrawerAccountSelector,
    drawerAccountSearch,
    setDrawerAccountSearch,
    drawerAccountSelectorItemIdx,
    setDrawerAccountSelectorItemIdx,
    formSubmissions,
    setFormSubmissions,
    showSendBoxFormModal,
    setShowSendBoxFormModal,
    boxFormRequesterName,
    setBoxFormRequesterName,
    boxFormMessage,
    setBoxFormMessage,
    boxFormTargetEnvelopeId,
    setBoxFormTargetEnvelopeId,
    generatingBoxForm,
    setGeneratingBoxForm,
    generatedBoxResult,
    setGeneratedBoxResult,
    copiedBoxUrl,
    setCopiedBoxUrl,
    copiedBoxPin,
    setCopiedBoxPin,
    volcandoFormId,
    setVolcandoFormId,
    showVolcarModal,
    setShowVolcarModal,
    showVolcadas,
    setShowVolcadas,
    volcarTargetEnvelopeId,
    setVolcarTargetEnvelopeId,
    showVolcarEnvDropdown,
    setShowVolcarEnvDropdown,
    volcarExpenseData,
    setVolcarExpenseData,
    showVolcarSupplierDropdown,
    setShowVolcarSupplierDropdown,
    volcarSupplierDropdownPos,
    setVolcarSupplierDropdownPos,
    volcarAccountDropdownPos,
    setVolcarAccountDropdownPos,
    transferEnvelopes,
    setTransferEnvelopes,
    transferExpenses,
    setTransferExpenses,
    selectedTransferEnvelope,
    setSelectedTransferEnvelope,
    showCreateTransferEnvelopeModal,
    setShowCreateTransferEnvelopeModal,
    showDeleteTransferEnvelopeModal,
    setShowDeleteTransferEnvelopeModal,
    selTrfId,
    showAddExpenseModal,
    setShowAddExpenseModal,
    showSettleModal,
    setShowSettleModal,
    showAddAdvanceModal,
    setShowAddAdvanceModal,
    advanceForm,
    setAdvanceForm,
    addingAdvance,
    setAddingAdvance,
    transferEnvelopeForm,
    setTransferEnvelopeForm,
    expensesList,
    setExpensesList,
    settleForm,
    setSettleForm,
    showDepartmentDropdown,
    setShowDepartmentDropdown,
    showExpenseDepartmentDropdown,
    setShowExpenseDepartmentDropdown,
    showAccountSelector,
    setShowAccountSelector,
    accountSearchTerm,
    setAccountSearchTerm,
    accountSelectorPos,
    setAccountSelectorPos,
    editingExpenseIndex,
    setEditingExpenseIndex,
    showTypeDropdown,
    setShowTypeDropdown,
    typeDropdownPos,
    setTypeDropdownPos,
    showExpenseSupplierDropdown,
    setShowExpenseSupplierDropdown,
    expenseSupplierDropdownPos,
    setExpenseSupplierDropdownPos,
    departmentDropdownRef,
    expenseDepartmentDropdownRef,
    accountSelectorRef,
    showToast,
    goTo,
    fmt,
    fmtDate,
    loadData,
    openDrawer,
    closeDrawer,
    handleSaveDrawer,
    handleResolveConflict,
    handleAnnotateConflict,
    handleCreateBox,
    handleEditBox,
    canDeleteBox,
    handleDeleteBox,
    handleCreateEnvelope,
    canDeleteEnvelope,
    handleDeleteEnvelope,
    parsePleoExcel,
    handleFileSelect,
    handleImportExpenses,
    handleImportReceipts,
    handleReviewExpense,
    createEmptyCardItem,
    createEmptyCardExpense,
    updateCardExpense,
    updateCardItem,
    addCardItem,
    removeCardItem,
    removeCardExpense,
    handleAddManualExpense,
    handleCloseEnvelope,
    handleGenerateBoxForm,
    copyBox,
    copyBoxMessage,
    closeBoxFormModal,
    handleVolcarToEnvelope,
    emptyTransferEnvelopeForm,
    handleCreateTransferEnvelope,
    handleAddAdvance,
    canDeleteTransferEnvelope,
    handleDeleteTransferEnvelope,
    computeExpenseTotal,
    createEmptyItem,
    createEmptyExpense,
    updateExpenseInList,
    updateExpenseItem,
    addItemToExpense,
    removeItemFromExpense,
    removeExpenseFromList,
    handleAddAllExpenses,
    handleDeleteExpense,
    getTotalAdvance,
    getSettlementPreview,
    handleSettleEnvelope,
    filteredBoxes,
    filteredTransferEnvelopes,
    cardEnvelopes,
    envelopeExpenses,
    currentTransferExpenses,
    openEnvelopes,
    pendingFormSubmissions,
    totalTarjetasAmount,
    totalTransferAmount,
    getDocumentType,
  };
}

export type BoxPageState = ReturnType<typeof useBoxPage>;
