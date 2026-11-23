import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { canWrite, requireCrmApiSession } from "@/lib/auth/session";

const ERRORS: Record<string, string> = {
  invalid_rut: "El RUT del comprador no es válido",
  contract_not_found: "Esta venta todavía no tiene contrato",
  contract_file_not_found: "No encontramos el archivo del contrato",
  contract_file_unavailable: "No pudimos abrir el contrato. Intenta nuevamente",
  contract_generation_failed: "No pudimos generar el contrato. Intenta nuevamente",
  lead_not_assigned_to_you: "Esta solicitud está en la cartera de otro agente",
  lead_out_of_scope: "Esta solicitud no es de tu automotora",
};

/** Abre el PDF del contrato de respaldo guardado para la venta del lead. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const upstream = await apiFetch(`/backoffice/leads/${id}/contract`, { auth: true });
  if (!upstream.ok) {
    const data = await upstream.json().catch(() => ({}));
    return NextResponse.json(
      { error: ERRORS[String(data?.detail)] || "No pudimos abrir el contrato" },
      { status: upstream.status },
    );
  }
  return new NextResponse(await upstream.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": upstream.headers.get("content-type") || "application/pdf",
      "Content-Disposition": upstream.headers.get("content-disposition") || "inline",
    },
  });
}

/** Genera una sola vez el contrato; `ok:false` trae el motivo o los datos que faltan. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  if (!canWrite(auth.session.role)) {
    return NextResponse.json({ error: "Tu rol no puede generar contratos" }, { status: 403 });
  }
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { buyerRut?: unknown; buyerAddress?: unknown } | null;
  const buyerRut = typeof body?.buyerRut === "string" ? body.buyerRut.trim().slice(0, 20) : "";
  const buyerAddress = typeof body?.buyerAddress === "string" ? body.buyerAddress.trim().slice(0, 300) : "";
  const upstream = await apiFetch(`/backoffice/leads/${id}/contract`, {
    method: "POST",
    auth: true,
    body: JSON.stringify({ ...(buyerRut ? { buyerRut } : {}), ...(buyerAddress ? { buyerAddress } : {}) }),
  });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    return NextResponse.json(
      { error: ERRORS[String(data?.detail)] || "No pudimos generar el contrato" },
      { status: upstream.status },
    );
  }
  return NextResponse.json({
    ok: Boolean(data?.ok),
    reason: data?.reason ?? null,
    missing: data?.missing ?? [],
    created: Boolean(data?.created),
  });
}
