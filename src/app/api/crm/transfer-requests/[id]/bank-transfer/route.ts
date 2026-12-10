import { NextResponse } from "next/server";

import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";
import { canManageTransfers } from "@/lib/auth/roles";

const MAX_BYTES = 8 * 1024 * 1024;

const MESSAGES: Record<string, string> = {
  transfer_request_not_payable: "Esta solicitud ya fue pagada",
  bank_payment_in_review: "Ya enviaste un comprobante para esta solicitud; lo estamos revisando",
  bank_operation_already_used: "Ese número de operación ya se usó en otro pago",
  payment_method_disabled: "El pago por transferencia no está disponible ahora",
  transfer_date_in_future: "La fecha del pago no puede ser futura",
  proof_invalid_type: "El comprobante debe ser PDF, JPG, PNG o WEBP",
  proof_invalid_size: "El comprobante no puede superar 8 MB",
};

/** Paga la solicitud por transferencia bancaria: sube el comprobante y queda en revisión de Finanzas. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  if (!canManageTransfers(auth.session.dealership.memberRole)) {
    return NextResponse.json({ error: "No tienes permiso para pagar transferencias" }, { status: 403 });
  }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  const incoming = await request.formData().catch(() => null);
  const file = incoming?.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Adjunta el comprobante del pago" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "El comprobante no puede superar 8 MB" }, { status: 413 });
  const body = new FormData();
  body.set("file", file, file.name);
  for (const key of ["method", "bankName", "operationNumber", "transferredOn"]) {
    body.set(key, String(incoming?.get(key) ?? "").trim());
  }
  const upstream = await apiFetch(`/backoffice/transfer-requests/${id}/bank-transfer`, { method: "POST", auth: true, body });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const validation = upstream.status === 422 && typeof data?.detail !== "string";
    return NextResponse.json(
      { error: validation ? "Revisa los datos del pago" : MESSAGES[String(data?.detail)] || "No pudimos registrar tu pago" },
      { status: upstream.status },
    );
  }
  return NextResponse.json({ ok: true, status: data.status }, { status: 201 });
}
