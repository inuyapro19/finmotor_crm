"use client";

/**
 * "Sacar informe" en un modal desde el historial: se pegan una o varias patentes y se piden
 * sin salir de la lista. Mismo endpoint que el lote de `/informes/create`.
 *
 * Prepago: descuenta tokens comprados (estándar 1, premium 2) y sin saldo no se envía.
 * Mensual: usa primero los tokens que tenga y el resto se factura al cierre del ciclo.
 */
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FilePlus2 } from "lucide-react";
import { toast } from "sonner";

import { parsePlates } from "@/components/reports/report-batch-form";
import { ReportTypePicker } from "@/components/reports/report-type-picker";
import { FormDialog, FormField, fieldInputClass } from "@/components/ui/form-dialog";
import { Notice } from "@/components/ui/primitives";
import { crmErrorMessage, crmFetch } from "@/lib/api/crm-fetch";
import type { ReportType } from "@/lib/data/crm";
import { REPORT_TOKEN_COST } from "@/lib/report-pricing";

const MAX_PLATES = 200;

export function ReportRequestDialog({
  tokenBalance,
  prepaid,
}: {
  /** Saldo de tokens; null si no se pudo cargar (el backend igual valida al enviar). */
  tokenBalance: number | null;
  prepaid: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [rawPlates, setRawPlates] = useState("");
  const [reportType, setReportType] = useState<ReportType>("standard");
  const [saving, setSaving] = useState(false);
  const { plates, duplicates } = parsePlates(rawPlates);
  const overLimit = plates.length > MAX_PLATES;
  const expectedTokens = plates.length * REPORT_TOKEN_COST[reportType];
  const shortOfTokens = prepaid && tokenBalance !== null && expectedTokens > tokenBalance;
  const noTokens = prepaid && tokenBalance !== null && tokenBalance < REPORT_TOKEN_COST[reportType];

  const close = () => {
    if (saving) return;
    setOpen(false);
  };

  const submit = async () => {
    if (plates.length === 0) {
      toast.error("Ingresa al menos una patente");
      return;
    }
    if (overLimit) {
      toast.error(`Puedes sacar hasta ${MAX_PLATES} informes a la vez`);
      return;
    }
    if (shortOfTokens) {
      toast.error("No tienes tokens suficientes. Recarga tu saldo para continuar.");
      return;
    }
    setSaving(true);
    try {
      const response = await crmFetch("/api/crm/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportType, plates }),
      });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; reports?: unknown[] } | null;
      if (!response.ok || !data?.ok) {
        toast.error(data?.error || "No pudimos sacar el informe");
        return;
      }
      const created = Array.isArray(data.reports) ? data.reports.length : 0;
      if (created < plates.length) {
        toast.warning(`Se recibieron ${created} de ${plates.length} informes. Revisa el historial.`);
      } else {
        toast.success(created === 1 ? "Informe solicitado: aparecerá en el historial en unos segundos" : `${created} informes solicitados`);
      }
      setRawPlates("");
      setOpen(false);
      startTransition(() => router.refresh());
    } catch (error) {
      const message = crmErrorMessage(error, "No pudimos conectar con el servicio de informes");
      if (message) toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const count = plates.length;
  const submitLabel = count > 1 ? `Sacar ${count} informes` : "Sacar informe";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--primary)] px-3.5 py-2 text-sm font-medium text-white"
      >
        <FilePlus2 className="h-4 w-4" />
        Sacar informe
      </button>
      <FormDialog
        open={open}
        title="Sacar informe histórico"
        description={prepaid ? "Se descuenta de tus tokens comprados." : "Plan mensual: se factura al cierre del ciclo."}
        submitLabel={submitLabel}
        saving={saving}
        onClose={close}
        onSubmit={() => void submit()}
      >
        <FormField label="Patente" required hint="Para varias, pega una por línea (máximo 200).">
          <textarea
            autoFocus
            value={rawPlates}
            onChange={(event) => setRawPlates(event.target.value)}
            rows={3}
            spellCheck={false}
            placeholder="ABCD12"
            disabled={saving}
            className={`${fieldInputClass} resize-y font-mono text-sm uppercase placeholder:normal-case`}
          />
        </FormField>
        <ReportTypePicker value={reportType} onChange={setReportType} prepaid={prepaid} disabled={saving} />
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
          <span className={overLimit ? "font-semibold text-red-700" : undefined}>
            {count} {count === 1 ? "patente" : "patentes"}
            {duplicates > 0 && ` · ${duplicates} ${duplicates === 1 ? "duplicada eliminada" : "duplicadas eliminadas"}`}
          </span>
          {prepaid && tokenBalance !== null && (
            <span>
              Usa {expectedTokens} de {tokenBalance} {tokenBalance === 1 ? "token" : "tokens"}
            </span>
          )}
        </div>
        {prepaid && (noTokens || shortOfTokens) && (
          <Notice tone="warn">
            {noTokens ? "No tienes tokens suficientes: compra un pack para sacar informes." : "No te alcanzan los tokens."}{" "}
            <Link href="/informes/tokens" className="font-semibold underline">
              Recargar saldo
            </Link>
          </Notice>
        )}
        {!prepaid && (
          <p className="text-[11px] text-[var(--muted-foreground)]">
            Si tienes tokens se usan primero; el resto se suma a tu factura del ciclo.
          </p>
        )}
      </FormDialog>
    </>
  );
}
