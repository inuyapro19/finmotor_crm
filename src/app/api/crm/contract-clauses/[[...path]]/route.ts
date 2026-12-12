import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { canManageTeam, requireCrmApiSession } from "@/lib/auth/session";

/**
 * Cláusulas de contrato de la automotora de la sesión (consignación, compra, permuta,
 * compraventa, nota de venta y carta de responsabilidad). La organización sale de la sesión,
 * nunca del cliente, y solo se reenvían rutas conocidas. El backend decide quién puede
 * guardar (solo administrador); aquí basta con que pueda administrar.
 */
const kind = "(consignacion|compra|permuta|compraventa|nota_venta|carta_responsabilidad)";
const routes: Record<string, RegExp> = {
  GET: new RegExp(`^(${kind})?$`),
  PUT: new RegExp(`^${kind}$`),
  DELETE: new RegExp(`^${kind}$`),
  POST: new RegExp(`^${kind}/preview$`),
};

const messages: Record<string, string> = {
  insufficient_org_role: "Solo el administrador de la automotora puede cambiar los contratos.",
  organization_out_of_scope: "No tienes acceso a esta automotora.",
  unknown_document_kind: "Ese documento no existe.",
  clauses_required: "El documento necesita al menos una cláusula.",
  too_many_clauses: "Puedes tener hasta 20 cláusulas.",
  invalid_clause: "Hay una cláusula con un formato inválido.",
  clause_text_required: "Hay una cláusula sin texto. Escríbela o elimínala.",
  clause_title_too_long: "El título de una cláusula es demasiado largo (máximo 120 caracteres).",
  clause_text_too_long: "El texto de una cláusula es demasiado largo (máximo 4.000 caracteres).",
  unknown_variables: "Usaste variables que no existen en este documento.",
};

function errorMessage(detail: unknown): { error: string; variables?: string[]; index?: number } {
  const code = typeof detail === "string" ? detail : (detail as { code?: string } | null)?.code;
  const extra = typeof detail === "object" && detail ? (detail as { variables?: string[]; index?: number }) : {};
  let error = messages[String(code)] ?? "No pudimos completar la operación.";
  if (code === "unknown_variables" && extra.variables?.length) {
    error = `${error} Revisa: ${extra.variables.map((v) => `{{${v}}}`).join(", ")}.`;
  }
  if (typeof extra.index === "number") error = `Cláusula ${extra.index + 1}: ${error}`;
  return { error, variables: extra.variables, index: extra.index };
}

async function proxy(request: Request, context: { params: Promise<{ path?: string[] }> }) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  if (!canManageTeam(auth.session.role)) {
    return NextResponse.json({ error: "No tienes permiso para ver los contratos." }, { status: 403 });
  }
  const path = ((await context.params).path ?? []).join("/");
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
  const suffix = path ? `/${path}` : "";
  const upstream = await apiFetch(
    `/backoffice/organizations/${auth.session.dealership.id}/contract-clauses${suffix}`,
    { method: request.method, auth: true, body },
  );

  // La vista previa es el documento HTML completo: se devuelve tal cual.
  if (upstream.ok && path.endsWith("/preview")) {
    return new NextResponse(await upstream.text(), {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    return NextResponse.json(errorMessage(data?.detail), { status: upstream.status });
  }
  return NextResponse.json(data, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
}

export const GET = proxy;
export const PUT = proxy;
export const POST = proxy;
export const DELETE = proxy;
