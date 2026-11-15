"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Notice } from "@/components/ui/primitives";
import { crmFetch } from "@/lib/api/crm-fetch";

type Outcome = "checking" | "paid" | "pending" | "failed";

/**
 * Vuelta desde MercadoPago (`?transferencia=…&pagoTransferencia=…&payment_id=…`). Pide al
 * backend que consulte el pago a MercadoPago — por si el webhook aún no llegó — y refresca el
 * listado. Nunca marca pagado por la URL.
 */
export function TransferPaymentReturn({
  transferId,
  transferPaymentId,
  mpPaymentId,
  failed,
}: {
  transferId: string;
  transferPaymentId: string;
  mpPaymentId: string | null;
  failed: boolean;
}) {
  const router = useRouter();
  const started = useRef(false);
  const [outcome, setOutcome] = useState<Outcome>(failed ? "failed" : "checking");

  useEffect(() => {
    if (started.current || outcome !== "checking") return;
    started.current = true;
    void (async () => {
      try {
        const response = await crmFetch(`/api/crm/transfers/${transferId}/payment/sync`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transferPaymentId, mpPaymentId }),
        });
        const data = (await response.json().catch(() => null)) as { transferPayment?: { status?: string } } | null;
        const status = data?.transferPayment?.status;
        setOutcome(status === "paid" ? "paid" : status === "failed" ? "failed" : "pending");
      } catch {
        setOutcome("pending");
      }
      router.refresh();
    })();
  }, [mpPaymentId, outcome, router, transferId, transferPaymentId]);

  if (outcome === "checking") return <Notice>Confirmando tu pago con MercadoPago…</Notice>;
  if (outcome === "paid") return <Notice>¡Listo! El servicio quedó pagado y la transferencia ya puede enviarse al registro.</Notice>;
  if (outcome === "failed") {
    return <Notice tone="warn">El pago no se completó y no se cobró nada. Puedes intentarlo de nuevo desde la tabla.</Notice>;
  }
  return <Notice tone="warn">Tu pago está en proceso. Apenas MercadoPago lo apruebe, la transferencia queda habilitada.</Notice>;
}
