import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { canWrite, requireCrmApiSession } from "@/lib/auth/session";

const UUID = /^[0-9a-f-]{36}$/i;
const ERRORS: Record<string, string> = {
  lead_not_assigned_to_you: "Esta solicitud está en la cartera de otro agente",
  lead_without_whatsapp: "El lead no tiene teléfono o tu automotora no tiene WhatsApp conectado",
  whatsapp_channel_not_connected: "Tu automotora no tiene su WhatsApp conectado",
  invalid_phone: "El teléfono del cliente no es válido",
  insufficient_org_role: "Tu rol no permite responder por WhatsApp",
  whatsapp_unavailable: "WhatsApp no respondió. Inténtalo en un momento",
};

function fail(status: number, detail: unknown, fallback: string) {
  const code = String(detail ?? "");
  const message = ERRORS[code] || (code.startsWith("whatsapp_http_") ? "WhatsApp rechazó el mensaje. Si pasaron más de 24 h desde el último mensaje del cliente, Meta exige una plantilla." : fallback);
  return NextResponse.json({ error: message }, { status });
}

/** GET /api/crm/leads/{id}/whatsapp — conversación (cliente, MIA y ejecutivos) y estado de MIA. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  const upstream = await apiFetch(`/backoffice/leads/${id}/whatsapp`, { auth: true });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) return fail(upstream.status, data?.detail, "No pudimos cargar la conversación");
  return NextResponse.json(data);
}

/** POST /api/crm/leads/{id}/whatsapp — el ejecutivo responde (MIA se pausa con este cliente). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  if (!canWrite(auth.session.role)) return NextResponse.json({ error: "Tu cuenta es de sólo lectura" }, { status: 403 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  const body = (await request.json().catch(() => null)) as { text?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > 4000) return NextResponse.json({ error: "Escribe un mensaje (máximo 4.000 caracteres)" }, { status: 400 });
  const upstream = await apiFetch(`/backoffice/leads/${id}/whatsapp`, { method: "POST", auth: true, body: JSON.stringify({ text }) });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) return fail(upstream.status, data?.detail, "No pudimos enviar el mensaje");
  return NextResponse.json(data);
}
