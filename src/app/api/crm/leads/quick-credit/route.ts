import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { canWrite, requireCrmApiSession } from "@/lib/auth/session";

/**
 * POST /api/crm/leads/quick-credit — "Simular crédito" desde el stock.
 *
 * Con los datos del cliente y los términos simulados, el backend crea (o reutiliza) el lead de
 * ese cliente para esa unidad y lo manda a evaluación en el mismo paso. El monto a financiar
 * lo calcula el backend desde el precio de la unidad: aquí sólo viajan pie y plazo.
 */
export async function POST(request: Request) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const session = auth.session;
  if (!canWrite(session.role)) {
    return NextResponse.json({ error: "Tu cuenta es de sólo lectura" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }
  const str = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
  const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

  const upstream = await apiFetch("/backoffice/leads/quick-credit", {
    method: "POST",
    auth: true,
    body: JSON.stringify({
      organizationId: session.dealership.id,
      vehicleId: str(body.vehicleId),
      contactName: str(body.contactName),
      contactPhone: str(body.contactPhone),
      contactEmail: str(body.contactEmail),
      rut: str(body.rut),
      birthDate: str(body.birthDate),
      employmentType: str(body.employmentType),
      monthlyIncome: num(body.monthlyIncome),
      termMonths: num(body.termMonths),
      downPayment: num(body.downPayment) ?? 0,
      price: num(body.price),
      notes: str(body.notes),
    }),
  });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    return NextResponse.json({ error: message(data?.detail) }, { status: upstream.status });
  }
  return NextResponse.json({
    ok: true,
    leadId: data?.leadId ?? null,
    leadCreated: Boolean(data?.leadCreated),
    creditRequest: data?.creditRequest ?? null,
  });
}

function message(detail: unknown): string {
  if (Array.isArray(detail)) return "Revisa los datos del cliente: hay un campo con formato inválido";
  const map: Record<string, string> = {
    contact_rut_required: "Falta el RUT del cliente: la financiera lo necesita para evaluar",
    invalid_rut: "El RUT del cliente no es válido",
    contact_name_required: "Falta el nombre del cliente",
    contact_phone_or_email_required: "Necesitas al menos un teléfono o un correo del cliente",
    invalid_term: "Ese plazo no está disponible",
    invalid_down_payment: "El pie no puede ser negativo",
    nothing_to_finance: "Con ese pie no queda nada por financiar",
    vehicle_not_found: "La unidad no existe",
    vehicle_out_of_scope: "Esa unidad no es de tu automotora",
    vehicle_required: "Elige la unidad que le estás cotizando",
    organization_out_of_scope: "Esa automotora no es tuya",
    lead_not_assigned_to_you: "Este cliente ya tiene una solicitud en la cartera de otro agente",
    lead_out_of_scope: "Este cliente ya tiene una solicitud fuera de tu alcance",
  };
  return map[String(detail)] || "No pudimos enviar la evaluación";
}
