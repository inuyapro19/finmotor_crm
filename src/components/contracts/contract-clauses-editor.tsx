"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  FileText,
  History,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { crmFetch } from "@/lib/api/crm-fetch";
import { Notice, Panel } from "@/components/ui/primitives";

type Clause = { title: string; text: string };
type Variable = { name: string; label: string; sample: string };
type Version = {
  version: number;
  customized: boolean;
  clauses: Clause[] | null;
  changeNote: string | null;
  createdAt: string | null;
  createdBy: string | null;
};
type DocumentSummary = {
  key: string;
  label: string;
  description: string;
  usedIn: string;
  customized: boolean;
  current: Version | null;
};
type DocumentDetail = {
  key: string;
  label: string;
  description: string;
  usedIn: string;
  style: "clauses" | "list" | "paragraphs";
  firstOrdinal: string | null;
  maxClauses: number;
  variables: Variable[];
  defaults: Clause[];
};
type Detail = {
  document: DocumentDetail;
  customized: boolean;
  version: number;
  clauses: Clause[];
  history: Version[];
  canEdit: boolean;
};

const ORDINALS = [
  "PRIMERO", "SEGUNDO", "TERCERO", "CUARTO", "QUINTO", "SEXTO", "SÉPTIMO", "OCTAVO", "NOVENO",
  "DÉCIMO", "UNDÉCIMO", "DUODÉCIMO", "DECIMOTERCERO", "DECIMOCUARTO", "DECIMOQUINTO",
  "DECIMOSEXTO", "DECIMOSÉPTIMO", "DECIMOCTAVO", "DECIMONOVENO", "VIGÉSIMO", "VIGÉSIMO PRIMERO",
];

const input =
  "w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)] disabled:opacity-70";
const button =
  "inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2 text-xs hover:bg-[var(--muted)] disabled:opacity-50";
const primary =
  "inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--primary)] px-3 py-2 text-xs font-medium text-white disabled:opacity-50";
const iconButton =
  "inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] text-[var(--muted-foreground)] hover:bg-[var(--muted)] disabled:opacity-30";

