import { NextResponse } from "next/server";

import { requireCrmApiSession } from "@/lib/auth/session";
import { getCrmPaymentMethods } from "@/lib/data/crm";

/** Métodos de pago activos del canal CRM (tokens y precompra) + datos de la cuenta si aplica. */
export async function GET() {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const data = await getCrmPaymentMethods(auth.session.dealership.id);
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
