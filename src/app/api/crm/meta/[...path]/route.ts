import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { canManageTeam, requireCrmApiSession } from "@/lib/auth/session";

const uuid = "[0-9a-fA-F-]{36}";
const routes: Record<string, RegExp> = {
  GET: new RegExp(`^(accounts|posts|lead-events|grants/${uuid})$`),
  POST: new RegExp(`^(connect|manual|accounts|posts|lead-events/${uuid}/retry)$`),
  DELETE: new RegExp(`^(accounts|posts)/${uuid}$`),
};
const messages: Record<string, string> = {
  meta_not_configured: "La conexión con Meta todavía no está configurada en Finmotor.",
  meta_page_already_connected: "Esta página ya está conectada a otra automotora.",
  meta_account_not_connected: "Conecta una página de Meta antes de publicar.",
  meta_instagram_not_connected: "Esta página no tiene una cuenta profesional de Instagram conectada.",
  invalid_or_expired_meta_grant: "La autorización venció. Vuelve a conectar tu cuenta.",
  invalid_or_expired_meta_state: "La autorización venció. Vuelve a conectar tu cuenta.",
  social_idempotency_conflict: "Esta solicitud ya fue utilizada para otro contenido.",
  social_post_not_pending: "La publicación ya se está procesando o terminó.",
  meta_credentials_rejected: "Meta rechazó las credenciales: revisa el ID de la página, que el token sea de esa página y no esté vencido, y el App Secret si lo pegaste.",
  meta_page_mismatch: "El token no corresponde a esa página.",
  invalid_meta_id: "El ID de la página debe ser numérico.",
  integration_not_enabled: "Esta integración no está habilitada para tu automotora. Pídela a Finmotor.",
};

async function proxy(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  if (!canManageTeam(auth.session.role)) {
    return NextResponse.json({ error: "No tienes permiso para gestionar redes sociales." }, { status: 403 });
  }
  const path = (await context.params).path.join("/");
  if (!routes[request.method]?.test(path)) {
    return NextResponse.json({ error: "Ruta no disponible." }, { status: 404 });
  }
  let body: string | undefined;
  if (request.method === "POST") {
    try { body = JSON.stringify(await request.json()); }
    catch { return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 }); }
  }
  const upstream = await apiFetch(
    `/backoffice/organizations/${auth.session.dealership.id}/channels/meta/${path}`,
    { method: request.method, auth: true, body },
  );
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    return NextResponse.json({ error: messages[String(data?.detail)] ?? "No pudimos completar la operación con Meta." },
      { status: upstream.status });
  }
  return NextResponse.json(data, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
}

export const GET = proxy;
export const POST = proxy;
export const DELETE = proxy;
