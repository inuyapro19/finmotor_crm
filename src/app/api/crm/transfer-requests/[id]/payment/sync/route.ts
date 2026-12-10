import { NextResponse } from "next/server";

import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";

/** Vuelta del checkout: el backend consulta el pago a MercadoPago (nunca se marca por la URL). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  const body = (await request.json().catch(() => ({}))) as { mpPaymentId?: unknown };
  const mpPaymentId = typeof body.mpPaymentId === "string" && /^\d{1,40}$/.test(body.mpPaymentId) ? body.mpPaymentId : null;
  const upstream = await apiFetch(`/backoffice/transfer-requests/${id}/payment/sync`, {
    method: "POST",
    auth: true,
    body: JSON.stringify({ mpPaymentId }),
  });
  const data = await upstream.json().catch(() => ({}));
  return NextResponse.json(data, { status: upstream.status });
}
