import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";

/**
 * Copiloto MIA del lead. El navegador habla solo con este BFF, el BFF con el backend y el
 * backend con MIA (que decide la automotora desde el lead, nunca desde el navegador).
 */
const UUID = /^[0-9a-f-]{36}$/i;
const ERRORS: Record<string, string> = {
  mia_not_enabled: "MIA no está activa para tu automotora. Pídela a Finmotor.",
  mia_service_disabled: "MIA no está disponible en este momento.",
  mia_unavailable: "MIA no respondió. Inténtalo en un momento.",
  rate_limited: "Vas muy rápido: espera un momento antes de volver a preguntar.",
  lead_forbidden: "No puedes ver este lead.",
};

function fail(status: number, detail: unknown) {
  return NextResponse.json({ error: ERRORS[String(detail)] || "No pudimos hablar con MIA" }, { status });
}

/** GET — resumen automático del lead (lo deja MIA cuando entra el lead). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  const upstream = await apiFetch(`/mia/crm/leads/${id}/summary`, { auth: true });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) return fail(upstream.status, data?.detail);
  return NextResponse.json({ summary: data?.summary ?? null });
}

/** POST — pregunta al copiloto sobre este lead. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  const body = (await request.json().catch(() => null)) as { message?: unknown; sessionId?: unknown } | null;
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 2000) return NextResponse.json({ error: "Escribe tu pregunta" }, { status: 400 });
  const sessionId = typeof body?.sessionId === "string" ? body.sessionId.slice(0, 80) : `crm-${id}`;
  const upstream = await apiFetch("/mia/turn", {
    method: "POST",
    auth: true,
    body: JSON.stringify({ message, leadId: id, sessionId }),
  });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) return fail(upstream.status, data?.detail);
  return NextResponse.json(data);
}
