import { NextResponse } from "next/server";

import { apiFetch } from "@/lib/api/client";
import { canWrite, requireCrmApiSession } from "@/lib/auth/session";

/** Retoma el pago (MercadoPago) de una precompra agendada que quedó pendiente. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  if (!canWrite(auth.session.role)) {
    return NextResponse.json({ error: "Tu cuenta es de sólo lectura" }, { status: 403 });
  }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Orden inválida" }, { status: 400 });
  const upstream = await apiFetch(`/document-products/orders/${id}/checkout`, {
    method: "POST",
    auth: true,
    body: JSON.stringify({ provider: "mercadopago" }),
  });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok || typeof data?.redirectUrl !== "string") {
    const messages: Record<string, string> = {
      not_order_owner: "Solo quien agendó la visita puede pagarla",
      order_not_payable: "Esta orden ya no se puede pagar; agenda una nueva visita",
      payment_provider_unavailable: "El pago en línea no está disponible en este momento",
    };
    return NextResponse.json({ error: messages[String(data?.detail)] || "No pudimos abrir el pago" }, { status: upstream.ok ? 502 : upstream.status });
  }
  return NextResponse.json({ redirectUrl: data.redirectUrl });
}
