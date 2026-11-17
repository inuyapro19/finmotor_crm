import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { canWrite, requireCrmApiSession } from "@/lib/auth/session";

const MAX_BYTES = 15 * 1024 * 1024;

const ERROR_MAP: Record<string, string> = {
  history_report_not_found: "No hay un informe histórico Finmotor emitido para esta patente. Solicítalo en Informes o sube uno en PDF.",
  report_without_data: "Ese informe no trae los datos que MIA necesita. Sube el PDF del informe.",
  report_must_be_pdf: "Sube el informe en PDF",
  report_too_large: "El PDF no puede superar 15 MB",
  mia_unavailable: "MIA no está disponible en este momento para leer el PDF. Inténtalo en unos minutos.",
  vehicle_not_found: "Esta unidad ya no existe",
  out_of_scope: "Esta unidad no pertenece a tu automotora",
  insufficient_org_role: "Tu cuenta es de sólo lectura",
};

const errorFor = (detail: unknown, fallback: string) => ERROR_MAP[String(detail)] || fallback;

/** GET /api/crm/vehicles/{id}/verification — última verificación de MIA + histórico disponible. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const upstream = await apiFetch(`/backoffice/vehicles/${encodeURIComponent(id)}/verification`, { auth: true });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    return NextResponse.json({ error: errorFor(data?.detail, "No pudimos cargar la verificación") }, { status: upstream.status });
  }
  return NextResponse.json({ ok: true, verification: data?.verification ?? null, finmotorReport: data?.finmotorReport ?? null });
}

/**
 * POST /api/crm/vehicles/{id}/verification
 * - multipart con `file` (PDF): MIA lee el informe subido.
 * - sin archivo: MIA usa el histórico Finmotor ya emitido para la patente.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  if (!canWrite(auth.session.role)) {
    return NextResponse.json({ error: ERROR_MAP.insufficient_org_role }, { status: 403 });
  }
  const { id } = await params;
  const base = `/backoffice/vehicles/${encodeURIComponent(id)}/verification`;

  let upstream: Response;
  if ((request.headers.get("content-type") || "").includes("multipart/form-data")) {
    const incoming = await request.formData().catch(() => null);
    const file = incoming?.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Elige el PDF del informe" }, { status: 400 });
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      return NextResponse.json({ error: ERROR_MAP.report_must_be_pdf }, { status: 400 });
    }
    if (file.size > MAX_BYTES) return NextResponse.json({ error: ERROR_MAP.report_too_large }, { status: 413 });
    const body = new FormData();
    body.set("file", file, file.name);
    upstream = await apiFetch(`${base}/upload`, { method: "POST", auth: true, body });
  } else {
    upstream = await apiFetch(`${base}/finmotor-report`, { method: "POST", auth: true });
  }
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    return NextResponse.json({ error: errorFor(data?.detail, "MIA no pudo verificar la unidad") }, { status: upstream.status });
  }
  return NextResponse.json({ ok: true, verification: data?.verification ?? null });
}
