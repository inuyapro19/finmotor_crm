import { NextResponse } from "next/server";

import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";
import { canManageTransfers } from "@/lib/auth/roles";
import { transferPaymentError } from "@/lib/transfers";

/** Abre (o reutiliza) el pago MercadoPago del fee de una transferencia de ingreso. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  if (!canManageTransfers(auth.session.dealership.memberRole)) {
    return NextResponse.json({ error: "No tienes permiso para operar transferencias" }, { status: 403 });
  }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Transferencia inválida" }, { status: 400 });
  }
  const upstream = await apiFetch(`/backoffice/dealership-transfers/${id}/checkout`, { method: "POST", auth: true });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    return NextResponse.json({ error: transferPaymentError(data?.detail) }, { status: upstream.status });
  }
  return NextResponse.json({
    ok: true,
    alreadyPaid: Boolean(data?.alreadyPaid),
    checkoutUrl: data?.checkoutUrl ?? null,
  });
}
