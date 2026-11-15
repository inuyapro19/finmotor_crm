import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { canManageTeam, requireCrmApiSession } from "@/lib/auth/session";

/** OAuth lands on the BFF; the browser never receives Meta access tokens. */
export async function GET(request: Request) {
  const auth = await requireCrmApiSession();
  if (!auth.ok) return auth.response;
  const url = new URL(request.url);
  const target = new URL("/configuracion", url.origin);
  target.searchParams.set("metaError", "1");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (canManageTeam(auth.session.role) && code && state && !url.searchParams.has("error")) {
    const response = await apiFetch(`/backoffice/organizations/${auth.session.dealership.id}/channels/meta/callback`, {
      method: "POST", auth: true, body: JSON.stringify({ code, state }),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.grantId) {
      target.searchParams.delete("metaError");
      target.searchParams.set("metaGrant", data.grantId);
    }
  }
  return NextResponse.redirect(target, { headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
