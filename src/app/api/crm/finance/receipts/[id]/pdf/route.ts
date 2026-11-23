import { NextResponse } from "next/server";

import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";

/** PDF del comprobante interno. La organización siempre viene de la sesión del servidor. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Comprobante no válido" }, { status: 400 });
  }
  const upstream = await apiFetch(
    `/backoffice/finance/organizations/${encodeURIComponent(auth.session.dealership.id)}/receipts/${id}/pdf`,
    { auth: true },
  );
  if (!upstream.ok) {
    return NextResponse.json({ error: "No encontramos ese comprobante" }, { status: upstream.status });
  }
  return new Response(await upstream.arrayBuffer(), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": upstream.headers.get("content-disposition") ?? "inline",
      "Cache-Control": "private, no-store",
    },
  });
}
