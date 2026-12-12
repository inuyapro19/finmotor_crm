import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { canWrite, requireCrmApiSession } from "@/lib/auth/session";

const UUID = /^[0-9a-f-]{36}$/i;

/** Confirmar o descartar una acción que propuso el copiloto (p. ej. crear una tarea). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string; decision: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const { id, decision } = await params;
  if (!UUID.test(id) || (decision !== "confirm" && decision !== "cancel")) {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 404 });
  }
  if (decision === "confirm" && !canWrite(auth.session.role)) {
    return NextResponse.json({ error: "Tu cuenta es de sólo lectura" }, { status: 403 });
  }
  // Borrador editado por el ejecutivo (WhatsApp al cliente): solo texto, acotado.
  const body = (await request.json().catch(() => null)) as { text?: unknown } | null;
  const text = decision === "confirm" && typeof body?.text === "string" ? body.text.trim().slice(0, 1000) : "";
  const upstream = await apiFetch(`/mia/actions/${id}/${decision}`, {
    method: "POST",
    auth: true,
    body: JSON.stringify(text ? { text } : {}),
  });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const msg = data?.detail === "action_not_pending" ? "Esa acción ya no está disponible" : "No pudimos completar la acción";
    return NextResponse.json({ error: msg }, { status: upstream.status });
  }
  return NextResponse.json(data);
}
