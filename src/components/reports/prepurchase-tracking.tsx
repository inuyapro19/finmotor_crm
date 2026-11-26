"use client";

/**
 * Seguimiento en vivo del informe de precompra que ejecuta Todo Garage: etapa actual, avance
 * del checklist y bitácora con cada hito (pago, recepción, asignación, inicio, emisión). Los
 * datos llegan por webhook desde Todo Garage y la página se refresca sola.
 */
import { clsx } from "clsx";
import { ChevronDown, History } from "lucide-react";
import { useState } from "react";

export type TimelineItem = { event: string; label: string; at: string; folio?: string };

const STEPS = [
  { key: "paid", label: "Pagado" },
  { key: "received", label: "En Todo Garage" },
  { key: "assigned", label: "Asignado" },
  { key: "in_progress", label: "En inspección" },
  { key: "issued", label: "Emitido" },
];

function stepIndex(status: string, partnerStatus: string | null | undefined) {
  if (status === "issued") return 4;
  if (partnerStatus === "in_progress") return 3;
  if (partnerStatus === "assigned") return 2;
  if (partnerStatus === "received") return 1;
  if (status === "paid") return 0;
  return -1;
}

const fmt = (iso: string) =>
  new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export function PrepurchaseTracking({
  status,
  partnerStatus,
  progress,
  assignedName,
  timeline,
}: {
  status: string;
  partnerStatus?: string | null;
  progress?: { answered?: number | null; total?: number | null; photos?: number | null } | null;
  assignedName?: string | null;
  timeline?: TimelineItem[];
}) {
  const [open, setOpen] = useState(false);
  const current = stepIndex(status, partnerStatus);
  if (current < 0) return null;
  const answered = progress?.answered ?? 0;
  const total = progress?.total ?? 0;
  const items = timeline ?? [];

  return (
    <div className="mt-2 w-56 space-y-1.5">
      <div className="flex gap-1" aria-label={`Etapa: ${STEPS[current].label}`}>
        {STEPS.map((step, index) => (
          <span
            key={step.key}
            title={step.label}
            className={clsx(
              "h-1.5 flex-1 rounded-full",
              index < current ? "bg-[var(--primary)]" : index === current ? "animate-pulse bg-[var(--primary)]" : "bg-[var(--border)]",
              index === current && current === 4 && "animate-none",
            )}
          />
        ))}
      </div>
      <p className="text-[11px] text-[var(--muted-foreground)]">
        <span className="font-semibold text-[var(--foreground)]">{STEPS[current].label}</span>
        {current === 3 && total > 0 && ` · ${answered}/${total} puntos${progress?.photos ? ` · ${progress.photos} fotos` : ""}`}
        {(current === 2 || current === 3) && assignedName ? ` · ${assignedName}` : ""}
      </p>
      {items.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
          >
            <History className="h-3 w-3" /> Bitácora ({items.length})
            <ChevronDown className={clsx("h-3 w-3 transition-transform", open && "rotate-180")} />
          </button>
          {open && (
            <ol className="mt-1.5 space-y-1.5 border-l-2 border-[var(--border)] pl-3">
              {items.map((item, index) => (
                <li key={`${item.event}-${item.at}-${index}`} className="text-[11px] leading-snug">
                  <span className="block font-medium">{item.label}</span>
                  <span className="text-[var(--muted-foreground)]">{fmt(item.at)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
