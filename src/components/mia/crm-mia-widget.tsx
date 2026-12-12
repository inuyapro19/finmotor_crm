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
import { AlarmClock, Bot, Car, CheckCircle2, ChevronRight, Loader2, MessageCircle, RotateCcw, Send, Sparkles, X } from "lucide-react";
import { crmFetch } from "@/lib/api/crm-fetch";

type Step = { kind: string; text: string };
type Pending = {
  id: string;
  kind?: string;
  summary: string;
  confirmLabel: string;
  /** Texto editable antes de confirmar (WhatsApp al cliente). */
  draft?: string;
  status: "pending" | "working" | "done" | "cancelled" | "failed";
};
type BriefTask = { id: string; leadId: string; title: string; dueAt: string | null; leadContactName?: string | null };
type BriefDrive = { leadId: string; vehicleId: string; contactName: string | null; vehicleLabel: string | null; scheduledAt: string };
type BriefStale = { leadId: string; contactName: string | null; reason: "no_reply" | "idle"; days: number; hasPhone: boolean };
type Briefing = { tasks: { overdue: BriefTask[]; today: BriefTask[] }; testDrives: BriefDrive[]; stale: BriefStale[] };
type Msg = {
  id: string;
  role: "user" | "mia";
  text: string;
  agent?: string;
  activity?: Step[];
  actions?: { label: string; href: string }[];
  pending?: Pending;
  /** Resumen del día (tarjetas) que MIA arma sin modelo. */
  briefing?: Briefing;
  error?: boolean;
};

const STORE = "crm:mia:widget";
const AGENT: Record<string, string> = { crm: "CRM", stock: "Stock", contenido: "Contenido", vendedor: "Venta" };
const STARTERS = ["¿Quién no me responde?", "Ingresar un auto por patente", "¿Qué autos tengo en stock?"];
const LEAD_STARTERS = ["Resume este lead", "Escríbele por WhatsApp", "Agenda un test drive", "¿Qué le falta para cerrar?"];
const DAY_KEY = "crm:mia:briefing-day";
const NUDGED_KEY = "crm:mia:lead-nudged";

const firstName = (n?: string | null) => (n || "").trim().split(/\s+/)[0] || "Cliente";
const chileDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
const hhmm = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "";
const briefCount = (b: Briefing | null) =>
  b ? b.tasks.overdue.length + b.tasks.today.length + b.testDrives.length + b.stale.length : 0;
const greeting = () => {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  return h < 12 ? "Buen día ☀️" : h < 20 ? "Buenas tardes 👋" : "Buenas noches 🌙";
};
const isWaLink = (href: string) => href.startsWith("https://wa.me/");
const cleanActions = (raw: unknown) =>
  Array.isArray(raw)
    ? raw
        .filter((a: { href?: unknown; label?: unknown }) => typeof a?.href === "string" && typeof a?.label === "string" && (a.href.startsWith("/") || isWaLink(a.href)))
        .slice(0, 3)
    : undefined;

