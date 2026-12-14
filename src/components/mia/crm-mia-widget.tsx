"use client";

/**
 * MIA en el CRM y en el backoffice: mismo diseño que el chat de finmotor.cl (panel oscuro,
 * avatar, actividad del agente, burbujas) y un globo que se puede arrastrar para que no tape
 * botones (la posición se recuerda en este navegador).
 *
 * - CRM: conversa y EJECUTA acciones con confirmación (ingresar autos, tareas, WhatsApp), resume
 *   el día y entrega datos estratégicos y avisos de la automotora. Sabe en qué pantalla estás
 *   (lead o auto) y se lo pasa a MIA como contexto.
 * - Backoffice: lo mismo para la red de automotoras (solo agregados, sin datos de clientes).
 * - La conversación sobrevive al navegar y al recargar (misma pestaña).
 * - La automotora la decide el backend; este componente nunca la elige.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlarmClock,
  BarChart3,
  Car,
  Check,
  ChevronRight,
  CalendarCheck2,
  Loader2,
  MessageCircle,
  Move,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import { crmFetch } from "@/lib/api/crm-fetch";
import { badAlerts, InsightsCard, insightsText, isInsights, type Insights } from "./mia-insights";
import { useDragPosition, type DragPos } from "./use-drag-position";

type Variant = "crm" | "backoffice";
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
  /** Datos estratégicos y avisos (tarjeta) que MIA arma sin modelo. */
  insights?: Insights;
  error?: boolean;
};

const CONFIG: Record<
  Variant,
  {
    api: string;
    store: string;
    posKey: string;
    tagline: string;
    briefing: boolean;
    starters: string[];
    placeholder: string;
    vehicleHref?: (id: string) => string;
  }
> = {
  crm: {
    api: "/api/crm/mia",
    store: "crm:mia:widget",
    posKey: "crm:mia:launcher-pos",
    tagline: "Tu copiloto de ventas",
    briefing: true,
    starters: ["¿Quién no me responde?", "Ingresar un auto por patente", "¿Qué auto se me está quedando?"],
    placeholder: "Ej.: ¿cómo vamos este mes?",
    vehicleHref: (id) => `/vehiculos/editar/${id}`,
  },
  backoffice: {
    api: "/api/backoffice/mia",
    store: "bo:mia:widget",
    posKey: "bo:mia:launcher-pos",
    tagline: "La red de un vistazo",
    briefing: false,
    starters: ["¿Qué automotoras van mal?", "¿Quién responde más rápido?", "¿Dónde hay stock detenido?"],
    placeholder: "Ej.: ¿cómo va la red este mes?",
  },
};

const AGENT: Record<string, string> = { crm: "Copiloto", stock: "Stock", contenido: "Contenido", vendedor: "Venta" };
const LEAD_STARTERS = ["Resume este lead", "Escríbele por WhatsApp", "Agenda un test drive", "¿Qué le falta para cerrar?"];
const DAY_KEY = "crm:mia:briefing-day";
const ALERT_DAY_KEY = "mia:alerts-day";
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
    const bits = [meetings ? `${meetings} test drive${meetings > 1 ? "s" : ""}` : "", tasks ? `${tasks} tarea${tasks > 1 ? "s" : ""}` : ""].filter(Boolean);
    parts.push(`Hoy tienes ${bits.join(" y ")}.`);
  } else {
    parts.push("Hoy no tienes test drives ni tareas con hora.");
  }
  if (b.tasks.overdue.length) parts.push(`Tienes ${b.tasks.overdue.length} tarea${b.tasks.overdue.length > 1 ? "s" : ""} atrasada${b.tasks.overdue.length > 1 ? "s" : ""}.`);
  if (b.stale.length) {
    const s = b.stale[0];
    const who = firstName(s.contactName);
    parts.push(s.reason === "no_reply" ? `${who} no responde hace ${s.days} días.` : `${who} lleva ${s.days} días sin movimiento.`);
    if (b.stale.length > 1) parts.push(`Y ${b.stale.length - 1} lead${b.stale.length > 2 ? "s" : ""} más se están enfriando.`);
  }
  return `${greeting()} ${parts.join(" ")}`;
}

