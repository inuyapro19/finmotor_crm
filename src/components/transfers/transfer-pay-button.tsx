"use client";

import { useState } from "react";
import { CreditCard, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { crmErrorMessage, crmFetch } from "@/lib/api/crm-fetch";
import { fmtCLP } from "@/lib/format";

/** Abre el checkout de MercadoPago del fee de una transferencia de ingreso. */
export function TransferPayButton({ transferId, amountClp }: { transferId: string; amountClp: number }) {
  const [loading, setLoading] = useState(false);

  const pay = async () => {
    setLoading(true);
    try {
      const response = await crmFetch(`/api/crm/transfers/${transferId}/checkout`, { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(data?.error || "No pudimos abrir el pago");
        return;
      }
      if (data.alreadyPaid) {
        toast.success("El servicio ya estaba pagado");
        window.location.reload();
        return;
      }
      if (data.checkoutUrl) window.location.href = data.checkoutUrl;
    } catch (error) {
      const message = crmErrorMessage(error, "No pudimos conectar con el servidor para abrir el pago");
      if (message) toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void pay()}
      disabled={loading}
      className="flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--primary)] px-2.5 py-1.5 text-xs font-medium text-white disabled:opacity-50"
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CreditCard className="h-3.5 w-3.5" />}
      Pagar {fmtCLP(amountClp)}
    </button>
  );
}
