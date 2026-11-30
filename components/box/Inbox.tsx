"use client";

// ─── Bandeja de entrada de BOX ───────────────────────────────────────────────
// Izquierda: lo que ha entrado (subidas y fotos desde la app). Derecha: la mesa
// de revisión con el documento, los datos leídos (editables), los avisos y a
// dónde se asigna: cargo de tarjeta, sobre de transferencia o caja de efectivo.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { collection, getDocs, onSnapshot, orderBy, query, updateDoc, doc } from "firebase/firestore";
import { AlertTriangle, Check, FileText, Loader2, Plus, RotateCcw, Smartphone, Trash2, Upload, X } from "lucide-react";
import { db } from "@/lib/firebase";
import { Button, Field, IconButton, Input, Segmented, Select } from "@/components/ds";
import { AccountPickerModal } from "@/components/accounting/Pickers";
import { readDocument, readFile } from "@/lib/ocr/readDocument";
import { parseTicketText, cleanTaxId, isValidTaxId, isForeignTaxId } from "@/lib/box/ticket";
import { checkExpense, findDuplicates, type Issue } from "@/lib/box/checks";
import { learnedCoding, lookupSupplier, saveBoxSupplier, SOURCE_LABEL, type LearnedCoding, type SupplierHit } from "@/lib/box/suppliers";
import {
  addToInbox, assignToCardCharge, assignToCardEnvelope, assignToCash, assignToTransfer, ASSIGN_LABEL, dataFromRead, dataTotals, discardInbox,
  emptyData, fromDoc, restoreInbox, type InboxData, type InboxItem,
} from "@/lib/box/inbox";
import { advanceOutstanding, balanceOf, round2, type CashMovement } from "@/lib/cashBox";

interface SubAccount { id: string; code: string; description: string; accountCode?: string; accountDescription?: string }
interface Props {
  projectId: string;
  userId: string | null;
  userName: string;
  subAccounts: SubAccount[];
  onToast: (type: "success" | "error", message: string) => void;
  onChanged?: () => void;
}

const money = (n: number) => `${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions).format(n || 0)} €`;
const shortDate = (iso: string) => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-ES", { day: "2-digit", month: "short" }).replace(".", "");
};
const dateIso = (v: any) => (typeof v === "string" ? v : v?.toDate ? v.toDate().toISOString().slice(0, 10) : "");
const dayDiff = (a: string, b: string) => (a && b ? Math.abs((Date.parse(a) - Date.parse(b)) / 86_400_000) : 99);

type Filter = "new" | "done" | "discarded";
type Target = "card" | "transfer" | "cash";

interface CardCharge { id: string; envelopeId: string; envelopeLabel: string; displayNumber: string; supplier: string; supplierTaxId: string; supplierNumber: string; date: string; total: number; hasDoc: boolean; conflictType: string | null }

