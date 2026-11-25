"use client";

import { useState } from "react";
import { CreditCard, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { crmErrorMessage, crmFetch } from "@/lib/api/crm-fetch";

/** Retoma el pago en MercadoPago de una precompra agendada que no se alcanzó a pagar. */
export function PrepurchasePayButton({ reportId }: { reportId: string }) {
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
    <button
      type="button"
      onClick={() => void pay()}
      disabled={loading}
      className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--primary)] px-2.5 py-2 text-xs font-medium text-white disabled:opacity-60"
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CreditCard className="h-3.5 w-3.5" />}
      Pagar
    </button>
  );
}
