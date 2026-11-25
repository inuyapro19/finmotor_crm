import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** QR (PNG) del link de la vitrina. El backend verifica que el usuario sea de esa automotora. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  const upstream = await apiFetch(`/backoffice/organizations/${id}/storefront/qr`, { auth: true });
  if (!upstream.ok || upstream.headers.get("Content-Type")?.split(";")[0] !== "image/png") {
    return NextResponse.json({ error: "No pudimos generar el QR" }, { status: upstream.ok ? 502 : upstream.status });
  }
  return new NextResponse(await upstream.arrayBuffer(), {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": upstream.headers.get("Content-Disposition") ?? 'attachment; filename="qr-vitrina.png"',
      "Cache-Control": "no-store",
    },
  });
}
