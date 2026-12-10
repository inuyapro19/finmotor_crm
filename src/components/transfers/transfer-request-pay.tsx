"use client";

import { useState } from "react";
import { CreditCard, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { TokenBankPayment } from "@/components/reports/token-bank-payment";
import { crmErrorMessage, crmFetch } from "@/lib/api/crm-fetch";
import type { BankInstructions } from "@/lib/data/crm";

/** Pago de una solicitud de transferencia: MercadoPago y/o transferencia bancaria (según lo activo). */
export function TransferRequestPay({
  requestId,
  amountClp,
  plate,
  mercadoPago,
  bank,
  backPath = "/transferencias",
}: {
  requestId: string;
  amountClp: number;
  plate: string;
  mercadoPago: boolean;
  bank: BankInstructions;
  backPath?: string;
}) {
  const [loading, setLoading] = useState(false);
  const pay = async () => {
    setLoading(true);
    try {
      const response = await crmFetch(`/api/crm/transfer-requests/${requestId}/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ backPath }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && typeof data.checkoutUrl === "string" && data.checkoutUrl.startsWith("https://")) {
        window.location.assign(data.checkoutUrl);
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
          MercadoPago
        </button>
      )}
      {bank.available && (
        <TokenBankPayment
          packName={`Transferencia vehicular ${plate}`}
          priceClp={amountClp}
          bank={bank}
          endpoint={`/api/crm/transfer-requests/${requestId}/bank-transfer`}
          successMessage="Recibimos tu comprobante. Al validarlo avisamos a Finmotor para iniciar el trámite."
          buttonLabel="Transferencia"
          buttonClassName="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] px-2.5 py-2 text-xs font-medium disabled:opacity-60"
        />
      )}
    </div>
  );
}