function storageGet(store: Storage | undefined, key: string): string | null {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function storageSet(store: Storage | undefined, key: string, value: string) {
  try {
    store?.setItem(key, value);
  } catch {
    // sin almacenamiento
  }
}

function briefingText(b: Briefing): string {
  const parts: string[] = [];
  const meetings = b.testDrives.length;
  const tasks = b.tasks.today.length;
  if (meetings || tasks) {
    const bits = [
      meetings ? `${meetings} test drive${meetings > 1 ? "s" : ""}` : "",
      tasks ? `${tasks} tarea${tasks > 1 ? "s" : ""}` : "",
    ].filter(Boolean);
    parts.push(`Hoy tienes ${bits.join(" y ")}.`);
  } else {
    parts.push("Hoy no tienes test drives ni tareas con hora.");
  }
  if (b.tasks.overdue.length) parts.push(`Tienes ${b.tasks.overdue.length} tarea${b.tasks.overdue.length > 1 ? "s" : ""} atrasada${b.tasks.overdue.length > 1 ? "s" : ""}.`);
  if (b.stale.length) {
    const s = b.stale[0];
    const who = firstName(s.contactName);
    parts.push(
      s.reason === "no_reply" ? `${who} no responde hace ${s.days} días.` : `${who} lleva ${s.days} días sin movimiento.`,
    );
    if (b.stale.length > 1) parts.push(`Y ${b.stale.length - 1} lead${b.stale.length > 2 ? "s" : ""} más se están enfriando.`);
  }
  return `${greeting()} ${parts.join(" ")}`;
}

function BriefingCards({ b, onWrite }: { b: Briefing; onWrite: (s: BriefStale) => void }) {
  const row = "flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-2 text-[12.5px]";
  return (
    <div className="mt-2 space-y-1.5">
      {b.testDrives.map((d) => (
        <Link key={`td-${d.leadId}-${d.vehicleId}`} href={`/solicitudes/${d.leadId}`} className={`${row} hover:bg-[var(--muted)]`}>
          <Car className="h-3.5 w-3.5 shrink-0 text-[var(--fm-navy)]" />
          <span className="min-w-0 flex-1 truncate">
            <strong>{hhmm(d.scheduledAt)}</strong> · Test drive · {firstName(d.contactName)}
            {d.vehicleLabel ? ` · ${d.vehicleLabel}` : ""}
          </span>
          <ChevronRight className="h-3 w-3 shrink-0" />
        </Link>
      ))}
      {[...b.tasks.overdue.map((t) => ({ t, late: true })), ...b.tasks.today.map((t) => ({ t, late: false }))].slice(0, 6).map(({ t, late }) => (
        <Link key={`t-${t.id}`} href={`/solicitudes/${t.leadId}`} className={`${row} hover:bg-[var(--muted)]`}>
          <AlarmClock className={`h-3.5 w-3.5 shrink-0 ${late ? "text-red-600" : "text-[var(--fm-navy)]"}`} />
          <span className="min-w-0 flex-1 truncate">
            <strong>{late ? "Atrasada" : hhmm(t.dueAt)}</strong> · {t.title} · {firstName(t.leadContactName)}
          </span>
          <ChevronRight className="h-3 w-3 shrink-0" />
        </Link>
      ))}
      {b.stale.slice(0, 5).map((s) => (
        <div key={`s-${s.leadId}`} className={row}>
          <MessageCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          <span className="min-w-0 flex-1 truncate">
            <strong>{firstName(s.contactName)}</strong> · {s.reason === "no_reply" ? `no responde hace ${s.days} días` : `${s.days} días sin movimiento`}
          </span>
          {s.hasPhone ? (
            <button type="button" onClick={() => onWrite(s)} className="shrink-0 rounded-full bg-[var(--fm-navy)] px-2.5 py-0.5 text-[11px] font-medium text-white">
              Escribirle
            </button>
          ) : null}
          <Link href={`/solicitudes/${s.leadId}`} aria-label="Abrir lead" className="shrink-0 rounded-full p-1 hover:bg-[var(--muted)]">
            <ChevronRight className="h-3 w-3" />
          </Link>
        </div>
      ))}
    </div>
  );
}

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
  // Se guarda al tiro: dos llamadas seguidas a load() deben dar la misma sesión.
  const fresh = { sessionId: newId("crm-widget"), messages: [] as Msg[] };
  storageSet(window.sessionStorage, STORE, JSON.stringify(fresh));
  return fresh;
}

