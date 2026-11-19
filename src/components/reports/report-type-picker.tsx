"use client";

import type { ReportType } from "@/lib/data/crm";
import { REPORT_TYPE_INFO, SELLABLE_REPORT_TYPES, reportCostLabel } from "@/lib/report-pricing";

/** Tipo de informe a pedir (hoy solo Premium), con el costo según el plan de la automotora. */
export function ReportTypePicker({
  value,
  onChange,
  prepaid,
  disabled = false,
}: {
  value: ReportType;
  onChange: (type: ReportType) => void;
  prepaid: boolean;
  disabled?: boolean;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-medium">Tipo de informe</legend>
      <div className={`grid gap-2 ${SELLABLE_REPORT_TYPES.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
        {SELLABLE_REPORT_TYPES.map((type) => {
          const selected = value === type;
          return (
            <button
              key={type}
              type="button"
              onClick={() => onChange(type)}
              disabled={disabled}
              aria-pressed={selected}
              className={`rounded-[var(--radius-md)] border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                selected ? "border-[var(--primary)] bg-[var(--accent)]/60" : "border-[var(--border)] hover:border-[var(--primary)]/50"
              }`}
            >
              <span className="block text-sm font-semibold">{REPORT_TYPE_INFO[type].label}</span>
              <span className="block text-xs text-[var(--muted-foreground)]">{reportCostLabel(type, prepaid)}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-[11px] text-[var(--muted-foreground)]">{REPORT_TYPE_INFO[value].description}</p>
    </fieldset>
  );
}
