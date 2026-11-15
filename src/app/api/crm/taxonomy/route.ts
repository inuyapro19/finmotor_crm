import { NextResponse } from "next/server";

import { apiFetch } from "@/lib/api/client";
import { requireCrmApiSession } from "@/lib/auth/session";

/**
 * Catálogo de marcas y modelos para los selectores con buscador del formulario de vehículos.
 * Se entrega completo (≈1.000 filas) y el filtrado se hace en el navegador.
 */
export async function GET() {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;

  const [brandsRes, modelsRes] = await Promise.all([
    apiFetch("/system/brands").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    apiFetch("/system/models").then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  if (!brandsRes || !modelsRes) {
    return NextResponse.json({ error: "No pudimos cargar el catálogo de marcas" }, { status: 502 });
  }
  const brands = ((brandsRes.brands ?? []) as { id: string; name: string }[]).map(({ id, name }) => ({ id, name }));
  const models = ((modelsRes.models ?? []) as { id: string; name: string; brand_id: string }[]).map((model) => ({
    id: model.id,
    name: model.name,
    brandId: model.brand_id,
  }));
  return NextResponse.json(
    { brands, models },
    { headers: { "Cache-Control": "private, max-age=600" } },
  );
}