export function Inbox({ projectId, userId, userName, subAccounts, onToast, onChanged }: Props) {
  const by = useMemo(() => ({ uid: userId || "", name: userName }), [userId, userName]);
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [filter, setFilter] = useState<Filter>("new");
  const [selected, setSelected] = useState<string | null>(null);
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Destinos
  const [envelopes, setEnvelopes] = useState<{ id: string; label: string }[]>([]);
  const [charges, setCharges] = useState<CardCharge[]>([]);
  const [transfers, setTransfers] = useState<{ id: string; label: string }[]>([]);
  const [floats, setFloats] = useState<{ id: string; label: string; balance: number }[]>([]);
  const [advances, setAdvances] = useState<{ id: string; floatId: string; number: string; personName: string; personDepartment: string; outstanding: number; date: string }[]>([]);
  const [known, setKnown] = useState<{ id: string; supplierTaxId: string; number: string; total: number }[]>([]);

  useEffect(() => {
    const q = query(collection(db, `projects/${projectId}/boxInbox`), orderBy("uploadedAt", "desc"));
    return onSnapshot(q, (s) => setItems(s.docs.map((d) => fromDoc(d.id, d.data()))), () => setItems([]));
  }, [projectId]);

  const loadTargets = useCallback(async () => {
    const [envS, expS, trfS, trfExpS, fS, mS] = await Promise.all([
      getDocs(collection(db, `projects/${projectId}/cardEnvelopes`)).catch(() => null),
      getDocs(collection(db, `projects/${projectId}/cardExpenses`)).catch(() => null),
      getDocs(collection(db, `projects/${projectId}/transferEnvelopes`)).catch(() => null),
      getDocs(collection(db, `projects/${projectId}/transferExpenses`)).catch(() => null),
      getDocs(collection(db, `projects/${projectId}/cashFloats`)).catch(() => null),
      getDocs(collection(db, `projects/${projectId}/cashMovements`)).catch(() => null),
    ]);
    const openEnv = new Map((envS?.docs || []).filter((d) => d.data().status === "open").map((d) => [d.id, d.data().displayNumber || d.id]));
    setEnvelopes([...openEnv.entries()].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label)));
    setCharges((expS?.docs || []).filter((d) => openEnv.has(d.data().envelopeId)).map((d) => {
      const x = d.data();
      return { id: d.id, envelopeId: x.envelopeId, envelopeLabel: openEnv.get(x.envelopeId) || "", displayNumber: x.displayNumber || "", supplier: x.supplier || "", supplierTaxId: x.supplierTaxId || "", supplierNumber: x.supplierNumber || "", date: dateIso(x.date), total: Number(x.pleoAmount) || Number(x.totalAmount) || 0, hasDoc: !!(x.documentUrl || x.pleoUrl), conflictType: x.conflictType || null };
    }));
    setTransfers((trfS?.docs || []).filter((d) => d.data().status === "draft").map((d) => ({ id: d.id, label: [d.data().displayNumber, d.data().personName].filter(Boolean).join(" · ") })).sort((a, b) => a.label.localeCompare(b.label)));
    const movs = (mS?.docs || []).map((d) => ({ id: d.id, ...d.data() }) as CashMovement);
    const openFloats = (fS?.docs || []).filter((d) => d.data().status !== "closed");
    setFloats(openFloats.map((d) => ({ id: d.id, label: [d.data().code, d.data().name].filter(Boolean).join(" · "), balance: balanceOf(movs.filter((m) => m.floatId === d.id)) })));
    setAdvances(movs.filter((m) => m.type === "advance" && openFloats.some((f) => f.id === m.floatId)).map((m) => ({
      id: m.id, floatId: m.floatId, number: m.number, personName: m.personName || "", personDepartment: m.personDepartment || "", date: m.date,
      outstanding: advanceOutstanding(m, movs.filter((x) => x.floatId === m.floatId)),
    })).filter((a) => a.outstanding > 0.004));
    setKnown([
      ...(expS?.docs || []).map((d) => ({ id: d.id, supplierTaxId: d.data().supplierTaxId || "", number: d.data().supplierNumber || "", total: Number(d.data().totalAmount) || 0 })),
      ...(trfExpS?.docs || []).map((d) => ({ id: d.id, supplierTaxId: d.data().supplierTaxId || "", number: d.data().supplierNumber || "", total: Number(d.data().totalAmount) || 0 })),
      ...movs.filter((m) => m.type === "expense" || m.type === "settlement").map((m) => ({ id: m.id, supplierTaxId: m.supplierTaxId || "", number: (m as any).supplierNumber || "", total: m.amount })),
    ]);
  }, [projectId]);
  useEffect(() => { void loadTargets(); }, [loadTargets]);

  // ── Lectura: subidas desde el ordenador se leen del archivo; las de la app, al abrir la bandeja.
  const saveRead = useCallback(async (id: string, text: string) => {
    const read = parseTicketText(text);
    let data = dataFromRead(read);
    // El nombre del proveedor que ya conocemos manda sobre el leído del ticket.
    if (data.supplierTaxId) {
      const hit = await lookupSupplier(projectId, userId, data.supplierTaxId).catch(() => null);
      if (hit?.name) data = { ...data, supplier: hit.name };
      const learned = await learnedCoding(projectId, data.supplierTaxId).catch(() => null);
      if (learned) data = { ...data, lines: data.lines.map((l) => (l.subAccountCode ? l : { ...l, subAccountCode: learned.subAccountCode, subAccountDescription: learned.subAccountDescription })) };
    }
    await updateDoc(doc(db, `projects/${projectId}/boxInbox`, id), { read, data, readError: "" });
  }, [projectId, userId]);

  useEffect(() => {
    if (!items || reading) return;
    const next = items.find((i) => i.status === "new" && !i.read && !i.readError && !i.data);
    if (!next) return;
    setReading(next.id);
    readDocument(next.fileUrl, () => {}, { enhance: true })
      .then((r) => saveRead(next.id, r.text))
      .catch((e) => updateDoc(doc(db, `projects/${projectId}/boxInbox`, next.id), { readError: String(e?.message || "No se ha podido leer"), data: emptyData() }))
      .finally(() => setReading(null));
  }, [items, reading, projectId, saveRead]);

  const upload = async (files: File[]) => {
    const ok = files.filter((f) => /^image\/|pdf$/.test(f.type) || /\.(pdf|jpe?g|png|heic|webp)$/i.test(f.name));
    if (!ok.length) { onToast("error", "Solo fotos o PDF"); return; }
    setUploading({ done: 0, total: ok.length });
    let dups = 0;
    for (const f of ok) {
      try {
        const { id, duplicateOf } = await addToInbox(projectId, f, by);
        if (duplicateOf) dups++;
        setReading(id);
        try { const r = await readFile(f, () => {}, { enhance: true }); await saveRead(id, r.text); }
        catch (e: any) { await updateDoc(doc(db, `projects/${projectId}/boxInbox`, id), { readError: String(e?.message || "No se ha podido leer"), data: emptyData() }); }
        finally { setReading(null); }
      } catch { onToast("error", `No se ha podido subir ${f.name}`); }
      setUploading((u) => (u ? { ...u, done: u.done + 1 } : u));
    }
    setUploading(null);
    onToast("success", `${ok.length} ${ok.length === 1 ? "documento" : "documentos"} en la bandeja${dups ? `. ${dups === 1 ? "Uno ya se había subido antes" : `${dups} ya se habían subido antes`}` : ""}`);
  };

  const list = useMemo(() => (items || []).filter((i) => i.status === filter), [items, filter]);
  const counts = useMemo(() => ({ new: (items || []).filter((i) => i.status === "new").length, done: (items || []).filter((i) => i.status === "done").length, discarded: (items || []).filter((i) => i.status === "discarded").length }), [items]);
  const current = (items || []).find((i) => i.id === selected) || null;

  // Duplicados: dentro de la bandeja (archivo o nº) y contra lo ya registrado en BOX.
  const dupIssues = useMemo(() => {
    const rows = [
      ...(items || []).filter((i) => i.status !== "discarded").map((i) => ({ id: i.id, supplierTaxId: i.data?.supplierTaxId, number: i.data?.number, total: i.data?.total, fileHash: i.fileHash })),
      ...known.filter((k) => !(items || []).some((i) => i.assigned?.targetId === k.id)).map((k) => ({ ...k, id: `k:${k.id}` })),
    ];
    return findDuplicates(rows);
  }, [items, known]);

  useEffect(() => { if (!selected && list.length) setSelected(list[0].id); }, [list, selected]);

  return (
    <div className="flex min-h-[calc(100vh-170px)] gap-0 px-6 pb-8 pt-6 sm:px-10"
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); void upload([...e.dataTransfer.files]); }}>
      {/* Lista */}
      <div className="w-80 flex-shrink-0 pr-6">
        <div className="sticky top-[85px] space-y-3">
          <input ref={fileRef} type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={(e) => { void upload([...(e.target.files || [])]); e.target.value = ""; }} />
          <Button variant="primary" className="w-full" onClick={() => fileRef.current?.click()} loading={!!uploading}>
            <Upload size={14} /> {uploading ? `Subiendo ${uploading.done + 1} de ${uploading.total}` : "Subir tickets y facturas"}
          </Button>
          <Segmented value={filter} onChange={(v) => { setFilter(v); setSelected(null); }} options={[
            { value: "new", label: "Pendientes" },
            { value: "done", label: "Asignados" },
            { value: "discarded", label: "Descartados" },
          ]} />
          <div className={`max-h-[calc(100vh-300px)] overflow-y-auto rounded-lg border ${drag ? "border-slate-400 bg-slate-50" : "border-slate-200"}`}>
            {items === null ? <p className="p-4 text-center text-[13px] text-slate-500">Cargando…</p> : list.length === 0 ? (
              <p className="px-4 py-10 text-center text-[13px] text-slate-500">{filter === "new" ? "Arrastra aquí fotos o PDF de tickets" : "Nada por aquí"}</p>
            ) : list.map((i) => {
              const d = i.data;
              const issues = [...(dupIssues.get(i.id) || []), ...(d ? checkExpense(toCheck(d)) : [])];
              return (
                <button key={i.id} onClick={() => setSelected(i.id)}
                  className={`flex w-full items-start gap-3 border-b border-slate-100 px-3 py-2.5 text-left last:border-0 ${selected === i.id ? "bg-[#F4F4F5]" : "hover:bg-[#FAFAFA]"}`}>
                  <span className="mt-0.5 text-slate-400">{i.source === "app" ? <Smartphone size={14} /> : <FileText size={14} />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] text-slate-900">{d?.supplier || (reading === i.id || (!i.read && !i.readError) ? "Leyendo…" : i.fileName)}</span>
                    <span className="block truncate text-xs text-slate-500">
                      {i.status === "done" && i.assigned ? `${ASSIGN_LABEL[i.assigned.kind]} · ${i.assigned.label}` : [shortDate(d?.date || ""), d?.total ? money(d.total) : ""].filter(Boolean).join(" · ") || i.uploadedByName}
                    </span>
                  </span>
                  {i.status === "new" && issues.some((x) => x.level === "error") && <AlertTriangle size={14} className="mt-0.5 flex-shrink-0 text-red-600" />}
                  {i.status === "new" && !issues.some((x) => x.level === "error") && issues.length > 0 && <AlertTriangle size={14} className="mt-0.5 flex-shrink-0 text-amber-600" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Mesa de revisión */}
      <div className="min-w-0 flex-1">
        {current ? (
          <ReviewDesk key={current.id} item={current} projectId={projectId} userId={userId} by={by} subAccounts={subAccounts}
            reading={reading === current.id} dupIssues={dupIssues.get(current.id) || []}
            envelopes={envelopes} charges={charges} transfers={transfers} floats={floats} advances={advances}
            onToast={onToast}
            onDone={() => { void loadTargets(); onChanged?.(); const idx = list.findIndex((x) => x.id === current.id); setSelected(list[idx + 1]?.id || list[idx - 1]?.id || null); }} />
        ) : (
          <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 text-[13px] text-slate-500">
            {filter === "new" && !counts.new ? "La bandeja está al día" : "Elige un documento"}
          </div>
        )}
      </div>
    </div>
  );
}

const toCheck = (d: InboxData, paidInCash = false) => ({
  documentType: d.documentType, supplier: d.supplier, supplierTaxId: d.supplierTaxId, number: d.number, date: d.date,
  lines: d.lines, irpfRate: d.irpfRate, irpfAmount: d.irpfAmount, total: d.total || undefined, currency: d.currency, paidInCash,
});

// ─── Mesa de revisión ────────────────────────────────────────────────────────
function ReviewDesk({ item, projectId, userId, by, subAccounts, reading, dupIssues, envelopes, charges, transfers, floats, advances, onToast, onDone }: {
  item: InboxItem; projectId: string; userId: string | null; by: { uid: string; name: string }; subAccounts: SubAccount[];
  reading: boolean; dupIssues: Issue[];
  envelopes: { id: string; label: string }[]; charges: CardCharge[]; transfers: { id: string; label: string }[];
  floats: { id: string; label: string; balance: number }[];
  advances: { id: string; floatId: string; number: string; personName: string; personDepartment: string; outstanding: number; date: string }[];
  onToast: (type: "success" | "error", message: string) => void; onDone: () => void;
}) {
  const [d, setD] = useState<InboxData>(item.data || emptyData());
  const [hit, setHit] = useState<SupplierHit | null>(null);
  const [learned, setLearned] = useState<LearnedCoding | null>(null);
  const [pickLine, setPickLine] = useState<number | null>(null);
  const [target, setTarget] = useState<Target>("card");
  const [envId, setEnvId] = useState("");
  const [trfId, setTrfId] = useState("");
  const [floatId, setFloatId] = useState("");
  const [advId, setAdvId] = useState("");
  const [busy, setBusy] = useState(false);
  const readOnly = item.status !== "new";
  const isPdf = /pdf/.test(item.contentType) || /\.pdf$/i.test(item.fileName);

  // Cuando llega la lectura (subida desde la app), se rellena el formulario.
  useEffect(() => { if (item.data && !readOnly) setD((cur) => (cur.supplier || cur.total ? cur : item.data!)); }, [item.data, readOnly]);

  // Autoguardado del borrador.
  useEffect(() => {
    if (readOnly) return;
    const t = setTimeout(() => { void updateDoc(doc(db, `projects/${projectId}/boxInbox`, item.id), { data: d }).catch(() => {}); }, 800);
    return () => clearTimeout(t);
  }, [d, readOnly, projectId, item.id]);

  // Proveedor y codificación por CIF.
  const tax = cleanTaxId(d.supplierTaxId);
  useEffect(() => {
    setHit(null); setLearned(null);
    if (tax.length < 8) return;
    let alive = true;
    void lookupSupplier(projectId, userId, tax).then((h) => alive && setHit(h));
    void learnedCoding(projectId, tax).then((l) => alive && setLearned(l));
    return () => { alive = false; };
  }, [tax, projectId, userId]);

  const t = dataTotals(d);
  const set = (patch: Partial<InboxData>) => setD((cur) => ({ ...cur, ...patch }));
  const setLine = (i: number, patch: Partial<InboxData["lines"][number]>) => setD((cur) => ({
    ...cur,
    lines: cur.lines.map((l, j) => {
      if (j !== i) return l;
      const n = { ...l, ...patch };
      if ("baseAmount" in patch || "vatRate" in patch) n.vatAmount = round2((n.baseAmount || 0) * (n.vatRate || 0) / 100);
      return n;
    }),
  }));

  const advance = advances.find((a) => a.id === advId);
  const issues = [
    ...dupIssues,
    ...checkExpense(toCheck(d, target === "cash" && !advId), { from: advance?.date }),
  ];
  const totalDiff = d.total ? round2(d.total - t.total) : 0;

  // Cargos de tarjeta candidatos: sin documento, ordenados por parecido.
  const candidates = useMemo(() => charges.filter((c) => !c.hasDoc).map((c) => {
    const amount = Math.abs(c.total - t.total) < 0.01 ? 3 : Math.abs(c.total - t.total) <= Math.max(3, t.total * 0.05) ? 1 : 0;
    const date = dayDiff(c.date, d.date) <= 3 ? 2 - dayDiff(c.date, d.date) / 3 : 0;
    const name = c.supplierTaxId && c.supplierTaxId === tax ? 2 : 0;
    return { c, score: amount * 2 + date + name };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 6), [charges, t.total, d.date, tax]);

  const valid = d.supplier.trim() && t.total > 0 && d.lines.every((l) => !(l.baseAmount > 0) || l.subAccountCode);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    if (!valid) { onToast("error", "Faltan proveedor, importe o la cuenta de alguna línea"); return; }
    setBusy(true);
    try {
      if (tax && d.supplier.trim() && hit?.source !== "box") await saveBoxSupplier(projectId, tax, d.supplier, by.uid).catch(() => {});
      await fn();
      onToast("success", ok);
      onDone();
    } catch (e: any) { onToast("error", e?.message || "No se ha podido asignar"); } finally { setBusy(false); }
  };
  const data = () => ({ ...d, supplierTaxId: tax, total: d.total || t.total });

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* Documento */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-[#F7F7F8]">
        <div className="flex h-10 items-center justify-between border-b border-slate-200 bg-white px-3">
          <span className="truncate text-xs text-slate-500">{item.fileName}</span>
          <a href={item.fileUrl} target="_blank" rel="noreferrer" className="text-xs text-slate-600 hover:text-slate-900">Abrir</a>
        </div>
        <div className="h-[calc(100vh-240px)] overflow-auto p-3">
          {isPdf ? <iframe title="Documento" src={`${item.fileUrl}#toolbar=0`} className="h-full w-full rounded-md bg-white" />
            : <img src={item.fileUrl} alt={`Ticket ${d.supplier || item.fileName}`} className="mx-auto max-w-full rounded-md bg-white shadow-sm" />}
        </div>
      </div>

      {/* Datos */}
      <div className="space-y-5">
        {reading && <p className="flex items-center gap-2 text-[13px] text-slate-500"><Loader2 size={14} className="animate-spin" /> Leyendo el documento…</p>}
        {item.readError && !readOnly && <p className="text-[13px] text-slate-500">No se ha podido leer automáticamente: rellena los datos a mano.</p>}
        {readOnly && item.assigned && (
          <div className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3 text-[13px]">
            <span><Check size={14} className="mr-1.5 inline text-slate-500" />{ASSIGN_LABEL[item.assigned.kind]} <span className="font-mono">{item.assigned.label}</span></span>
          </div>
        )}
        {item.status === "discarded" && (
          <div className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3 text-[13px] text-slate-600">
            Descartado
            <Button size="sm" onClick={() => void restoreInbox(projectId, item.id)}><RotateCcw size={13} /> Recuperar</Button>
          </div>
        )}

        <fieldset disabled={readOnly || busy} className="space-y-4">
          <Segmented value={d.documentType} onChange={(v) => set({ documentType: v })} options={[{ value: "ticket", label: "Ticket" }, { value: "invoice", label: "Factura completa" }]} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="NIF / CIF">
              <Input value={d.supplierTaxId} onChange={(e) => set({ supplierTaxId: e.target.value.toUpperCase() })} className="font-mono" placeholder="Sin NIF" />
              {tax && (
                <span className={`mt-1 block text-[11px] ${isValidTaxId(tax) || isForeignTaxId(tax) ? "text-slate-500" : "text-red-700"}`}>
                  {isValidTaxId(tax) ? (hit ? `${SOURCE_LABEL[hit.source]}${hit.projectName ? ` · ${hit.projectName}` : ""}` : "Nuevo: se crea como proveedor de caja") : isForeignTaxId(tax) ? "NIF extranjero" : "No es un NIF válido"}
                </span>
              )}
            </Field>
            <Field label="Proveedor">
              <Input value={d.supplier} onChange={(e) => set({ supplier: e.target.value })} />
              {!readOnly && hit && hit.name !== d.supplier && <button type="button" onClick={() => set({ supplier: hit.name })} className="mt-1 block truncate text-left text-[11px] text-slate-600 underline-offset-2 hover:underline">Usar «{hit.name}»</button>}
            </Field>
            <Field label="Nº de ticket o factura"><Input value={d.number} onChange={(e) => set({ number: e.target.value })} className="font-mono" /></Field>
            <Field label="Fecha"><Input type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} /></Field>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">Líneas</span>
              {!readOnly && learned && d.lines.some((l) => l.subAccountCode !== learned.subAccountCode) && (
                <button type="button" className="text-[11px] text-slate-600 hover:text-slate-900"
                  onClick={() => setD((cur) => ({ ...cur, lines: cur.lines.map((l) => ({ ...l, subAccountCode: learned.subAccountCode, subAccountDescription: learned.subAccountDescription })) }))}>
                  Usar <span className="font-mono">{learned.subAccountCode}</span> como la última vez
                </button>
              )}
            </div>
            <div className="overflow-hidden rounded-lg border border-slate-200">
              <table className="w-full text-[13px]">
                <thead><tr className="border-b border-slate-200 bg-[#FAFAFA] text-xs text-slate-500">
                  <th className="px-2.5 py-1.5 text-left font-medium">Cuenta</th>
                  <th className="w-28 px-2.5 py-1.5 text-right font-medium">Base</th>
                  <th className="w-20 px-2.5 py-1.5 text-right font-medium">IVA %</th>
                  <th className="w-24 px-2.5 py-1.5 text-right font-medium">Cuota</th>
                  <th className="w-8" />
                </tr></thead>
                <tbody>
                  {d.lines.map((l, i) => (
                    <tr key={i} className="border-b border-slate-100 last:border-0">
                      <td className="px-2.5 py-1.5">
                        <button type="button" onClick={() => setPickLine(i)} className="w-full truncate text-left">
                          {l.subAccountCode ? <><span className="font-mono">{l.subAccountCode}</span> <span className="text-slate-500">{l.subAccountDescription || subAccounts.find((s) => s.code === l.subAccountCode)?.description}</span></> : <span className="text-slate-400">Elegir cuenta</span>}
                        </button>
                      </td>
                      <td className="px-1 py-1"><Input type="number" step="0.01" value={l.baseAmount || ""} onChange={(e) => setLine(i, { baseAmount: Number(e.target.value) || 0 })} className="text-right tabular-nums" /></td>
                      <td className="px-1 py-1">
                        <Select value={String(l.vatRate)} onChange={(e) => setLine(i, { vatRate: Number(e.target.value) })}>
                          {[21, 10, 5, 4, 0].map((r) => <option key={r} value={String(r)}>{r} %</option>)}
                        </Select>
                      </td>
                      <td className="px-1 py-1"><Input type="number" step="0.01" value={l.vatAmount || ""} onChange={(e) => setLine(i, { vatAmount: Number(e.target.value) || 0 })} className="text-right tabular-nums" /></td>
                      <td className="pr-1">{d.lines.length > 1 && <IconButton label="Quitar línea" onClick={() => set({ lines: d.lines.filter((_, j) => j !== i) })}><X size={13} /></IconButton>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-2 flex items-center justify-between text-[13px]">
              {readOnly ? <span /> : <button type="button" onClick={() => set({ lines: [...d.lines, { subAccountCode: d.lines[0]?.subAccountCode || "", subAccountDescription: d.lines[0]?.subAccountDescription || "", description: "", baseAmount: 0, vatRate: 21, vatAmount: 0 }] })}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900"><Plus size={13} /> Añadir tipo de IVA</button>}
              <span className="tabular-nums">
                <span className="text-slate-500">Total </span><span className="font-semibold text-slate-900">{money(t.total)}</span>
                {d.total > 0 && Math.abs(totalDiff) > 0.01 && <span className="ml-2 text-xs text-amber-700">el documento dice {money(d.total)}</span>}
              </span>
            </div>
          </div>

          {issues.length > 0 && (
            <ul className="space-y-1.5">
              {issues.map((x, i) => (
                <li key={i} className={`flex items-start gap-2 text-[13px] ${x.level === "error" ? "text-red-700" : "text-amber-800"}`}>
                  <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />{x.text}
                </li>
              ))}
            </ul>
          )}

          {!readOnly && (
            <div className="space-y-3 border-t border-slate-200 pt-4">
              <Segmented value={target} onChange={setTarget} options={[{ value: "card", label: "Tarjeta" }, { value: "transfer", label: "Transferencia" }, { value: "cash", label: "Efectivo" }]} />

              {target === "card" && (
                <div className="space-y-3">
                  {candidates.length > 0 && (
                    <div className="overflow-hidden rounded-lg border border-slate-200">
                      <p className="border-b border-slate-100 bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-500">Cargos sin documento que encajan</p>
                      {candidates.map(({ c }) => (
                        <div key={c.id} className="flex items-center gap-3 border-b border-slate-100 px-3 py-2 last:border-0">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px]"><span className="font-mono">{c.displayNumber}</span> <span className="text-slate-600">{c.supplier}</span></span>
                            <span className="block text-xs text-slate-500">{shortDate(c.date)} · {money(c.total)}</span>
                          </span>
                          <Button size="sm" loading={busy} onClick={() => run(() => assignToCardCharge(projectId, item, data(), c, by), `Adjuntado a ${c.displayNumber}`)}>Adjuntar</Button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex items-end gap-2">
                    <Field label="Gasto nuevo en el sobre" className="flex-1">
                      <Select value={envId} onChange={(e) => setEnvId(e.target.value)}>
                        <option value="" disabled>{envelopes.length ? "Elegir sobre abierto" : "No hay sobres abiertos"}</option>
                        {envelopes.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
                      </Select>
                    </Field>
                    <Button variant="primary" disabled={!envId} loading={busy} onClick={() => run(() => assignToCardEnvelope(projectId, item, data(), envId, by), "Añadido al sobre")}>Añadir</Button>
                  </div>
                </div>
              )}

              {target === "transfer" && (
                <div className="flex items-end gap-2">
                  <Field label="Sobre de la persona" className="flex-1">
                    <Select value={trfId} onChange={(e) => setTrfId(e.target.value)}>
                      <option value="" disabled>{transfers.length ? "Elegir sobre" : "No hay sobres sin liquidar"}</option>
                      {transfers.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
                    </Select>
                  </Field>
                  <Button variant="primary" disabled={!trfId} loading={busy} onClick={() => run(() => assignToTransfer(projectId, item, data(), trfId, by), "Añadido al sobre")}>Añadir</Button>
                </div>
              )}

              {target === "cash" && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Caja">
                      <Select value={floatId} onChange={(e) => { setFloatId(e.target.value); setAdvId(""); }}>
                        <option value="" disabled>{floats.length ? "Elegir caja" : "No hay cajas abiertas"}</option>
                        {floats.map((f) => <option key={f.id} value={f.id}>{f.label} · {money(f.balance)}</option>)}
                      </Select>
                    </Field>
                    <Field label="Qué es">
                      <Select value={advId} onChange={(e) => setAdvId(e.target.value)}>
                        <option value="">Pago desde la caja</option>
                        {advances.filter((a) => a.floatId === floatId).map((a) => <option key={a.id} value={a.id}>Justifica {a.number} · {a.personName} · quedan {money(a.outstanding)}</option>)}
                      </Select>
                    </Field>
                  </div>
                  <div className="flex justify-end">
                    <Button variant="primary" disabled={!floatId} loading={busy}
                      onClick={() => {
                        const f = floats.find((x) => x.id === floatId);
                        if (!advId && f && t.total > f.balance + 0.004) { onToast("error", `No hay suficiente efectivo: en caja quedan ${money(f.balance)}`); return; }
                        if (advance && t.total > advance.outstanding + 0.004) { onToast("error", `Supera lo pendiente de ${advance.number} (${money(advance.outstanding)}). Justifícalo desde Efectivo para registrar el reembolso.`); return; }
                        void run(() => assignToCash(projectId, item, data(), floatId, by, advance), advance ? `Justificación de ${advance.number} registrada` : "Gasto registrado en la caja");
                      }}>
                      {advId ? "Registrar justificación" : "Registrar gasto"}
                    </Button>
                  </div>
                </div>
              )}

              <div className="flex justify-start pt-1">
                <button type="button" onClick={() => { void discardInbox(projectId, item.id, by).then(onDone); }} className="inline-flex items-center gap-1.5 text-[13px] text-slate-500 hover:text-red-700">
                  <Trash2 size={13} /> Descartar
                </button>
              </div>
            </div>
          )}
        </fieldset>
      </div>

      <AccountPickerModal open={pickLine !== null} onClose={() => setPickLine(null)} subAccounts={subAccounts}
        onSelect={(s) => { if (pickLine !== null) setLine(pickLine, { subAccountCode: s.code, subAccountDescription: s.description }); setPickLine(null); }} />
    </div>
  );
}
