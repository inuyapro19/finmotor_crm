import { NextResponse } from "next/server";

import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";
import { canManageTransfers } from "@/lib/auth/roles";
import { transferRequestError } from "@/lib/transfers";

/** Registra una solicitud de transferencia simple de la automotora (con o sin lead). */
export async function POST(request: Request) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const session = auth.session;
  if (!canManageTransfers(session.dealership.memberRole)) {
    return NextResponse.json({ error: "No tienes permiso para solicitar transferencias" }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  const upstream = await apiFetch("/backoffice/transfer-requests", {
    method: "POST",
    auth: true,
    body: JSON.stringify({ ...body, organizationId: session.dealership.id }),
  });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const validation = upstream.status === 422 && Array.isArray(data?.detail);
    return NextResponse.json(
      { error: validation ? "Revisa los datos de la solicitud" : transferRequestError(data?.detail, "No pudimos registrar la solicitud") },
      { status: upstream.status },
    );
  }
  return NextResponse.json(data, { status: 201 });
}
