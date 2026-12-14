import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";

/**
 * Datos estratégicos y avisos de la automotora para MIA (KPIs, stock detenido, más vistos y,
 * solo para dueño o administrador, el equipo). Sale directo del backend, sin modelo.
 */
export async function GET(request: Request) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const raw = Number(new URL(request.url).searchParams.get("days") || 30);
  const days = Number.isFinite(raw) ? Math.min(90, Math.max(7, Math.round(raw))) : 30;
  const upstream = await apiFetch(`/backoffice/mia/insights?days=${days}`, { auth: true }).catch(() => null);
  if (!upstream || !upstream.ok) return NextResponse.json({ error: "No pudimos cargar los datos" }, { status: upstream?.status ?? 502 });
  return NextResponse.json(await upstream.json().catch(() => ({})));
}
