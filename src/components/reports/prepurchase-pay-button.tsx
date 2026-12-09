"use client";

import { useState } from "react";
import { CreditCard, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { TokenBankPayment } from "@/components/reports/token-bank-payment";
import { crmErrorMessage, crmFetch } from "@/lib/api/crm-fetch";
import type { BankInstructions } from "@/lib/data/crm";

/** Retoma el pago (MercadoPago o transferencia, según lo activo) de una precompra pendiente. */
export function PrepurchasePayButton({
  reportId,
  priceClp = 59_990,
  mercadoPago = true,
  bank,
}: {
  reportId: string;
  priceClp?: number;
  mercadoPago?: boolean;
  bank?: BankInstructions;
}) {
  const [loading, setLoading] = useState(false);
  const pay = async () => {
    setLoading(true);
    try {
      const response = await crmFetch(`/api/crm/prepurchase-reports/${reportId}/checkout`, { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (response.ok && typeof data.redirectUrl === "string" && data.redirectUrl.startsWith("https://")) {
        window.location.assign(data.redirectUrl);
        return;
      }
      toast.error(data?.error || "No pudimos abrir el pago");
    } catch (error) {
      const message = crmErrorMessage(error, "No pudimos conectar con el servidor");
      if (message) toast.error(message);
    }
    setLoading(false);
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {mercadoPago && (
        <button
          type="button"
          onClick={() => void pay()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--primary)] px-2.5 py-2 text-xs font-medium text-white disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CreditCard className="h-3.5 w-3.5" />}
          Pagar
        </button>
      )}
      {bank?.available && (
        <TokenBankPayment
          packName="Informe de precompra"
          priceClp={priceClp}
          bank={bank}
          endpoint={`/api/crm/prepurchase-reports/${reportId}/bank-transfer`}
          successMessage="Recibimos tu comprobante. La visita se confirma al validar el pago."
          buttonLabel="Transferencia"
          buttonClassName="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] px-2.5 py-2 text-xs font-medium disabled:opacity-60"
        />
      )}
    </div>
  );
}
