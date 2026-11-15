import { NextResponse } from "next/server";

import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";
import { transferPaymentError } from "@/lib/transfers";

/** Vuelta del checkout del fee: el backend consulta el pago a MercadoPago (no confía en la URL). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { transferPaymentId?: unknown; mpPaymentId?: unknown } | null;
  const transferPaymentId = typeof body?.transferPaymentId === "string" ? body.transferPaymentId : "";
  const mpPaymentId = typeof body?.mpPaymentId === "string" && /^\d{1,40}$/.test(body.mpPaymentId) ? body.mpPaymentId : null;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f-]{36}$/i.test(transferPaymentId)) {
    return NextResponse.json({ error: "Datos de pago inválidos" }, { status: 400 });
  }
  const upstream = await apiFetch(`/backoffice/dealership-transfers/${id}/payment/sync`, {
    method: "POST",
    auth: true,
    body: JSON.stringify({ transferPaymentId, mpPaymentId }),
  });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    return NextResponse.json({ error: transferPaymentError(data?.detail) }, { status: upstream.status });
  }
  return NextResponse.json({ ok: true, transferPayment: data.transferPayment ?? null });
}
