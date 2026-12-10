import { NextResponse } from "next/server";

import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";
import { canManageTransfers } from "@/lib/auth/roles";
import { transferRequestError } from "@/lib/transfers";

/** Checkout de MercadoPago de la solicitud; `backPath` decide a qué pantalla del CRM vuelve. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  if (!canManageTransfers(auth.session.dealership.memberRole)) {
    return NextResponse.json({ error: "No tienes permiso para pagar transferencias" }, { status: 403 });
  }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  const body = (await request.json().catch(() => ({}))) as { backPath?: unknown };
  const backPath = typeof body.backPath === "string" && /^\/[A-Za-z0-9/_-]*$/.test(body.backPath) ? body.backPath : "/transferencias";
  const upstream = await apiFetch(`/backoffice/transfer-requests/${id}/checkout`, {
    method: "POST",
    auth: true,
    body: JSON.stringify({ backPath }),
  });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    return NextResponse.json({ error: transferRequestError(data?.detail, "No pudimos abrir el pago") }, { status: upstream.status });
  }
  return NextResponse.json(data);
}
