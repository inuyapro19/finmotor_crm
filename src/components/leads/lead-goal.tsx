"use client";

/**
 * Objetivo del lead (MIA 2.0): «cerrar la venta» con sus pasos VERIFICADOS en el lead (etapa,
 * WhatsApp, test drive, crédito, visita) y lo que el cliente ya hizo con MIA en la web.
 * MIA no marca nada por lo que diga el chat: solo por lo que registra el sistema.
 */
import { AlertTriangle, CheckCircle2, Circle, CircleDot, MinusCircle, Sparkles, Target } from "lucide-react";
import { Panel, Pill } from "@/components/ui/primitives";

export type LeadGoalStep = { key: string; label: string; status: string; current: boolean; detail?: string | null };
export type LeadGoal = {
  id: string;
  title: string;
  status: string;
  statusLabel: string;
  progress: { done: number; total: number };
  steps: LeadGoalStep[];
  notices?: { key: string; kind: string; title: string; message: string; at?: string }[];
  customer?: { title: string; statusLabel: string; done: string[] } | null;
};

export function parseLeadGoal(raw: unknown): LeadGoal | null {
  if (!raw || typeof raw !== "object") return null;
  const g = raw as LeadGoal;
  if (typeof g.id !== "string" || typeof g.title !== "string" || !Array.isArray(g.steps)) return null;
  return g;
}

function Icon({ s }: { s: LeadGoalStep }) {
  if (s.status === "done") return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />;
  if (s.status === "skipped") return <MinusCircle className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />;
  if (s.status === "failed") return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />;
  if (s.current) return <CircleDot className="h-4 w-4 shrink-0 text-[var(--primary)]" />;
  return <Circle className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />;
}

const VARIANT: Record<string, "success" | "warn" | "info" | "neutral"> = {
  completed: "success",
  blocked: "warn",
  failed: "warn",
};

export function LeadGoalPanel({ goal, onAsk }: { goal: LeadGoal; onAsk: (text: string) => void }) {
  const { done, total } = goal.progress;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const current = goal.steps.find((s) => s.current);
  const notice = goal.notices?.[0];
  return (
    <Panel
      title="Objetivo del lead"
      subtitle={goal.title}
      action={<Pill variant={VARIANT[goal.status] ?? "info"}>{goal.statusLabel}</Pill>}
    >
      <div className="space-y-3 px-4 py-4 text-sm">
        <div className="flex items-center gap-3">
          <Target className="h-4 w-4 shrink-0 text-[var(--primary)]" />
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--muted)]" aria-hidden>
            <div className="h-full rounded-full bg-[var(--primary)] transition-[width] duration-500" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-xs tabular-nums text-[var(--muted-foreground)]">
            {done}/{total}
          </span>
        </div>
        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {goal.steps.map((s) => (
            <li
              key={s.key}
              className={`flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 ${
                s.current ? "border-[var(--primary)] bg-[var(--accent)]" : "border-[var(--border)]"
              }`}
            >
              <span className="mt-0.5">
                <Icon s={s} />
              </span>
              <span className="min-w-0">
                <span className={`block text-[13px] ${s.current ? "font-semibold" : ""} ${s.status === "skipped" ? "text-[var(--muted-foreground)] line-through" : ""}`}>
                  {s.label}
                </span>
                {s.detail && s.status !== "skipped" ? <span className="block text-[11px] text-[var(--muted-foreground)]">{s.detail}</span> : null}
              </span>
            </li>
          ))}
        </ol>
        {notice ? (
          <div className="rounded-[var(--radius-md)] border border-amber-200 bg-amber-50 px-3 py-2 text-[13px]">
            <p className="font-semibold">{notice.title}</p>
            <p className="text-[var(--muted-foreground)]">{notice.message}</p>
          </div>
        ) : null}
        {goal.customer ? (
          <div className="rounded-[var(--radius-md)] bg-[var(--muted)] px-3 py-2 text-[13px]">
            <p className="flex items-center gap-1 text-[11px] font-semibold uppercase text-[var(--muted-foreground)]">
              <Sparkles className="h-3 w-3" /> Lo que el cliente hizo con MIA en la web
            </p>
            <p>
              {goal.customer.title} · {goal.customer.statusLabel}
              {goal.customer.done.length ? ` — ${goal.customer.done.join(", ").toLowerCase()}` : ""}
            </p>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {current && goal.status !== "completed" && goal.status !== "failed" ? (
            <button
              type="button"
              onClick={() => onAsk(`¿Cómo avanzo con «${current.label.toLowerCase()}»?`)}
              className="rounded-[var(--radius-md)] bg-[var(--primary)] px-3 py-1.5 text-xs font-medium text-white"
            >
              Pedirle a MIA el próximo paso
            </button>
          ) : null}
          <span className="ml-auto text-[11px] text-[var(--muted-foreground)]">Pasos verificados en el sistema</span>
        </div>
      </div>
    </Panel>
  );
}
