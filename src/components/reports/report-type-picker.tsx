"use client";

import type { ReportType } from "@/lib/data/crm";
import { REPORT_TYPE_INFO, reportCostLabel } from "@/lib/report-pricing";

const TYPES: ReportType[] = ["standard", "premium"];

/** Elegir Estándar o Premium, con el costo según el plan de la automotora. */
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
      <div className="grid grid-cols-2 gap-2">
        {TYPES.map((type) => {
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
