"use client";

/**
 * MIA en todo el CRM: un asistente que conversa y EJECUTA acciones (ingresar un auto por
 * patente, crear tareas en un lead, escribir avisos), siempre con un botón de confirmar.
 *
 * - Sabe en qué pantalla estás: dentro de un lead (/solicitudes/{id}) o de un auto
 *   (/vehiculos/editar/{id}) se lo pasa a MIA como contexto.
 * - La conversación sobrevive al navegar y al recargar (misma pestaña).
 * - La automotora la decide el backend; este componente nunca la elige.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bot, CheckCircle2, ChevronRight, Loader2, RotateCcw, Send, Sparkles, X } from "lucide-react";
import { crmFetch } from "@/lib/api/crm-fetch";

type Step = { kind: string; text: string };
type Pending = { id: string; summary: string; confirmLabel: string; status: "pending" | "working" | "done" | "cancelled" | "failed" };
type Msg = {
  id: string;
  role: "user" | "mia";
  text: string;
  agent?: string;
  activity?: Step[];
  actions?: { label: string; href: string }[];
  pending?: Pending;
  error?: boolean;
};

const STORE = "crm:mia:widget";
const AGENT: Record<string, string> = { crm: "CRM", stock: "Stock", contenido: "Contenido", vendedor: "Venta" };
const STARTERS = ["Ingresar un auto por patente", "¿Qué autos tengo en stock?", "¿Qué necesitas para ingresar un auto?"];
const LEAD_STARTERS = ["Resume este lead", "¿Qué le falta para cerrar?", "¿Qué otro auto de mi stock le ofrezco?"];

const newId = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function context(pathname: string): { leadId?: string; vehicleId?: string; label?: string } {
  const lead = /^\/solicitudes\/([0-9a-f-]{36})/i.exec(pathname);
  if (lead) return { leadId: lead[1], label: "este lead" };
  const vehicle = /^\/vehiculos\/editar\/([0-9a-f-]{36})/i.exec(pathname);
  if (vehicle) return { vehicleId: vehicle[1], label: "este auto" };
  return {};
}

function MiaText({ text }: { text: string }) {
  const inline = (t: string, k: string) =>
    t.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? (
        <strong key={`${k}-${i}`}>{part.slice(2, -2)}</strong>
      ) : (
        <Fragment key={`${k}-${i}`}>{part}</Fragment>
      ),
    );
  return (
    <div className="space-y-1.5">
      {text
        .replace(/\r\n/g, "\n")
        .split("\n")
        .map((raw, i) => {
          const line = raw.trim();
          if (!line) return null;
          const item = /^(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
          return item ? (
            <p key={i} className="flex gap-1.5 pl-1">
              <span aria-hidden>•</span>
              <span>{inline(item[1], String(i))}</span>
            </p>
          ) : (
            <p key={i}>{inline(line, String(i))}</p>
          );
        })}
    </div>
  );
}

function load(): { sessionId: string; messages: Msg[] } {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(STORE) || "null");
    if (saved && typeof saved.sessionId === "string" && Array.isArray(saved.messages)) {
      return {
        sessionId: saved.sessionId,
        messages: saved.messages.map((m: Msg) => (m.pending?.status === "working" ? { ...m, pending: { ...m.pending, status: "pending" } } : m)),
      };
    }
  } catch {
    // sin almacenamiento
  }
  return { sessionId: newId("crm-widget"), messages: [] };
}

export function CrmMiaWidget({ canWrite }: { canWrite: boolean }) {
  const pathname = usePathname();
  const ctx = useMemo(() => context(pathname), [pathname]);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ sessionId: string; messages: Msg[] } | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [chips, setChips] = useState<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);


  useEffect(() => {
    if (!state) return;
    try {
      window.sessionStorage.setItem(STORE, JSON.stringify({ sessionId: state.sessionId, messages: state.messages.slice(-50) }));
    } catch {
      // sin almacenamiento
    }
  }, [state]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [state?.messages.length, busy, open]);

  const push = useCallback((m: Msg) => setState((s) => (s ? { ...s, messages: [...s.messages, m] } : s)), []);

  const send = useCallback(
    async (raw: string) => {
      const message = raw.trim();
      if (!message || busy || !state) return;
      setText("");
      setChips([]);
      setBusy(true);
      push({ id: newId("u"), role: "user", text: message });
      try {
        const res = await crmFetch("/api/crm/mia", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message, sessionId: state.sessionId, leadId: ctx.leadId, vehicleId: ctx.vehicleId }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          push({ id: newId("e"), role: "mia", text: data?.error || "No pudimos hablar con MIA.", error: true });
          return;
        }
        push({
          id: data.traceId || newId("m"),
          role: "mia",
          text: data.reply || "",
          agent: typeof data.agent === "string" ? data.agent : undefined,
          activity: Array.isArray(data.activity) ? data.activity.filter((a: Step) => a?.kind !== "route").slice(0, 6) : undefined,
          actions: Array.isArray(data.actions)
            ? data.actions.filter((a: { href?: unknown }) => typeof a?.href === "string" && a.href.startsWith("/")).slice(0, 3)
            : undefined,
          pending: data.pendingAction ? { ...data.pendingAction, status: "pending" } : undefined,
        });
        setChips(Array.isArray(data.suggestions) ? data.suggestions.slice(0, 3) : []);
      } catch {
        push({ id: newId("e"), role: "mia", text: "No pudimos conectar con MIA. Inténtalo de nuevo.", error: true });
      } finally {
        setBusy(false);
      }
    },
    [busy, state, ctx.leadId, ctx.vehicleId, push],
  );

  const decide = useCallback(
    async (msg: Msg, decision: "confirm" | "cancel") => {
      if (!msg.pending || msg.pending.status !== "pending") return;
      const set = (status: Pending["status"]) =>
        setState((s) =>
          s ? { ...s, messages: s.messages.map((m) => (m.id === msg.id && m.pending ? { ...m, pending: { ...m.pending, status } } : m)) } : s,
        );
      set("working");
      try {
        const res = await crmFetch(`/api/crm/mia/actions/${msg.pending.id}/${decision}`, { method: "POST" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          set(res.status === 404 || res.status === 409 ? "failed" : "pending");
          push({ id: newId("e"), role: "mia", text: data?.error || "No pudimos completar la acción.", error: true });
          return;
        }
        set(decision === "confirm" ? "done" : "cancelled");
        if (data.reply) {
          push({
            id: newId("m"),
            role: "mia",
            text: data.reply,
            actions: Array.isArray(data.actions) ? data.actions.filter((a: { href?: unknown }) => typeof a?.href === "string" && a.href.startsWith("/")) : undefined,
          });
        }
        setChips(Array.isArray(data.suggestions) ? data.suggestions.slice(0, 3) : []);
      } catch {
        set("pending");
      }
    },
    [push],
  );

  const reset = () => {
    setState({ sessionId: newId("crm-widget"), messages: [] });
    setChips([]);
  };

  const messages = state?.messages ?? [];
  const starters = ctx.leadId ? LEAD_STARTERS : STARTERS;

  return (
    <>
      {open ? (
        <div
          role="dialog"
          aria-label="Asistente MIA"
          className="fixed bottom-20 right-4 z-50 flex h-[min(600px,calc(100dvh-7rem))] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-2xl lg:bottom-5"
        >
          <header className="flex items-center gap-2.5 bg-[var(--fm-navy)] px-4 py-3 text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--fm-lime)] text-[var(--fm-navy)]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight">MIA</p>
              <p className="truncate text-[11px] text-white/65">
                {busy ? "Trabajando…" : ctx.label ? `Te ayudo con ${ctx.label}` : "Ingresa autos, gestiona leads y escribe avisos"}
              </p>
            </div>
            {messages.length > 0 ? (
              <button type="button" onClick={reset} aria-label="Nueva conversación" title="Nueva conversación" className="rounded-full p-1.5 text-white/70 hover:bg-white/10 hover:text-white">
                <RotateCcw className="h-4 w-4" />
              </button>
            ) : null}
            <button type="button" onClick={() => setOpen(false)} aria-label="Cerrar MIA" className="rounded-full p-1.5 text-white/70 hover:bg-white/10 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-sm" aria-live="polite">
            {messages.length === 0 ? (
              <div className="space-y-3">
                <p className="text-[var(--muted-foreground)]">
                  Pídeme cosas como lo harías con un asistente: «ingresa la patente ABCD12», «resume este lead» o «escribe el aviso de este auto».
                  Nada se guarda sin que lo confirmes.
                </p>
                <div className="grid gap-1.5">
                  {starters.map((s) => (
                    <button key={s} type="button" onClick={() => void send(s)} className="flex items-center justify-between rounded-lg border border-[var(--border)] px-3 py-2 text-left text-[13px] hover:bg-[var(--muted)]">
                      {s} <ChevronRight className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {messages.map((m) =>
              m.role === "user" ? (
                <div key={m.id} className="flex justify-end">
                  <p className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-md bg-[var(--fm-navy)] px-3 py-2 text-white">{m.text}</p>
                </div>
              ) : (
                <div key={m.id} className="max-w-[92%]">
                  <p className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                    <Bot className="h-3 w-3" /> MIA{m.agent && AGENT[m.agent] ? ` · ${AGENT[m.agent]}` : ""}
                  </p>
                  {m.activity?.length ? (
                    <ul className="mb-1.5 space-y-0.5 text-[11px] text-[var(--muted-foreground)]">
                      {m.activity.map((a, i) => (
                        <li key={i} className="flex gap-1">
                          <CheckCircle2 className="mt-[2px] h-3 w-3 shrink-0 text-emerald-600" /> {a.text}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <div className={`rounded-2xl rounded-tl-md px-3 py-2 ${m.error ? "bg-red-50 text-red-800" : "bg-[var(--muted)]"}`}>
                    <MiaText text={m.text} />
                  </div>
                  {m.pending ? (
                    <div className="mt-2 rounded-xl border border-[var(--border)] p-3 text-[13px]">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">MIA propone</p>
                      <p className="mt-1">{m.pending.summary}</p>
                      {m.pending.status === "done" ? (
                        <p className="mt-2 flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> Hecho</p>
                      ) : m.pending.status === "cancelled" ? (
                        <p className="mt-2 text-[var(--muted-foreground)]">Descartado</p>
                      ) : m.pending.status === "failed" ? (
                        <p className="mt-2 text-[var(--muted-foreground)]">Ya no está disponible</p>
                      ) : (
                        <div className="mt-2 flex gap-2">
                          <button
                            type="button"
                            disabled={!canWrite || m.pending.status === "working"}
                            onClick={() => void decide(m, "confirm")}
                            className="inline-flex items-center gap-1 rounded-lg bg-[var(--fm-navy)] px-3 py-1.5 font-medium text-white disabled:opacity-60"
                          >
                            {m.pending.status === "working" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                            {m.pending.confirmLabel}
                          </button>
                          <button type="button" disabled={m.pending.status === "working"} onClick={() => void decide(m, "cancel")} className="rounded-lg border border-[var(--border)] px-3 py-1.5">
                            Descartar
                          </button>
                        </div>
                      )}
                      {!canWrite ? <p className="mt-1.5 text-[11px] text-[var(--muted-foreground)]">Tu cuenta es de solo lectura.</p> : null}
                    </div>
                  ) : null}
                  {m.actions?.length ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {m.actions.map((a) => (
                        <Link key={a.href + a.label} href={a.href} className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] px-3 py-1 text-[12px] font-medium hover:bg-[var(--muted)]">
                          {a.label} <ChevronRight className="h-3 w-3" />
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </div>
              ),
            )}
            {busy ? (
              <p className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> MIA está trabajando…
              </p>
            ) : null}
          </div>

          {chips.length > 0 && !busy ? (
            <div className="flex gap-1.5 overflow-x-auto px-4 pb-2">
              {chips.map((c) => (
                <button key={c} type="button" onClick={() => void send(c)} className="shrink-0 rounded-full border border-[var(--border)] px-3 py-1 text-[12px] hover:bg-[var(--muted)]">
                  {c}
                </button>
              ))}
            </div>
          ) : null}

          <form
            className="flex items-center gap-2 border-t border-[var(--border)] px-3 py-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send(text);
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={2000}
              placeholder={ctx.leadId ? "Pregunta por este lead…" : "Ej.: ingresa la patente ABCD12"}
              aria-label="Mensaje para MIA"
              className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm outline-none focus:border-[var(--fm-navy)]"
            />
            <button type="submit" disabled={busy || !text.trim()} aria-label="Enviar" className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--fm-navy)] text-white disabled:opacity-50">
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => {
          // Se carga al abrir por primera vez (sessionStorage solo existe en el navegador).
          if (!state) setState(load());
          setOpen(true);
        }}
        aria-label={open ? "Cerrar MIA" : "Abrir MIA"}
        aria-expanded={open}
        className="fixed bottom-20 right-4 z-40 flex items-center gap-2 rounded-full bg-[var(--fm-navy)] py-2.5 pl-2.5 pr-4 text-sm font-semibold text-white shadow-lg transition hover:brightness-110 lg:bottom-5"
        style={open ? { display: "none" } : undefined}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--fm-lime)] text-[var(--fm-navy)]">
          <Sparkles className="h-4 w-4" />
        </span>
        MIA
      </button>
    </>
  );
}