function MiaAvatar({ size = 36, pulsing = false }: { size?: number; pulsing?: boolean }) {
  return (
    <span
      className={`mia-avatar-ring relative inline-flex shrink-0 items-center justify-center rounded-full p-[1.5px] ${pulsing ? "mia-pulse-ring" : ""}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <span className="flex h-full w-full overflow-hidden rounded-full bg-[var(--mia-bg-0)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/mia/avatar_v1.jpeg" alt="" className="h-full w-full object-cover" style={{ objectPosition: "center 30%" }} draggable={false} />
      </span>
    </span>
  );
}

function BriefingCards({ b, onWrite }: { b: Briefing; onWrite: (s: BriefStale) => void }) {
  const row = "flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 text-[12.5px] text-white/85";
  return (
    <div className="mt-2 space-y-1.5">
      {b.testDrives.map((d) => (
        <Link key={`td-${d.leadId}-${d.vehicleId}`} href={`/solicitudes/${d.leadId}`} className={`${row} hover:bg-white/[0.07]`}>
          <Car className="h-3.5 w-3.5 shrink-0 text-[var(--mia-emerald-300)]" />
          <span className="min-w-0 flex-1 truncate">
            <strong className="text-white">{hhmm(d.scheduledAt)}</strong> · Test drive · {firstName(d.contactName)}
            {d.vehicleLabel ? ` · ${d.vehicleLabel}` : ""}
          </span>
          <ChevronRight className="h-3 w-3 shrink-0 text-white/40" />
        </Link>
      ))}
      {[...b.tasks.overdue.map((t) => ({ t, late: true })), ...b.tasks.today.map((t) => ({ t, late: false }))].slice(0, 6).map(({ t, late }) => (
        <Link key={`t-${t.id}`} href={`/solicitudes/${t.leadId}`} className={`${row} hover:bg-white/[0.07]`}>
          <AlarmClock className={`h-3.5 w-3.5 shrink-0 ${late ? "text-amber-300" : "text-[var(--mia-emerald-300)]"}`} />
          <span className="min-w-0 flex-1 truncate">
            <strong className="text-white">{late ? "Atrasada" : hhmm(t.dueAt)}</strong> · {t.title} · {firstName(t.leadContactName)}
          </span>
          <ChevronRight className="h-3 w-3 shrink-0 text-white/40" />
        </Link>
      ))}
      {b.stale.slice(0, 5).map((s) => (
        <div key={`s-${s.leadId}`} className={row}>
          <MessageCircle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span className="min-w-0 flex-1 truncate">
            <strong className="text-white">{firstName(s.contactName)}</strong> · {s.reason === "no_reply" ? `no responde hace ${s.days} días` : `${s.days} días sin movimiento`}
          </span>
          {s.hasPhone ? (
            <button type="button" onClick={() => onWrite(s)} className="shrink-0 rounded-full bg-[var(--mia-emerald-500)] px-2.5 py-0.5 text-[11px] font-semibold text-[#06090a] hover:brightness-110">
              Escribirle
            </button>
          ) : null}
          <Link href={`/solicitudes/${s.leadId}`} aria-label="Abrir lead" className="shrink-0 rounded-full p-1 text-white/40 hover:bg-white/10 hover:text-white">
            <ChevronRight className="h-3 w-3" />
          </Link>
        </div>
      ))}
    </div>
  );
}

const newId = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function context(pathname: string, variant: Variant): { leadId?: string; vehicleId?: string; label?: string } {
  if (variant !== "crm") return {};
  const lead = /^\/solicitudes\/([0-9a-f-]{36})/i.exec(pathname);
  if (lead) return { leadId: lead[1], label: "este lead" };
  const vehicle = /^\/vehiculos\/editar\/([0-9a-f-]{36})/i.exec(pathname);
  if (vehicle) return { vehicleId: vehicle[1], label: "este auto" };
  return {};
}

function MiaText({ text }: { text: string }) {
  const inline = (t: string, k: string) =>
    t.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <strong key={`${k}-${i}`}>{part.slice(2, -2)}</strong> : <Fragment key={`${k}-${i}`}>{part}</Fragment>,
    );
  return (
    <div className="mia-prose space-y-1.5 text-[13.5px]">
      {text
        .replace(/\r\n/g, "\n")
        .split("\n")
        .map((raw, i) => {
          const line = raw.trim();
          if (!line) return null;
          const item = /^(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
          return item ? (
            <p key={i} className="flex gap-1.5 pl-1">
              <span aria-hidden className="text-[var(--mia-emerald-300)]">•</span>
              <span>{inline(item[1], String(i))}</span>
            </p>
          ) : (
            <p key={i}>{inline(line, String(i))}</p>
          );
        })}
    </div>
  );
}

function load(store: string): { sessionId: string; messages: Msg[] } {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(store) || "null");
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
  const fresh = { sessionId: newId("mia-widget"), messages: [] as Msg[] };
  storageSet(window.sessionStorage, store, JSON.stringify(fresh));
  return fresh;
}

/** Posición inicial del globo: abajo a la derecha, sobre la barra inferior en móvil. */
const defaultPos = (): DragPos => ({ right: 16, bottom: window.innerWidth < 1024 ? 84 : 20 });

export function CrmMiaWidget({ canWrite, variant = "crm" }: { canWrite: boolean; variant?: Variant }) {
  const cfg = CONFIG[variant];
  const pathname = usePathname();
  const ctx = useMemo(() => context(pathname, variant), [pathname, variant]);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ sessionId: string; messages: Msg[] } | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [chips, setChips] = useState<string[]>([]);
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [insights, setInsights] = useState<Insights | null>(null);
  const [dayShown, setDayShown] = useState(true);
  const [alertsShown, setAlertsShown] = useState(true);
  /** Sube cuando se descarta un aviso, para recalcularlo (lo descartado vive en storage). */
  const [nudgeTick, setNudgeTick] = useState(0);
  const [viewport, setViewport] = useState({ w: 1280, h: 800 });
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { pos, dragging, reset: resetPos, guardClick, handlers: dragHandlers } = useDragPosition(cfg.posKey, defaultPos);

  useEffect(() => {
    const size = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    const frame = window.requestAnimationFrame(size);
    window.addEventListener("resize", size);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", size);
    };
  }, []);

  // Resumen del día y datos del negocio: una vez al cargar (sin modelo, barato).
  useEffect(() => {
    let alive = true;
    if (cfg.briefing) {
      crmFetch(`${cfg.api}/briefing`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!alive || !d?.tasks || !Array.isArray(d.stale)) return;
          setBriefing(d as Briefing);
          setDayShown(storageGet(window.localStorage, DAY_KEY) === chileDay());
        })
        .catch(() => undefined);
    }
    crmFetch(`${cfg.api}/insights`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !isInsights(d)) return;
        setInsights(d);
        setAlertsShown(storageGet(window.localStorage, `${ALERT_DAY_KEY}:${variant}`) === chileDay());
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [cfg.api, cfg.briefing, variant]);

  useEffect(() => {
    if (!state) return;
    try {
      window.sessionStorage.setItem(cfg.store, JSON.stringify({ sessionId: state.sessionId, messages: state.messages.slice(-50) }));
    } catch {
      // sin almacenamiento
    }
  }, [state, cfg.store]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [state?.messages.length, busy, open]);

  // Al abrir, el foco va al campo de texto.
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const push = useCallback((m: Msg) => setState((s) => (s ? { ...s, messages: [...s.messages, m] } : s)), []);

  const send = useCallback(
    async (raw: string, opts?: { leadId?: string }) => {
      const message = raw.trim();
      if (!message || busy) return;
      // Puede llegar desde un aviso con el chat aún sin cargar: la sesión sale del storage.
      const sessionId = (state ?? load(cfg.store)).sessionId;
      setState((s) => s ?? load(cfg.store));
      setText("");
      setChips([]);
      setBusy(true);
      push({ id: newId("u"), role: "user", text: message });
      try {
        const res = await crmFetch(cfg.api, {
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
        // En el backoffice los atajos del CRM («¿Qué tengo hoy?») no aplican: se usan los de la red.
        setChips(variant === "backoffice" ? cfg.starters.slice(0, 2) : Array.isArray(data.suggestions) ? data.suggestions.slice(0, 3) : []);
      } catch {
        push({ id: newId("e"), role: "mia", text: "No pudimos conectar con MIA. Inténtalo de nuevo.", error: true });
      } finally {
        setBusy(false);
      }
    },
    [busy, state, ctx.leadId, ctx.vehicleId, push, cfg.api, cfg.store, cfg.starters, variant],
  );

  const decide = useCallback(
    async (msg: Msg, decision: "confirm" | "cancel") => {
      if (!msg.pending || msg.pending.status !== "pending") return;
      const set = (status: Pending["status"]) =>
        setState((s) => (s ? { ...s, messages: s.messages.map((m) => (m.id === msg.id && m.pending ? { ...m, pending: { ...m.pending, status } } : m)) } : s));
      set("working");
      try {
        const draft = decision === "confirm" ? msg.pending.draft?.trim() : undefined;
        const res = await crmFetch(`${cfg.api}/actions/${msg.pending.id}/${decision}`, {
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
        if (data.reply) push({ id: newId("m"), role: "mia", text: data.reply, actions: cleanActions(data.actions) });
        setChips(Array.isArray(data.suggestions) ? data.suggestions.slice(0, 3) : []);
      } catch {
        set("pending");
      }
    },
    [push, cfg.api],
  );

  const editDraft = (id: string, draft: string) =>
    setState((s) => (s ? { ...s, messages: s.messages.map((m) => (m.id === id && m.pending ? { ...m, pending: { ...m.pending, draft } } : m)) } : s));

  const openChat = useCallback(() => {
    // Se carga al abrir por primera vez (sessionStorage solo existe en el navegador).
    setState((s) => s ?? load(cfg.store));
    setOpen(true);
  }, [cfg.store]);

  /** Abre el chat con el resumen del día como tarjetas (y lo marca visto hoy). */
  const showDay = useCallback(() => {
    if (!briefing) return;
    openChat();
    storageSet(window.localStorage, DAY_KEY, chileDay());
    setDayShown(true);
    setState((s) => {
      const base = s ?? load(cfg.store);
      return { ...base, messages: [...base.messages, { id: newId("day"), role: "mia", text: briefingText(briefing), briefing }] };
    });
    setChips(["¿Cómo vamos este mes?", "¿Quién no me responde?"]);
  }, [briefing, openChat, cfg.store]);

  /** Abre el chat con los datos del negocio y sus avisos (y los marca vistos hoy). */
  const showInsights = useCallback(() => {
    if (!insights) return;
    openChat();
    storageSet(window.localStorage, `${ALERT_DAY_KEY}:${variant}`, chileDay());
    setAlertsShown(true);
    setState((s) => {
      const base = s ?? load(cfg.store);
      return { ...base, messages: [...base.messages, { id: newId("ins"), role: "mia", text: insightsText(insights), insights }] };
    });
    setChips(variant === "crm" ? ["¿Qué hago con el stock detenido?", "¿Cómo mejoro la primera respuesta?"] : ["¿Qué automotora necesita ayuda?", "Compara con el mes anterior"]);
  }, [insights, openChat, cfg.store, variant]);

  const writeTo = useCallback(
    (s: BriefStale) => {
      openChat();
      void send(`Redacta un WhatsApp de seguimiento para ${firstName(s.contactName)}`, { leadId: s.leadId });
    },
    [openChat, send],
  );

  // Avisos proactivos (chat cerrado). Prioridad: el lead que tienes abierto se está enfriando;
  // después el resumen del día; después, una vez por jornada, el aviso más importante del negocio.
  const nudge = useMemo(() => {
    void nudgeTick;
    if (open || typeof window === "undefined") return null;
    const session = window.sessionStorage;
    const staleHere = briefing && ctx.leadId ? briefing.stale.find((s) => s.leadId === ctx.leadId) : undefined;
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
    if (briefing && !dayShown && briefCount(briefing) > 0) {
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
    const top = insights?.alerts.find((a) => a.tone !== "good");
    if (insights && top && !alertsShown) {
      return {
        text: `${top.title}. ${top.detail}`,
        cta: "Ver avisos",
        run: showInsights,
        dismiss: () => {
          storageSet(window.localStorage, `${ALERT_DAY_KEY}:${variant}`, chileDay());
          setAlertsShown(true);
        },
      };
    }
    return null;
  }, [open, briefing, insights, ctx.leadId, dayShown, alertsShown, openChat, send, showDay, showInsights, nudgeTick, variant]);

  const reset = () => {
    setState({ sessionId: newId("mia-widget"), messages: [] });
    setChips([]);
  };

  const messages = state?.messages ?? [];
  const starters = ctx.leadId ? LEAD_STARTERS : cfg.starters;
  const pendingCount = (dayShown ? 0 : briefCount(briefing)) + (alertsShown ? 0 : badAlerts(insights));

  // El panel se abre hacia donde haya espacio: del lado del globo y desde su altura.

  const mobile = viewport.w < 640;
  const panelW = Math.min(410, viewport.w - 16);
  const panelH = Math.min(640, viewport.h - 24);
  let panelStyle: React.CSSProperties | undefined;
  if (pos && !mobile) {
    const launcherX = viewport.w - pos.right;
    const onRight = launcherX > viewport.w / 2;
    const horizontal = onRight ? { right: Math.min(pos.right, viewport.w - panelW - 8) } : { left: Math.max(8, Math.min(viewport.w - pos.right - 56, viewport.w - panelW - 8)) };
    const bottom = Math.min(Math.max(pos.bottom, 12), Math.max(12, viewport.h - panelH - 12));
    panelStyle = { ...horizontal, bottom, width: panelW, height: panelH };
  }
  const nudgeStyle: React.CSSProperties | undefined = pos
    ? viewport.w - pos.right > viewport.w / 2
      ? { right: Math.min(pos.right, viewport.w - 308), bottom: pos.bottom + 68 }
      : { left: Math.max(8, viewport.w - pos.right - 56), bottom: pos.bottom + 68 }
    : undefined;

  return (
    <>
      {open ? (
        <div
          role="dialog"
          aria-label="Asistente MIA"
          className={`mia-panel-grad mia-noise fixed z-50 flex flex-col overflow-hidden border border-white/[0.08] text-[var(--mia-fg)] shadow-[0_28px_70px_-18px_rgba(0,0,0,0.7)] ${
            mobile ? "inset-2 rounded-3xl" : "rounded-3xl"
          }`}
          style={mobile ? undefined : panelStyle}
        >
          <header className="mia-header-grad flex shrink-0 items-center gap-3 border-b border-white/[0.06] px-4 py-3">
            <span className="relative">
              <MiaAvatar size={38} />
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--mia-bg-1)] bg-[var(--mia-emerald-400)]" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold leading-tight text-white">MIA</p>
              <p className="truncate text-[11.5px] text-white/55">
                {busy ? <span className="mia-shimmer-text">Trabajando…</span> : ctx.label ? `Te ayudo con ${ctx.label}` : cfg.tagline}
              </p>
            </div>
            {insights ? (
              <button type="button" onClick={showInsights} aria-label="Datos y avisos" title="Datos y avisos" className="rounded-full p-1.5 text-white/60 hover:bg-white/10 hover:text-white">
                <BarChart3 className="h-4 w-4" />
              </button>
            ) : null}
            {messages.length > 0 ? (
              <button type="button" onClick={reset} aria-label="Nueva conversación" title="Nueva conversación" className="rounded-full p-1.5 text-white/60 hover:bg-white/10 hover:text-white">
                <RotateCcw className="h-4 w-4" />
              </button>
            ) : null}
            <button type="button" onClick={() => setOpen(false)} aria-label="Cerrar MIA" className="rounded-full p-1.5 text-white/60 hover:bg-white/10 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </header>

          <div ref={listRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
            {messages.length === 0 ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5">
                  <MiaAvatar size={28} />
                  <div className="mia-bubble-assistant rounded-2xl rounded-tl-md px-3.5 py-2.5 text-[13.5px] leading-relaxed">
                    {variant === "crm" ? (
                      <>
                        Hola, soy MIA. Te resumo el día, te doy los números del negocio y te aviso lo que va bien y lo que hay que atender. También
                        ingreso autos, creo tareas y redacto WhatsApp: <strong className="text-white">nada se guarda sin que lo confirmes</strong>.
                      </>
                    ) : (
                      <>
                        Hola, soy MIA. Te muestro cómo va la red de automotoras: leads, ventas, rapidez de respuesta y stock detenido, con avisos
                        de lo que va bien y lo que hay que atender. Solo datos agregados, sin datos de clientes.
                      </>
                    )}
                  </div>
                </div>
                <div className="grid gap-1.5 pl-[38px]">
                  {!ctx.leadId && briefing ? (
                    <button type="button" onClick={showDay} className="flex items-center gap-2 rounded-xl bg-[var(--mia-emerald-500)] px-3 py-2 text-left text-[13px] font-semibold text-[#06090a] hover:brightness-110">
                      <CalendarCheck2 className="h-4 w-4" />
                      <span className="flex-1">¿Qué tengo hoy?{briefCount(briefing) ? ` (${briefCount(briefing)})` : ""}</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                  {!ctx.leadId && insights ? (
                    <button
                      type="button"
                      onClick={showInsights}
                      className={`flex items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] font-semibold ${
                        briefing ? "border border-[var(--mia-emerald-500)]/40 text-[var(--mia-emerald-300)] hover:bg-white/[0.05]" : "bg-[var(--mia-emerald-500)] text-[#06090a] hover:brightness-110"
                      }`}
                    >
                      <BarChart3 className="h-4 w-4" />
                      <span className="flex-1">
                        {variant === "crm" ? "¿Cómo vamos?" : "¿Cómo va la red?"}
                        {badAlerts(insights) ? ` · ${badAlerts(insights)} aviso${badAlerts(insights) > 1 ? "s" : ""}` : ""}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                  {starters.map((s) => (
                    <button key={s} type="button" onClick={() => void send(s)} className="mia-chip justify-between text-left">
                      {s} <ChevronRight className="h-3.5 w-3.5 text-white/40" />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {messages.map((m) =>
              m.role === "user" ? (
                <div key={m.id} className="mia-bubble-in flex justify-end">
                  <p className="mia-bubble-user max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-md px-3.5 py-2 text-[13.5px] font-medium">{m.text}</p>
                </div>
              ) : (
                <div key={m.id} className="mia-bubble-in flex items-start gap-2.5">
                  <MiaAvatar size={28} />
                  <div className="min-w-0 max-w-[calc(100%-38px)] flex-1">
                    {m.agent && AGENT[m.agent] ? (
                      <span className="mb-1 inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10.5px] font-medium text-white/70">
                        {AGENT[m.agent]}
                      </span>
                    ) : null}
                    {m.activity?.length ? (
                      <ul className="mb-1.5 space-y-0.5 text-[11px] text-white/50">
                        {m.activity.map((a, i) => (
                          <li key={i} className="flex items-center gap-1.5">
                            <Check className="h-3 w-3 shrink-0 text-[var(--mia-emerald-400)]" /> {a.text}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <div className={`rounded-2xl rounded-tl-md px-3.5 py-2.5 ${m.error ? "border border-amber-300/25 bg-amber-300/[0.08] text-amber-100" : "mia-bubble-assistant"}`}>
                      <MiaText text={m.text} />
                    </div>
                    {m.briefing ? <BriefingCards b={m.briefing} onWrite={writeTo} /> : null}
                    {m.insights ? <InsightsCard data={m.insights} onAsk={(q) => void send(q)} vehicleHref={cfg.vehicleHref} /> : null}
                    {m.pending ? (
                      <div className="mt-2 rounded-2xl border border-[var(--mia-emerald-500)]/25 bg-[var(--mia-emerald-500)]/[0.05] p-3 text-[13px]">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--mia-emerald-300)]">MIA propone</p>
                        <p className="mt-1 text-white/90">{m.pending.summary}</p>
                        {typeof m.pending.draft === "string" ? (
                          m.pending.status === "pending" || m.pending.status === "working" ? (
                            <textarea
                              value={m.pending.draft}
                              onChange={(e) => editDraft(m.id, e.target.value)}
                              disabled={m.pending.status === "working"}
                              maxLength={1000}
                              rows={Math.min(8, Math.max(3, Math.ceil(m.pending.draft.length / 42)))}
                              aria-label="Mensaje para el cliente (puedes editarlo)"
                              className="mt-2 w-full resize-none rounded-xl border border-white/10 bg-black/30 px-2.5 py-2 text-[13px] leading-snug text-white outline-none focus:border-[var(--mia-emerald-500)]/60"
                            />
                          ) : (
                            <p className="mt-2 whitespace-pre-line rounded-xl bg-black/30 px-2.5 py-2 text-[13px] text-white/85">{m.pending.draft}</p>
                          )
                        ) : null}
                        {m.pending.status === "done" ? (
                          <p className="mt-2 flex items-center gap-1 text-[var(--mia-emerald-300)]">
                            <Check className="h-3.5 w-3.5" /> Hecho
                          </p>
                        ) : m.pending.status === "cancelled" ? (
                          <p className="mt-2 text-white/45">Descartado</p>
                        ) : m.pending.status === "failed" ? (
                          <p className="mt-2 text-white/45">Ya no está disponible</p>
                        ) : (
                          <div className="mt-2 flex gap-2">
                            <button
                              type="button"
                              disabled={!canWrite || m.pending.status === "working" || (typeof m.pending.draft === "string" && !m.pending.draft.trim())}
                              onClick={() => void decide(m, "confirm")}
                              className="inline-flex items-center gap-1 rounded-full bg-[var(--mia-emerald-500)] px-3.5 py-1.5 font-semibold text-[#06090a] hover:brightness-110 disabled:opacity-50"
                            >
                              {m.pending.status === "working" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                              {m.pending.confirmLabel}
                            </button>
                            <button
                              type="button"
                              disabled={m.pending.status === "working"}
                              onClick={() => void decide(m, "cancel")}
                              className="rounded-full border border-white/15 px-3.5 py-1.5 text-white/80 hover:bg-white/[0.06]"
                            >
                              Descartar
                            </button>
                          </div>
                        )}
                        {!canWrite ? <p className="mt-1.5 text-[11px] text-white/45">Tu cuenta es de solo lectura.</p> : null}
                      </div>
                    ) : null}
                    {m.actions?.length ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {m.actions.map((a) =>
                          isWaLink(a.href) ? (
                            <a
                              key={a.href}
                              href={a.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full bg-[var(--mia-emerald-500)] px-3 py-1 text-[12px] font-semibold text-[#06090a] hover:brightness-110"
                            >
                              <MessageCircle className="h-3 w-3" /> {a.label}
                            </a>
                          ) : (
                            <Link key={a.href + a.label} href={a.href} className="mia-chip">
                              {a.label} <ChevronRight className="h-3 w-3" />
                            </Link>
                          ),
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>
              ),
            )}
            {busy ? (
              <div className="flex items-center gap-2.5">
                <MiaAvatar size={28} pulsing />
                <div className="mia-bubble-assistant flex items-center gap-1 rounded-2xl rounded-tl-md px-3.5 py-3">
                  <span className="mia-dot h-1.5 w-1.5 rounded-full bg-[var(--mia-emerald-300)]" />
                  <span className="mia-dot mia-dot-2 h-1.5 w-1.5 rounded-full bg-[var(--mia-emerald-300)]" />
                  <span className="mia-dot mia-dot-3 h-1.5 w-1.5 rounded-full bg-[var(--mia-emerald-300)]" />
                </div>
              </div>
            ) : null}
          </div>

          {chips.length > 0 && !busy ? (
            <div className="mia-noscrollbar flex shrink-0 gap-1.5 overflow-x-auto px-4 pb-2">
              {chips.map((c) => (
                <button key={c} type="button" onClick={() => void send(c)} className="mia-chip shrink-0">
                  {c}
                </button>
              ))}
            </div>
          ) : null}

          <form
            className="flex shrink-0 items-center gap-2 border-t border-white/[0.06] px-3 py-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send(text);
            }}
          >
            <input
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={2000}
              placeholder={ctx.leadId ? "Pregunta por este lead…" : cfg.placeholder}
              aria-label="Mensaje para MIA"
              className="h-11 flex-1 rounded-full border border-white/10 bg-white/[0.05] px-4 text-[13.5px] text-white outline-none placeholder:text-white/35 focus:border-[var(--mia-emerald-500)]/50"
            />
            <button
              type="submit"
              disabled={busy || !text.trim()}
              aria-label="Enviar"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--mia-emerald-500)] text-[#06090a] transition hover:brightness-110 disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      ) : null}

      {!open && nudge && pos && !dragging ? (
        <div
          role="status"
          aria-live="polite"
          className="mia-noise mia-bubble-in fixed z-40 w-[min(300px,calc(100vw-1rem))] rounded-2xl border border-white/10 bg-[var(--mia-bg-1)] p-3 pr-8 text-[13px] text-white/90 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.6)]"
          style={nudgeStyle}
        >
          <button type="button" onClick={nudge.dismiss} aria-label="Cerrar aviso de MIA" className="absolute right-2 top-2 rounded-full p-1 text-white/50 hover:bg-white/10 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
          <p className="leading-snug">{nudge.text}</p>
          <button type="button" onClick={nudge.run} className="mt-2 rounded-full bg-[var(--mia-emerald-500)] px-3 py-1.5 text-[12px] font-semibold text-[#06090a] hover:brightness-110">
            {nudge.cta}
          </button>
        </div>
      ) : null}

      {pos && !open ? (
        <button
          type="button"
          {...dragHandlers}
          onClick={() => guardClick(() => (pendingCount > 0 && !state?.messages.length ? (briefing && !dayShown ? showDay() : showInsights()) : openChat()))}
          onDoubleClick={resetPos}
          aria-label="Abrir MIA (puedes arrastrarla para moverla)"
          title="Abrir MIA · arrástrala si tapa algo (doble clic la devuelve a su lugar)"
          aria-expanded={open}
          className={`mia-noise group fixed z-40 flex touch-none select-none items-center gap-2.5 overflow-hidden rounded-full border border-white/10 bg-[var(--mia-bg-1)] py-1.5 pl-1.5 pr-1.5 text-white shadow-[0_18px_40px_-12px_rgba(0,0,0,0.6)] transition-[transform,border-color] sm:pr-4 ${
            dragging ? "scale-105 cursor-grabbing border-[var(--mia-emerald-500)]/60" : "cursor-grab hover:scale-[1.03] hover:border-[var(--mia-emerald-500)]/40"
          }`}
          style={{ right: pos.right, bottom: pos.bottom }}
        >
          <span className="mia-header-grad pointer-events-none absolute inset-0 opacity-90" />
          <span className="relative">
            <MiaAvatar size={40} pulsing={pendingCount > 0} />
            {pendingCount > 0 ? (
              <span
                aria-label={`${pendingCount} pendientes`}
                className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--mia-emerald-400)] px-1 text-[10px] font-bold text-[#06090a] shadow-sm"
              >
                {pendingCount > 9 ? "9+" : pendingCount}
              </span>
            ) : null}
          </span>
          <span className="relative hidden text-left sm:block">
            <span className="block text-sm font-semibold leading-tight">MIA</span>
            <span className="block text-[11px] text-white/55">{cfg.tagline}</span>
          </span>
          <Move className="relative hidden h-3.5 w-3.5 text-white/30 transition group-hover:text-white/60 sm:block" aria-hidden />
        </button>
      ) : null}
    </>
  );
}
