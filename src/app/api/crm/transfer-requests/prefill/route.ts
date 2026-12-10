import { NextResponse } from "next/server";

import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";

const UUID_RE = /^[0-9a-f-]{36}$/i;

/** Datos sugeridos (vehículo, comprador, vendedor) a partir de un auto del stock, ingreso o lead. */
export async function GET(request: Request) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const incoming = new URL(request.url).searchParams;
  const params = new URLSearchParams({ organizationId: auth.session.dealership.id });
  for (const key of ["leadId", "vehicleId", "acquisitionId"]) {
    const value = incoming.get(key);
    if (value && UUID_RE.test(value)) params.set(key, value);
  }
  const upstream = await apiFetch(`/backoffice/transfer-requests/prefill?${params.toString()}`, { auth: true });
  const data = await upstream.json().catch(() => ({}));
  return NextResponse.json(data, { status: upstream.status });
}
