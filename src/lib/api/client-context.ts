import { headers } from "next/headers";

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Headers de contexto para la bitácora de actividad del backend (`/audit` del backoffice):
 * qué sistema hace la llamada y, en las que modifican algo, la IP y el navegador reales del
 * usuario (la llamada al backend la hace este servidor Next, no el navegador).
 *
 * `headers()` vuelve dinámica la página que lo usa, por eso SOLO se lee en métodos que modifican
 * (route handlers y server actions, dinámicos de por sí); un GET de una página estática no lo toca.
 */
export async function clientContextHeaders(system: string, method?: string): Promise<Record<string, string>> {
  const out: Record<string, string> = { "X-Finmotor-Client": system };
  if (!MUTATING.has((method || "GET").toUpperCase())) return out;
  try {
    const h = await headers();
    const ip = (h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "").trim();
    if (ip) out["X-Finmotor-Client-Ip"] = ip.slice(0, 64);
    const ua = h.get("user-agent");
    if (ua) out["X-Finmotor-Client-UA"] = ua.slice(0, 400);
  } catch {
    // Fuera de una request (build, tarea en segundo plano): solo el sistema.
  }
  return out;
}
