import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";

/**
 * Entrada directa a la ayuda privada de automotoras (ayuda.finmotor.cl/crm/) para quien ya
 * inició sesión en el CRM: el backend entrega un enlace de un solo uso (15 min) y se redirige
 * ahí, sin pasar por el correo. `?next=/crm/...` abre una guía puntual.
 */
const HELP_URL = "https://ayuda.finmotor.cl";

export async function GET(request: Request) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return NextResponse.redirect(`${HELP_URL}/acceso/`);
  const next = new URL(request.url).searchParams.get("next");
  const upstream = await apiFetch("/help-access/handoff", {
    method: "POST",
    auth: true,
    body: JSON.stringify({ next: next && next.startsWith("/crm/") ? next : null }),
  });
  const data = (await upstream.json().catch(() => ({}))) as { url?: string };
  if (!upstream.ok || !data.url?.startsWith(`${HELP_URL}/`)) {
    return NextResponse.redirect(`${HELP_URL}/acceso/`);
  }
  return NextResponse.redirect(data.url, { headers: { "Cache-Control": "no-store" } });
}
