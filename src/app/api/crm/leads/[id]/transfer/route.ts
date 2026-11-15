import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { canManageTransfers, requireCrmApiSession } from "@/lib/auth/session";

/**
 * POST /api/crm/leads/{id}/transfer — dispara la transferencia real (Nexocar) de la venta
 * cerrada del lead. El backend aplica su propio gate (pago informado / crédito aprobado) antes
 * de intentarlo, y devuelve `ok:false` con el motivo si todavía no corresponde — no es un
 * error de red, así que se responde 200 igual y el motivo lo interpreta la UI.
 *
 * Sin el fee de servicio pagado responde `payment_required` + `checkoutUrl` (MercadoPago). A la
 * vuelta del checkout la UI reenvía `transferPaymentId`/`mpPaymentId` para que el backend
 * confirme el pago con MercadoPago y despache en la misma llamada.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const session = auth.session;
  if (!canManageTransfers(session.dealership.memberRole)) {
    return NextResponse.json(
      { error: "Tu rol no tiene permiso para iniciar transferencias" },
      { status: 403 },
    );
  }
  const { id } = await params;

  const body = (await request.json().catch(() => null)) as { transferPaymentId?: unknown; mpPaymentId?: unknown } | null;
  const transferPaymentId =
    typeof body?.transferPaymentId === "string" && /^[0-9a-f-]{36}$/i.test(body.transferPaymentId) ? body.transferPaymentId : null;
  const mpPaymentId = typeof body?.mpPaymentId === "string" && /^\d{1,40}$/.test(body.mpPaymentId) ? body.mpPaymentId : null;

  const upstream = await apiFetch(`/backoffice/leads/${id}/transfer`, {
    method: "POST",
    auth: true,
    body: JSON.stringify(transferPaymentId ? { transferPaymentId, mpPaymentId } : {}),
  });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const map: Record<string, string> = {
      insufficient_transfer_role: "No tienes permiso para iniciar transferencias",
      purchase_not_found: "No encontramos la venta cerrada de esta solicitud",
      lead_not_assigned_to_you: "Esta solicitud está en la cartera de otro agente",
      lead_out_of_scope: "Esta solicitud no es de tu automotora",
      lead_without_dealership: "Esta solicitud no tiene automotora asociada",
      payment_provider_unavailable: "El pago con MercadoPago no está disponible en este momento",
      transfer_payment_not_found: "No encontramos el pago de esta transferencia",
      transfer_payment_mismatch: "El pago informado no corresponde a esta transferencia",
    };
    return NextResponse.json(
      { error: map[String(data?.detail)] || "No pudimos iniciar la transferencia" },
      { status: upstream.status },
    );
  }
  return NextResponse.json({
    ok: Boolean(data?.ok),
    reason: data?.reason ?? null,
    missing: data?.missing ?? [],
    transfer: data?.transfer ?? null,
    lead: data?.lead ?? null,
    checkoutUrl: data?.checkoutUrl ?? null,
    transferPayment: data?.transferPayment ?? null,
  });
}
