import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";

/**
 * MIA en todo el CRM (widget): el navegador habla solo con este BFF, el BFF con el backend y
 * el backend con MIA. La automotora la decide el backend (lead o membresía del ejecutivo);
 * el lead o el auto que manda el widget son solo el contexto de la pantalla.
 */
const UUID = /^[0-9a-f-]{36}$/i;
const ERRORS: Record<string, string> = {
  mia_not_enabled: "MIA no está activa para tu automotora. Pídela a Finmotor.",
  mia_service_disabled: "MIA no está disponible en este momento.",
  mia_unavailable: "MIA no respondió. Inténtalo en un momento.",
  rate_limited: "Vas muy rápido: espera un momento antes de volver a preguntar.",
  no_dealership: "Tu cuenta no pertenece a una automotora.",
  lead_forbidden: "No puedes ver este lead.",
};

export async function POST(request: Request) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const body = (await request.json().catch(() => null)) as
    | { message?: unknown; sessionId?: unknown; leadId?: unknown; vehicleId?: unknown }
    | null;
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 2000) return NextResponse.json({ error: "Escribe tu mensaje" }, { status: 400 });
  const sessionId = typeof body?.sessionId === "string" ? body.sessionId.slice(0, 80) : undefined;
  const leadId = typeof body?.leadId === "string" && UUID.test(body.leadId) ? body.leadId : undefined;
  const vehicleId = typeof body?.vehicleId === "string" && UUID.test(body.vehicleId) ? body.vehicleId : undefined;

  const upstream = await apiFetch("/mia/turn", {
    method: "POST",
    auth: true,
    body: JSON.stringify({ message, sessionId, ...(leadId ? { leadId } : {}), ...(vehicleId ? { vehicleId } : {}) }),
  }).catch(() => null);
  if (!upstream) return NextResponse.json({ error: ERRORS.mia_unavailable, code: "mia_unavailable" }, { status: 502 });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const code = String(data?.detail ?? "");
    return NextResponse.json({ error: ERRORS[code] || "No pudimos hablar con MIA", code }, { status: upstream.status });
  }
  return NextResponse.json(data);
}
