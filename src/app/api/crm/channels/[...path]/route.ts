import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { canManageTeam, requireCrmApiSession } from "@/lib/auth/session";

/**
 * Canales de la automotora de la sesión: WhatsApp propio y pruebas de conexión.
 * La organización sale de la sesión (nunca del cliente) y solo se reenvían rutas conocidas.
 */
const uuid = "[0-9a-fA-F-]{36}";
const routes: Record<string, RegExp> = {
  GET: /^whatsapp$/,
  PUT: /^(whatsapp|whatsapp\/agent|(whatsapp|meta|chileautos|mercadolibre|web_propia)\/environment)$/,
  DELETE: /^whatsapp$/,
  POST: new RegExp(`^(whatsapp/test|mercadolibre/test|chileautos/test|meta/accounts/${uuid}/test)$`),
};

const messages: Record<string, string> = {
  whatsapp_phone_number_id_required: "Ingresa el identificador del número de teléfono (Phone number ID).",
  whatsapp_token_required: "Pega el token de acceso (o la API key de Kapso).",
  whatsapp_invalid_phone_number_id: "El Phone number ID son solo números (lo ves en WhatsApp Manager → API Setup).",
  whatsapp_invalid_waba_id: "El ID de la cuenta de WhatsApp Business son solo números.",
  whatsapp_invalid_token_format: "El token tiene un formato inválido. Cópialo de nuevo, sin espacios.",
  whatsapp_number_already_connected: "Ese número ya está conectado en otra cuenta de Finmotor.",
  whatsapp_token_undecryptable: "El token guardado ya no se puede usar. Pégalo de nuevo.",
  whatsapp_test_failed: "No se guardó: el token o el número no respondieron. Revisa el detalle.",
  meta_account_not_connected: "Esa página ya no está conectada.",
  demo_external_action_disabled: "En la demo no se conectan servicios externos.",
  insufficient_org_role: "Solo un administrador de la automotora puede gestionar canales.",
  integration_not_enabled: "Esta integración no está habilitada para tu automotora. Pídela a Finmotor.",
  mia_not_enabled: "MIA no está activa para tu automotora. Pídela a Finmotor.",
  invalid_agent_mode: "Modo no válido.",
  whatsapp_channel_not_connected: "Primero conecta tu número de WhatsApp.",
};

async function proxy(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  if (!canManageTeam(auth.session.role)) {
    return NextResponse.json({ error: "No tienes permiso para gestionar canales." }, { status: 403 });
  }
  const path = (await context.params).path.join("/");
  if (!routes[request.method]?.test(path)) {
    return NextResponse.json({ error: "Ruta no disponible." }, { status: 404 });
  }
  let body: string | undefined;
  if (request.method === "PUT" || request.method === "POST") {
    const text = await request.text();
    try {
      body = JSON.stringify(text ? JSON.parse(text) : {});
    } catch {
      return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
    }
  }
  const upstream = await apiFetch(`/backoffice/organizations/${auth.session.dealership.id}/channels/${path}`, {
    method: request.method,
    auth: true,
    body,
  });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const detail = data?.detail;
    const code = typeof detail === "string" ? detail : detail?.code;
    return NextResponse.json(
      {
        error: messages[String(code)] ?? "No pudimos completar la operación.",
        // Si la prueba falló al guardar, se devuelven los chequeos para mostrarlos.
        checks: typeof detail === "object" && Array.isArray(detail?.checks) ? detail.checks : undefined,
      },
      { status: upstream.status },
    );
  }
  return NextResponse.json(data, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
}

export const GET = proxy;
export const PUT = proxy;
export const POST = proxy;
export const DELETE = proxy;