async function call(path: string, method = "GET", body?: unknown) {
  const response = await crmFetch(`/api/crm/contract-clauses${path ? `/${path}` : ""}`, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return response;
}

function formatDate(value: string | null) {
  if (!value) return "";
  return new Date(value).toLocaleString("es-CL", { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Contratos de la automotora: reescribe los textos y condiciones de cada documento. Lo fijo
 * (encabezado, partes, vehículo, firmas) lo arma Finmotor; aquí se editan las cláusulas.
 */
export function ContractClausesEditor({ selected }: { selected?: string }) {
  const [documents, setDocuments] = useState<DocumentSummary[] | null>(null);
  const [listError, setListError] = useState("");
  const current = selected && documents?.some((d) => d.key === selected) ? selected : documents?.[0]?.key;

  const loadList = useCallback(async () => {
    const response = await call("");
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setListError(data?.error || "No pudimos cargar los contratos.");
      return;
    }
    setDocuments(data.documents as DocumentSummary[]);
  }, []);

  useEffect(() => {
    async function init() {
      await loadList();
    }
    void init();
  }, [loadList]);

  if (listError) return <Notice tone="warn">{listError}</Notice>;
  if (!documents) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-[var(--muted-foreground)]">
        <Loader2 className="h-4 w-4 animate-spin" /> Cargando contratos…
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <nav className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible" aria-label="Documentos">
        {documents.map((doc) => (
          <Link
            key={doc.key}
            href={`/contratos?doc=${doc.key}`}
            aria-current={doc.key === current ? "page" : undefined}
            className={`min-w-[200px] rounded-[var(--radius)] border px-3 py-2.5 text-left transition-colors lg:min-w-0 ${
              doc.key === current
                ? "border-[var(--primary)] bg-[var(--card)] shadow-sm"
                : "border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)]/50"
            }`}
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <FileText className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
              {doc.label}
            </span>
            <span className="mt-1 block text-[11px] text-[var(--muted-foreground)]">{doc.usedIn}</span>
            <span
              className={`mt-1.5 inline-block rounded px-1.5 py-px text-[10px] font-semibold uppercase ${
                doc.customized ? "bg-green-100 text-green-800" : "bg-[var(--muted)] text-[var(--muted-foreground)]"
              }`}
            >
              {doc.customized ? `Personalizado · v${doc.current?.version}` : "Base Finmotor"}
            </span>
          </Link>
        ))}
      </nav>

      {current && <DocumentEditor key={current} kind={current} onSaved={loadList} />}
    </div>
  );
}

function DocumentEditor({ kind, onSaved }: { kind: string; onSaved: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [clauses, setClauses] = useState<Clause[]>([]);
  const [saved, setSaved] = useState<Clause[]>([]);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"save" | "reset" | "preview" | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const focused = useRef<{ index: number; field: "title" | "text"; el: HTMLInputElement | HTMLTextAreaElement } | null>(null);

  const load = useCallback(async () => {
    const response = await call(kind);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(data?.error || "No pudimos cargar el documento.");
      return;
    }
    const value = data as Detail;
    setDetail(value);
    setClauses(value.clauses);
    setSaved(value.clauses);
    setError("");
  }, [kind]);

  useEffect(() => {
    async function init() {
      await load();
    }
    void init();
  }, [load]);

  const dirty = useMemo(() => JSON.stringify(clauses) !== JSON.stringify(saved), [clauses, saved]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (error && !detail) return <Notice tone="warn">{error}</Notice>;
  if (!detail) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-[var(--muted-foreground)]">
        <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
      </div>
    );
  }

  const doc = detail.document;
  const canEdit = detail.canEdit;
  const firstOrdinal = doc.firstOrdinal ? ORDINALS.indexOf(doc.firstOrdinal) : 0;

  function update(index: number, patch: Partial<Clause>) {
    setClauses((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  }

  function move(index: number, delta: number) {
    setClauses((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(index + delta, 0, item);
      return next;
    });
  }

  function insertVariable(name: string) {
    const target = focused.current;
    const token = `{{${name}}}`;
    if (!target || !canEdit) {
      void navigator.clipboard?.writeText(token).then(
        () => toast.success(`Copiado ${token}. Pégalo donde lo necesites.`),
        () => toast.message(token),
      );
      return;
    }
    const { el, index, field } = target;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    const value = el.value.slice(0, start) + token + el.value.slice(end);
    update(index, { [field]: value });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }

  async function runPreview() {
    setBusy("preview");
    setError("");
    const response = await call(`${kind}/preview`, "POST", { clauses });
    if (response.ok) {
      setPreview(await response.text());
    } else {
      const data = await response.json().catch(() => ({}));
      setError(data?.error || "No pudimos armar la vista previa.");
    }
    setBusy(null);
  }

  async function save() {
    setBusy("save");
    setError("");
    const response = await call(kind, "PUT", { clauses, changeNote: note.trim() || undefined });
    const data = await response.json().catch(() => ({}));
    setBusy(null);
    if (!response.ok) {
      setError(data?.error || "No pudimos guardar.");
      return;
    }
    toast.success(data.unchanged ? "No había cambios que guardar." : "Contrato guardado. Los próximos documentos usarán este texto.");
    setNote("");
    await load();
    onSaved();
  }

  async function reset() {
    setBusy("reset");
    setError("");
    const response = await call(kind, "DELETE");
    const data = await response.json().catch(() => ({}));
    setBusy(null);
    setConfirmReset(false);
    if (!response.ok) {
      setError(data?.error || "No pudimos volver a la plantilla base.");
      return;
    }
    toast.success("Listo: este documento vuelve a usar la plantilla base de Finmotor.");
    setPreview(null);
    await load();
    onSaved();
  }

  function loadVersion(version: Version) {
    setClauses(version.clauses ?? doc.defaults);
    setShowHistory(false);
    toast.message(`Versión ${version.version} cargada en el editor. Guárdala para que quede vigente.`);
  }

  return (
    <div className="min-w-0 space-y-4">
      <Panel
        title={doc.label}
        subtitle={doc.description}
        action={
          <span
            className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase ${
              detail.customized ? "bg-green-100 text-green-800" : "bg-[var(--muted)] text-[var(--muted-foreground)]"
            }`}
          >
            {detail.customized ? `Personalizado · v${detail.version}` : "Plantilla base Finmotor"}
          </span>
        }
      >
        <div className="space-y-4 p-4">
          <Notice>
            El encabezado, el logo, los datos de las partes y del vehículo, y las firmas los completa Finmotor
            automáticamente. Aquí editas los <b>textos y condiciones</b>.
            {doc.style === "clauses" && <> La numeración (SEGUNDO, TERCERO…) se pone sola según el orden.</>} Usa{" "}
            <code>**texto**</code> para negrita. Los cambios aplican a los documentos que se emitan desde ahora; los ya
            firmados no cambian.
          </Notice>

          {!canEdit && (
            <Notice tone="warn">Solo el administrador de la automotora puede cambiar los contratos. Tú puedes revisarlos.</Notice>
          )}

          <div>
            <p className="mb-1.5 text-xs font-medium">Variables disponibles</p>
            <p className="mb-2 text-[11px] text-[var(--muted-foreground)]">
              Haz clic en una variable para insertarla donde está el cursor. Al emitir el documento se reemplaza por el dato real.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {doc.variables.map((v) => (
                <button
                  key={v.name}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertVariable(v.name)}
                  title={`${v.label}. Ejemplo: ${v.sample}`}
                  className="rounded-full border border-[var(--border)] bg-[var(--muted)] px-2.5 py-1 font-mono text-[11px] hover:border-[var(--primary)]"
                >
                  {`{{${v.name}}}`}
                </button>
              ))}
            </div>
          </div>

          <ol className="space-y-3">
            {clauses.map((clause, index) => (
              <li key={index} className="rounded-[var(--radius)] border border-[var(--border)] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--muted-foreground)]">
                    {doc.style === "clauses"
                      ? `${ORDINALS[firstOrdinal + index] ?? index + 1}.-`
                      : doc.style === "list"
                        ? `Condición ${index + 1}`
                        : `Párrafo ${index + 1}`}
                  </span>
                  {canEdit && (
                    <div className="flex items-center gap-0.5">
                      <button type="button" className={iconButton} disabled={index === 0} onClick={() => move(index, -1)} aria-label="Subir">
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        className={iconButton}
                        disabled={index === clauses.length - 1}
                        onClick={() => move(index, 1)}
                        aria-label="Bajar"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        className={`${iconButton} hover:text-red-600`}
                        disabled={clauses.length === 1}
                        onClick={() => setClauses((prev) => prev.filter((_, i) => i !== index))}
                        aria-label="Eliminar"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
                {doc.style === "clauses" && (
                  <input
                    className={`${input} mb-2 font-medium`}
                    placeholder="Título (opcional), por ejemplo: Garantía."
                    value={clause.title}
                    maxLength={120}
                    disabled={!canEdit}
                    onFocus={(e) => (focused.current = { index, field: "title", el: e.currentTarget })}
                    onChange={(e) => update(index, { title: e.target.value })}
                  />
                )}
                <textarea
                  className={`${input} min-h-[110px] leading-relaxed`}
                  value={clause.text}
                  maxLength={4000}
                  disabled={!canEdit}
                  onFocus={(e) => (focused.current = { index, field: "text", el: e.currentTarget })}
                  onChange={(e) => update(index, { text: e.target.value })}
                />
              </li>
            ))}
          </ol>

          {canEdit && clauses.length < doc.maxClauses && (
            <button type="button" className={button} onClick={() => setClauses((prev) => [...prev, { title: "", text: "" }])}>
              <Plus className="h-4 w-4" />
              {doc.style === "clauses" ? "Agregar cláusula" : doc.style === "list" ? "Agregar condición" : "Agregar párrafo"}
            </button>
          )}

          {error && <Notice tone="warn">{error}</Notice>}

          <div className="flex flex-col gap-3 border-t border-[var(--border)] pt-4">
            {canEdit && (
              <input
                className={input}
                placeholder="¿Qué cambiaste? (opcional, queda en el historial)"
                value={note}
                maxLength={300}
                onChange={(e) => setNote(e.target.value)}
              />
            )}
            <div className="flex flex-wrap items-center gap-2">
              {canEdit && (
                <button type="button" className={primary} disabled={!dirty || busy !== null} onClick={save}>
                  {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Guardar contrato
                </button>
              )}
              <button type="button" className={button} disabled={busy !== null} onClick={runPreview}>
                {busy === "preview" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
                Ver documento
              </button>
              {canEdit && dirty && (
                <button type="button" className={button} disabled={busy !== null} onClick={() => setClauses(saved)}>
                  Descartar cambios
                </button>
              )}
              {detail.history.length > 0 && (
                <button type="button" className={button} onClick={() => setShowHistory((v) => !v)}>
                  <History className="h-4 w-4" /> Historial ({detail.history.length})
                </button>
              )}
              {canEdit && detail.customized && !confirmReset && (
                <button type="button" className={`${button} ml-auto`} disabled={busy !== null} onClick={() => setConfirmReset(true)}>
                  <RotateCcw className="h-4 w-4" /> Volver a la base Finmotor
                </button>
              )}
              {confirmReset && (
                <span className="ml-auto flex items-center gap-2 text-xs">
                  ¿Seguro? Tus cláusulas quedan en el historial.
                  <button type="button" className={primary} disabled={busy !== null} onClick={reset}>
                    {busy === "reset" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    Sí, volver
                  </button>
                  <button type="button" className={button} onClick={() => setConfirmReset(false)}>
                    Cancelar
                  </button>
                </span>
              )}
            </div>
            {dirty && canEdit && <p className="text-[11px] text-amber-700">Tienes cambios sin guardar.</p>}
          </div>
        </div>
      </Panel>

      {showHistory && (
        <Panel title="Historial de versiones" subtitle="Quién cambió el contrato y cuándo">
          <ul className="divide-y divide-[var(--border)]">
            {detail.history.map((version) => (
              <li key={version.version} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium">
                    Versión {version.version} · {version.customized ? "Personalizada" : "Base Finmotor"}
                  </p>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    {formatDate(version.createdAt)}
                    {version.createdBy ? ` · ${version.createdBy}` : ""}
                    {version.changeNote ? ` · ${version.changeNote}` : ""}
                  </p>
                </div>
                {canEdit && (
                  <button type="button" className={button} onClick={() => loadVersion(version)}>
                    Cargar en el editor
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {preview && (
        <Panel
          title="Vista previa"
          subtitle="Con datos de ejemplo y los datos reales de tu automotora"
          action={
            <button type="button" className={button} onClick={() => setPreview(null)}>
              Cerrar
            </button>
          }
        >
          <iframe
            title="Vista previa del documento"
            srcDoc={preview}
            sandbox=""
            className="h-[80vh] w-full rounded-b-[var(--radius)] bg-white"
          />
        </Panel>
      )}
    </div>
  );
}
