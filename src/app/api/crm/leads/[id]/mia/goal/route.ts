import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * GET — objetivo «cerrar la venta» del lead (MIA 2.0): pasos verificados contra el lead y lo
 * que el cliente hizo con MIA en la web. El backend valida que el ejecutivo vea ese lead.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  const upstream = await apiFetch(`/mia/crm/leads/${id}/goal`, { auth: true }).catch(() => null);
  if (!upstream) return NextResponse.json({ error: "MIA no respondió" }, { status: 502 });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) return NextResponse.json({ error: "No pudimos cargar el objetivo" }, { status: upstream.status });
  return NextResponse.json({ goal: data?.goal ?? null });
}