export function CrmMiaWidget({ canWrite }: { canWrite: boolean }) {
  const pathname = usePathname();
  const ctx = useMemo(() => context(pathname), [pathname]);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ sessionId: string; messages: Msg[] } | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [chips, setChips] = useState<string[]>([]);
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [dayShown, setDayShown] = useState(true);
  /** Sube cuando se descarta un aviso, para recalcularlo (lo descartado vive en storage). */
  const [nudgeTick, setNudgeTick] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  // Resumen del día: se pide una vez al cargar el CRM (sin modelo, barato).
  useEffect(() => {
    let alive = true;
    crmFetch("/api/crm/mia/briefing")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d?.tasks || !Array.isArray(d.stale)) return;
        setBriefing(d as Briefing);
        setDayShown(storageGet(window.localStorage, DAY_KEY) === chileDay());
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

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
    async (raw: string, opts?: { leadId?: string }) => {
      const message = raw.trim();
      if (!message || busy) return;
      // Puede llegar desde un aviso con el chat aún sin cargar: la sesión sale del storage.
      const sessionId = (state ?? load()).sessionId;
      setState((s) => s ?? load());
      setText("");
      setChips([]);
      setBusy(true);
      push({ id: newId("u"), role: "user", text: message });
      try {
        const res = await crmFetch("/api/crm/mia", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message, sessionId, leadId: opts?.leadId ?? ctx.leadId, vehicleId: opts?.leadId ? undefined : ctx.vehicleId }),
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
          actions: cleanActions(data.actions),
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
        const draft = decision === "confirm" ? msg.pending.draft?.trim() : undefined;
        const res = await crmFetch(`/api/crm/mia/actions/${msg.pending.id}/${decision}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(draft ? { text: draft } : {}),
        });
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
            actions: cleanActions(data.actions),
          });
        }
        setChips(Array.isArray(data.suggestions) ? data.suggestions.slice(0, 3) : []);
      } catch {
        set("pending");
      }
    },
    [push],
  );

  const editDraft = (id: string, draft: string) =>
    setState((s) => (s ? { ...s, messages: s.messages.map((m) => (m.id === id && m.pending ? { ...m, pending: { ...m.pending, draft } } : m)) } : s));

  const openChat = useCallback(() => {
    // Se carga al abrir por primera vez (sessionStorage solo existe en el navegador).
    setState((s) => s ?? load());
    setOpen(true);
  }, []);

  /** Abre el chat con el resumen del día como tarjetas (y lo marca visto hoy). */
  const showDay = useCallback(() => {
    if (!briefing) return;
    openChat();
    storageSet(window.localStorage, DAY_KEY, chileDay());
    setDayShown(true);
    setState((s) => {
      const base = s ?? load();
      return { ...base, messages: [...base.messages, { id: newId("day"), role: "mia", text: briefingText(briefing), briefing }] };
    });
    setChips(["¿Quién no me responde?", "Ingresar un auto por patente"]);
  }, [briefing, openChat]);

  const writeTo = useCallback(
    (s: BriefStale) => {
      openChat();
      void send(`Redacta un WhatsApp de seguimiento para ${firstName(s.contactName)}`, { leadId: s.leadId });
    },
    [openChat, send],
  );

  // Avisos proactivos (chat cerrado). Prioridad: el lead que tienes abierto se está enfriando;
  // si no, el resumen del día una vez por jornada.
  const nudge = useMemo(() => {
    void nudgeTick;
    if (open || !briefing || typeof window === "undefined") return null;
    const session = window.sessionStorage;
    const staleHere = ctx.leadId ? briefing.stale.find((s) => s.leadId === ctx.leadId) : undefined;
    if (staleHere && storageGet(session, `${NUDGED_KEY}:${staleHere.leadId}`) !== "1") {
      const who = firstName(staleHere.contactName);
      const mark = () => storageSet(session, `${NUDGED_KEY}:${staleHere.leadId}`, "1");
      return {
        text:
          staleHere.reason === "no_reply"
            ? `${who} no responde hace ${staleHere.days} días. ¿Le preparo un mensaje para que lo apruebes?`
            : `${who} lleva ${staleHere.days} días sin movimiento. ¿Le escribo para retomar?`,
        cta: staleHere.hasPhone ? "Sí, prepáralo" : "Ver qué hago",
        run: () => {
          mark();
          openChat();
          void send(staleHere.hasPhone ? "Redacta un WhatsApp de seguimiento para este cliente" : "¿Cuál es el próximo paso con este lead?");
        },
        dismiss: () => {
          mark();
          setNudgeTick((t) => t + 1);
        },
      };
    }
    if (!dayShown && briefCount(briefing) > 0) {
      return {
        text: briefingText(briefing),
        cta: "Ver mi día",
        run: showDay,
        dismiss: () => {
          storageSet(window.localStorage, DAY_KEY, chileDay());
          setDayShown(true);
        },
      };
    }
    return null;
  }, [open, briefing, ctx.leadId, dayShown, openChat, send, showDay, nudgeTick]);

  const reset = () => {
    setState({ sessionId: newId("crm-widget"), messages: [] });
    setChips([]);
  };

  const messages = state?.messages ?? [];
  const starters = ctx.leadId ? LEAD_STARTERS : STARTERS;
  const pendingCount = dayShown ? 0 : briefCount(briefing);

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
                  {!ctx.leadId && briefing ? (
                    <button type="button" onClick={showDay} className="flex items-center justify-between rounded-lg border border-[var(--fm-navy)] bg-[var(--fm-navy)] px-3 py-2 text-left text-[13px] font-medium text-white hover:brightness-110">
                      ¿Qué tengo hoy?{briefCount(briefing) ? ` (${briefCount(briefing)})` : ""} <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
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
                  {m.briefing ? <BriefingCards b={m.briefing} onWrite={writeTo} /> : null}
                  {m.pending ? (
                    <div className="mt-2 rounded-xl border border-[var(--border)] p-3 text-[13px]">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">MIA propone</p>
                      <p className="mt-1">{m.pending.summary}</p>
                      {typeof m.pending.draft === "string" ? (
                        m.pending.status === "pending" || m.pending.status === "working" ? (
                          <textarea
                            value={m.pending.draft}
                            onChange={(e) => editDraft(m.id, e.target.value)}
                            disabled={m.pending.status === "working"}
                            maxLength={1000}
                            rows={Math.min(8, Math.max(3, Math.ceil(m.pending.draft.length / 42)))}
                            aria-label="Mensaje para el cliente (puedes editarlo)"
                            className="mt-2 w-full resize-none rounded-lg border border-emerald-200 bg-emerald-50/60 px-2.5 py-2 text-[13px] leading-snug outline-none focus:border-[var(--fm-navy)]"
                          />
                        ) : (
                          <p className="mt-2 whitespace-pre-line rounded-lg bg-emerald-50/60 px-2.5 py-2 text-[13px]">{m.pending.draft}</p>
                        )
                      ) : null}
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
                            disabled={!canWrite || m.pending.status === "working" || (typeof m.pending.draft === "string" && !m.pending.draft.trim())}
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
                      {m.actions.map((a) =>
                        isWaLink(a.href) ? (
                          <a key={a.href} href={a.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-[12px] font-medium text-white hover:bg-emerald-700">
                            <MessageCircle className="h-3 w-3" /> {a.label}
                          </a>
                        ) : (
                          <Link key={a.href + a.label} href={a.href} className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] px-3 py-1 text-[12px] font-medium hover:bg-[var(--muted)]">
                            {a.label} <ChevronRight className="h-3 w-3" />
                          </Link>
                        ),
                      )}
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

      {!open && nudge ? (
        <div role="status" aria-live="polite" className="fixed bottom-[8.5rem] right-4 z-40 w-[min(300px,calc(100vw-2rem))] rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 pr-8 text-[13px] shadow-xl lg:bottom-[4.5rem]">
          <button type="button" onClick={nudge.dismiss} aria-label="Cerrar aviso de MIA" className="absolute right-2 top-2 rounded-full p-1 text-[var(--muted-foreground)] hover:bg-[var(--muted)]">
            <X className="h-3.5 w-3.5" />
          </button>
          <p className="leading-snug">{nudge.text}</p>
          <button type="button" onClick={nudge.run} className="mt-2 rounded-full bg-[var(--fm-navy)] px-3 py-1.5 text-[12px] font-semibold text-white hover:brightness-110">
            {nudge.cta}
          </button>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => (pendingCount > 0 && !state?.messages.length ? showDay() : openChat())}
        aria-label={open ? "Cerrar MIA" : "Abrir MIA"}
        aria-expanded={open}
        className="fixed bottom-20 right-4 z-40 flex items-center gap-2 rounded-full bg-[var(--fm-navy)] py-2.5 pl-2.5 pr-4 text-sm font-semibold text-white shadow-lg transition hover:brightness-110 lg:bottom-5"
        style={open ? { display: "none" } : undefined}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--fm-lime)] text-[var(--fm-navy)]">
          <Sparkles className="h-4 w-4" />
        </span>
        MIA
        {pendingCount > 0 ? (
          <span aria-label={`${pendingCount} pendientes`} className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white">
            {pendingCount > 9 ? "9+" : pendingCount}
          </span>
        ) : null}
      </button>
    </>
  );
}
