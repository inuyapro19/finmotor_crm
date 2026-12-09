"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, X } from "lucide-react";
import { toast } from "sonner";

import { crmErrorMessage, crmFetch } from "@/lib/api/crm-fetch";
import type { BankInstructions } from "@/lib/data/crm";
import { fmtCLP } from "@/lib/format";

const MAX_BYTES = 8 * 1024 * 1024;
const FIELD = "mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-white px-3 text-sm text-[var(--foreground)]";

function todayInChile(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
}

/**
 * Pago por transferencia o depósito: datos de la cuenta + comprobante. Sirve para packs de tokens
 * (por defecto) y para órdenes de precompra (`endpoint` + `fields`).
 */
export function TokenBankPayment({
  packId,
  packName,
  priceClp,
  bank,
  disabled,
  endpoint = "/api/crm/finance/bank-purchases",
  fields,
  buttonLabel = "Pagar por transferencia",
  buttonClassName,
  successMessage = "Recibimos tu comprobante. Acreditaremos los tokens al validar el pago.",
  defaultOpen = false,
  onClosed,
}: {
  packId?: string;
  packName: string;
  priceClp: number;
  bank: Extract<BankInstructions, { available: true }>;
  disabled?: boolean;
  endpoint?: string;
  fields?: Record<string, string>;
  buttonLabel?: string;
  buttonClassName?: string;
  successMessage?: string;
  defaultOpen?: boolean;
  onClosed?: () => void;
}) {
  const router = useRouter();
  const [open, setOpenState] = useState(defaultOpen);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    if (!next) onClosed?.();
  };
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      toast.error("Adjunta el comprobante del pago");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("El comprobante no puede superar 8 MB");
      return;
    }
    if (packId) form.set("packId", packId);
    for (const [key, value] of Object.entries(fields ?? {})) form.set(key, value);
    setSaving(true);
    try {
      const response = await crmFetch(endpoint, { method: "POST", body: form });
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        toast.error(data?.error || "No pudimos registrar tu pago");
        return;
      }
      toast.success(successMessage);
      setOpen(false);
      router.refresh();
    } catch (error) {
      const message = crmErrorMessage(error, "No pudimos registrar tu pago");
      if (message) toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className={buttonClassName ?? "mt-2 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] px-4 py-2.5 text-sm font-semibold transition hover:bg-[var(--muted)] disabled:cursor-not-allowed disabled:opacity-60"}
      >
        {buttonLabel}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Pagar por transferencia o depósito">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[var(--radius-lg)] bg-[var(--card)] p-5 sm:rounded-[var(--radius-lg)]">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Paga por transferencia o depósito</h2>
                <p className="text-sm text-[var(--muted-foreground)]">{packName} · <strong className="text-[var(--foreground)]">{fmtCLP(priceClp)}</strong></p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Cerrar" className="rounded p-1 hover:bg-[var(--muted)]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-[var(--radius-md)] bg-[var(--muted)] p-3 text-sm">
              <dt className="text-[var(--muted-foreground)]">Banco</dt><dd className="font-medium">{bank.bankName}</dd>
              <dt className="text-[var(--muted-foreground)]">Cuenta</dt><dd className="font-medium">{bank.accountType} {bank.accountNumber}</dd>
              <dt className="text-[var(--muted-foreground)]">Titular</dt><dd className="font-medium">{bank.holderName}</dd>
              <dt className="text-[var(--muted-foreground)]">RUT</dt><dd className="font-medium">{bank.holderRut}</dd>
              <dt className="text-[var(--muted-foreground)]">Monto exacto</dt><dd className="font-semibold">{fmtCLP(priceClp)}</dd>
            </dl>

            <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium">
                Medio
                <select name="method" defaultValue="TRANSFERENCIA" className={FIELD}>
                  <option value="TRANSFERENCIA">Transferencia</option>
                  <option value="DEPOSITO">Depósito</option>
                </select>
              </label>
              <label className="text-xs font-medium">
                Fecha del pago
                <input type="date" name="transferredOn" required max={todayInChile()} defaultValue={todayInChile()} className={FIELD} />
              </label>
              <label className="text-xs font-medium">
                Banco de origen
                <input name="bankName" required minLength={2} maxLength={80} placeholder="Ej: Banco de Chile" className={FIELD} />
              </label>
              <label className="text-xs font-medium">
                N° de operación
                <input name="operationNumber" required minLength={3} maxLength={40} className={FIELD} />
              </label>
              <label className="text-xs font-medium sm:col-span-2">
                Comprobante (PDF o imagen, máximo 8 MB)
                <input type="file" name="file" required accept="application/pdf,image/jpeg,image/png,image/webp" className="mt-1 block w-full text-sm" />
              </label>
              <button
                type="submit"
                disabled={saving}
                className="flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2"
              >
                {saving && <LoaderCircle className="h-4 w-4 animate-spin" />}
                {saving ? "Enviando…" : "Enviar comprobante"}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
