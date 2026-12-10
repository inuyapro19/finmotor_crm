"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { Notice } from "@/components/ui/primitives";
import { crmFetch } from "@/lib/api/crm-fetch";

type Outcome = "checking" | "paid" | "pending" | "failed";

/**
 * Vuelta desde MercadoPago (`?solicitud=…&payment_id=…`). Pide al backend que consulte el pago
 * a MercadoPago —por si el webhook aún no llega— y refresca. Nunca marca pagado por la URL.
 */
export function TransferRequestReturn({ requestId, mpPaymentId, failed }: { requestId: string; mpPaymentId: string | null; failed: boolean }) {
  const router = useRouter();
  const started = useRef(false);
  const [outcome, setOutcome] = useState<Outcome>(failed ? "failed" : "checking");

  useEffect(() => {
    if (started.current || outcome !== "checking") return;
    started.current = true;
    void (async () => {
      try {
        const response = await crmFetch(`/api/crm/transfer-requests/${requestId}/payment/sync`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mpPaymentId }),
        });
        const data = (await response.json().catch(() => null)) as { request?: { status?: string } } | null;
        const status = data?.request?.status;
        setOutcome(status && !["pending_payment", "payment_review"].includes(status) ? "paid" : "pending");
      } catch {
        setOutcome("pending");
      }
      router.refresh();
    })();
  }, [mpPaymentId, outcome, router, requestId]);

  if (outcome === "checking") return <Notice>Confirmando tu pago con MercadoPago…</Notice>;
  if (outcome === "paid") {
    return <Notice>¡Listo! Pago confirmado. Avisamos a Finmotor y un ejecutivo se pondrá en contacto para coordinar el trámite.</Notice>;
  }
  if (outcome === "failed") return <Notice tone="warn">El pago no se completó y no se cobró nada. Puedes intentarlo de nuevo.</Notice>;
  return <Notice tone="warn">Tu pago está en proceso. Apenas MercadoPago lo apruebe, la solicitud queda pagada.</Notice>;
}

/** Variante que lee la vuelta de MercadoPago desde la URL (ficha del lead). */
export function TransferRequestReturnFromUrl() {
  const params = useSearchParams();
  const id = params.get("solicitud");
  const mp = params.get("payment_id");
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return (
    <div className="mb-3">
      <TransferRequestReturn requestId={id} mpPaymentId={mp && /^\d{1,40}$/.test(mp) ? mp : null} failed={params.get("pago") === "fallido"} />
    </div>
  );
}
