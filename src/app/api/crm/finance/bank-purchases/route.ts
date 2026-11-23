import { NextResponse } from "next/server";

import { apiFetch } from "@/lib/api/client";
import { canWrite, requireCrmApiSession } from "@/lib/auth/session";
import { tokenPurchaseError } from "@/lib/report-tokens-errors";

const MAX_BYTES = 8 * 1024 * 1024;

/** Registra una compra de tokens pagada por transferencia o depósito. El precio lo fija el
 *  backend desde el pack; los tokens se acreditan cuando Finanzas aprueba el comprobante. */
export async function POST(request: Request) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  if (!canWrite(auth.session.role)) {
    return NextResponse.json({ error: "Tu cuenta es de sólo lectura" }, { status: 403 });
  }
  const incoming = await request.formData().catch(() => null);
  const file = incoming?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Adjunta el comprobante del pago" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "El comprobante no puede superar 8 MB" }, { status: 413 });
  }
  const body = new FormData();
  body.set("file", file, file.name);
  for (const key of ["packId", "method", "bankName", "operationNumber", "transferredOn"]) {
    body.set(key, String(incoming?.get(key) ?? "").trim());
  }
  const upstream = await apiFetch(
    `/backoffice/finance/organizations/${encodeURIComponent(auth.session.dealership.id)}/bank-purchases`,
    { method: "POST", auth: true, body },
  );
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const validation = upstream.status === 422 && typeof data?.detail !== "string";
    return NextResponse.json(
      { error: validation ? "Revisa los datos del pago" : tokenPurchaseError(data?.detail) },
      { status: upstream.status },
    );
  }
  return NextResponse.json({ ok: true, purchaseId: data.purchaseId }, { status: 201 });
}
