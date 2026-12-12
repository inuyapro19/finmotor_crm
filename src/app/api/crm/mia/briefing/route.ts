import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";

/**
 * Resumen del día para MIA (tareas, test drives de hoy y leads que se enfrían). Sale directo
 * del backend, sin modelo: el aviso proactivo funciona aunque la IA no esté disponible.
 */
export async function GET() {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const upstream = await apiFetch("/backoffice/leads/briefing/mine", { auth: true }).catch(() => null);
  if (!upstream || !upstream.ok) return NextResponse.json({ error: "No pudimos cargar tu día" }, { status: upstream?.status ?? 502 });
  return NextResponse.json(await upstream.json().catch(() => ({})));
}
