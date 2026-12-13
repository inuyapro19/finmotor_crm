"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { Bot, Loader2, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Panel, Pill } from "@/components/ui/primitives";
import { crmFetch } from "@/lib/api/crm-fetch";
import { fmtDateTime } from "@/lib/format";
import { LeadGoalPanel, parseLeadGoal, type LeadGoal } from "./lead-goal";

type Summary = { summary: string; next_step: string | null; updated_at: string } | null;
type PendingAction = { id: string; summary: string; confirmLabel: string; status?: "pending" | "working" | "done" | "cancelled" };
type Step = { kind: string; text: string };
type Turn = { id: string; role: "user" | "mia"; text: string; pending?: PendingAction; agent?: string; activity?: Step[] };

const AGENT: Record<string, string> = { crm: "CRM", contenido: "Contenido", vendedor: "Venta", compra: "Compra" };

/** Negrita (**texto**) y listas simples de MIA, sin HTML crudo. */
function MiaText({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const inline = (t: string, k: string) =>
    t.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <strong key={`${k}-${i}`}>{part.slice(2, -2)}</strong> : <Fragment key={`${k}-${i}`}>{part}</Fragment>,
    );
  return (
    <div className="space-y-1.5">
      {lines.map((raw, i) => {
        const line = raw.trim();
        if (!line) return null;
        const item = /^(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
        return item ? (
          <p key={i} className="flex gap-1.5 pl-1"><span aria-hidden>•</span><span>{inline(item[1], String(i))}</span></p>
        ) : (
          <p key={i}>{inline(line, String(i))}</p>
        );
      })}
    </div>
  );
}

const storeKey = (leadId: string) => `crm:mia:${leadId}`;

const QUICK = ["Resume este lead", "¿Cuál es el próximo paso?", "Crea una tarea de seguimiento para mañana"];

/**
 * Copiloto MIA del lead: el resumen que MIA deja cuando entra el lead y un chat para
 * preguntarle sobre el cliente. Las tareas que propone se crean solo si el ejecutivo confirma.
 */
export function MiaCopilot({ leadId, canWrite }: { leadId: string; canWrite: boolean }) {
  const [summary, setSummary] = useState<Summary>(null);
  const [summaryState, setSummaryState] = useState<"loading" | "ok" | "error">("loading");
  const [summaryError, setSummaryError] = useState("");
  const [turns, setTurns] = useState<Turn[]>(() => {
    // La conversación del lead sobrevive a recargar la página (misma pestaña).
    if (typeof window === "undefined") return [];
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(storeKey(leadId)) || "null");
      return Array.isArray(saved?.turns) ? saved.turns : [];
    } catch {
      return [];
    }
  });
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(false);
  const sessionId = useRef<string>("");
  if (!sessionId.current) {
    let saved = "";
    try {
      saved = JSON.parse(typeof window === "undefined" ? "null" : window.sessionStorage.getItem(storeKey(leadId)) || "null")?.sessionId || "";
    } catch {
      saved = "";
    }
    sessionId.current = saved || `crm-${leadId}-${Date.now().toString(36)}`;
  }

  useEffect(() => {
    try {
      window.sessionStorage.setItem(storeKey(leadId), JSON.stringify({ sessionId: sessionId.current, turns: turns.slice(-40) }));
    } catch {
      // sin almacenamiento: sigue en memoria
    }
  }, [leadId, turns]);
  const url = `/api/crm/leads/${encodeURIComponent(leadId)}/mia`;
  // Objetivo «cerrar la venta» (MIA 2.0): se carga al abrir y se actualiza con cada respuesta.
  const [goal, setGoal] = useState<LeadGoal | null>(null);
  useEffect(() => {
    let alive = true;
    crmFetch(`${url}/goal`, { cache: "no-store" })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (alive && r.ok) setGoal(parseLeadGoal(data?.goal));
      })
      .catch(() => null);
    return () => {
      alive = false;
    };
  }, [url]);
  // La respuesta de MIA trae el objetivo verificado; conserva "lo que hizo el cliente" si no viene.
  const applyGoal = (raw: unknown) => {
    const g = parseLeadGoal(raw);
    if (g) setGoal((cur) => ({ ...g, customer: g.customer ?? cur?.customer ?? null }));
  };

  useEffect(() => {
    let alive = true;
    crmFetch(url, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!alive) return;
        if (!response.ok) {
          setSummaryState("error");
          setSummaryError(data?.error || "No pudimos cargar el resumen");
          return;
        }
        setSummary(data.summary ?? null);
        setSummaryState("ok");
      })
      .catch(() => alive && setSummaryState("error"));
    return () => {
      alive = false;
    };
  }, [url]);

  async function ask(message: string) {
    const q = message.trim();
    if (!q || asking) return;
    setAsking(true);
    setText("");
    setTurns((t) => [...t, { id: `u-${Date.now()}`, role: "user", text: q }]);
    try {
      const response = await crmFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: q, sessionId: sessionId.current }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || "No pudimos hablar con MIA");
      applyGoal(data.goal);
      setTurns((t) => [
        ...t,
        {
          id: data.traceId ?? `m-${Date.now()}`,
          role: "mia",
          text: data.reply ?? "",
          agent: typeof data.agent === "string" ? data.agent : undefined,
          activity: Array.isArray(data.activity) ? data.activity.filter((a: Step) => a?.kind !== "route" && typeof a?.text === "string").slice(0, 6) : undefined,
          pending: data.pendingAction ? { ...data.pendingAction, status: "pending" } : undefined,
        },
      ]);
    } catch (e) {
      setTurns((t) => [...t, { id: `e-${Date.now()}`, role: "mia", text: e instanceof Error ? e.message : "No pudimos hablar con MIA" }]);
    } finally {
      setAsking(false);
    }
  }

  async function decide(turn: Turn, decision: "confirm" | "cancel") {
    if (!turn.pending) return;
    const set = (status: PendingAction["status"]) =>
      setTurns((all) => all.map((x) => (x.id === turn.id && x.pending ? { ...x, pending: { ...x.pending, status } } : x)));
    set("working");
    try {
      const response = await crmFetch(`/api/crm/mia/actions/${turn.pending.id}/${decision}`, { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || "No pudimos completar la acción");
      set(decision === "confirm" ? "done" : "cancelled");
      applyGoal(data.goal);
      if (data.reply) setTurns((t) => [...t, { id: `r-${Date.now()}`, role: "mia", text: data.reply }]);
      if (decision === "confirm") toast.success("Listo. La tarea quedó en el lead.");
    } catch (e) {
      set("pending");
      toast.error(e instanceof Error ? e.message : "No pudimos completar la acción");
    }
  }

  return (
    <div className="space-y-4">
    {goal ? <LeadGoalPanel goal={goal} onAsk={(q) => void ask(q)} /> : null}
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Panel title="Resumen de MIA" subtitle="Lo arma MIA cuando entra el lead" action={<Sparkles className="h-4 w-4 text-[var(--primary)]" />}>
        <div className="space-y-3 px-4 py-4 text-sm">
          {summaryState === "loading" ? <p className="text-[var(--muted-foreground)]">Cargando…</p> : null}
          {summaryState === "error" ? <p className="text-red-700">{summaryError}</p> : null}
          {summaryState === "ok" && !summary ? (
            <p className="text-[var(--muted-foreground)]">Aún no hay resumen. Pídeselo a MIA en el chat: «Resume este lead».</p>
          ) : null}
          {summary ? (
            <>
              <p className="whitespace-pre-line">{summary.summary}</p>
              {summary.next_step ? (
                <div className="rounded-[var(--radius-md)] bg-[var(--accent)] px-3 py-2">
                  <p className="text-[11px] font-semibold uppercase text-[var(--muted-foreground)]">Próximo paso sugerido</p>
                  <p>{summary.next_step}</p>
                </div>
              ) : null}
              <p className="text-[11px] text-[var(--muted-foreground)]">Actualizado {fmtDateTime(summary.updated_at)}</p>
            </>
          ) : null}
        </div>
      </Panel>

      <Panel title="Pregúntale a MIA" subtitle="Sabe de este lead, su auto y tu stock" action={<Pill variant="info">Copiloto</Pill>}>
        <div className="flex max-h-[440px] min-h-[220px] flex-col gap-2 overflow-y-auto px-4 py-4">
          {!turns.length ? (
            <div className="flex flex-wrap gap-2">
              {QUICK.map((q) => (
                <button key={q} type="button" onClick={() => void ask(q)} className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs hover:bg-[var(--muted)]">
                  {q}
                </button>
              ))}
            </div>
          ) : null}
          {turns.map((t) => (
            <div key={t.id} className={`flex ${t.role === "user" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${t.role === "user" ? "bg-[#e7edff]" : "bg-[var(--muted)]"}`}>
                {t.role === "mia" ? (
                  <p className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase text-[var(--muted-foreground)]">
                    <Bot className="h-3 w-3" /> MIA{t.agent && AGENT[t.agent] ? ` · ${AGENT[t.agent]}` : ""}
                  </p>
                ) : null}
                {t.role === "mia" && t.activity?.length ? (
                  <ul className="mb-1.5 space-y-0.5 text-[11px] text-[var(--muted-foreground)]">
                    {t.activity.map((a, i) => (
                      <li key={i}>✓ {a.text}</li>
                    ))}
                  </ul>
                ) : null}
                {t.role === "mia" ? <MiaText text={t.text} /> : <p className="whitespace-pre-line">{t.text}</p>}
                {t.pending ? (
                  <div className="mt-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] p-2 text-xs">
                    <p className="mb-2">{t.pending.summary}</p>
                    {t.pending.status === "done" ? <Pill variant="success">Confirmado</Pill> : null}
                    {t.pending.status === "cancelled" ? <Pill>Descartado</Pill> : null}
                    {t.pending.status === "pending" || t.pending.status === "working" ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={!canWrite || t.pending.status === "working"}
                          onClick={() => void decide(t, "confirm")}
                          className="inline-flex items-center gap-1 rounded-[var(--radius-md)] bg-[var(--primary)] px-3 py-1.5 font-medium text-white disabled:opacity-60"
                        >
                          {t.pending.status === "working" ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                          {t.pending.confirmLabel}
                        </button>
                        <button type="button" disabled={t.pending.status === "working"} onClick={() => void decide(t, "cancel")} className="rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-1.5">
                          Descartar
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
          {asking ? (
            <p className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> MIA está pensando…
            </p>
          ) : null}
        </div>
        <form
          className="flex items-center gap-2 border-t border-[var(--border)] px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(text);
          }}
        >
          <input
            className="flex-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)]"
            placeholder="Ej.: ¿qué le falta para cerrar?"
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" disabled={asking || !text.trim()} className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--primary)] px-3 text-sm font-medium text-white disabled:opacity-60">
            <Send className="h-4 w-4" /> Preguntar
          </button>
        </form>
      </Panel>
    </div>
    </div>
  );
}
