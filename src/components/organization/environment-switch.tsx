"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { crmFetch } from "@/lib/api/crm-fetch";
import type { OrganizationIntegration } from "@/lib/data/crm";

/**
 * Modo de la integración (sandbox o producción) y el cambio entre ambos, que hace la propia
 * automotora sin depender de Finmotor. Pide confirmación en el mismo aviso: pasar a producción
 * significa publicar y conversar con clientes reales.
 */
export function EnvironmentSwitch({ integration }: { integration: OrganizationIntegration }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const sandbox = integration.environment === "sandbox";
  const target = sandbox ? "production" : "sandbox";

  async function change() {
    setBusy(true);
    try {
      const response = await crmFetch(`/api/crm/channels/${integration.key}/environment`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ environment: target }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "No pudimos cambiar el modo.");
      toast.success(sandbox ? `${integration.label} quedó en producción.` : `${integration.label} quedó en modo sandbox.`);
      setConfirming(false);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No pudimos cambiar el modo.");
    } finally {
      setBusy(false);
    }
  }

  const buttonClass = "shrink-0 rounded-[var(--radius-md)] border px-3 py-1.5 text-xs font-medium disabled:opacity-50";

  return (
    <div
      className={`mb-4 rounded-[var(--radius-md)] border px-4 py-3 text-sm ${
        sandbox ? "border-amber-300 bg-amber-50 text-amber-900" : "border-green-200 bg-green-50 text-green-900"
      }`}
      role="status"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {sandbox ? (
            <>
              <p className="font-semibold">Modo sandbox: estás probando, nada de esto llega a clientes reales.</p>
              <p className="mt-0.5 text-xs">{integration.sandboxBehavior}</p>
            </>
          ) : (
            <p className="text-xs">
              <span className="font-semibold">Modo producción:</span> {integration.label} opera en vivo con tus clientes.
            </p>
          )}
        </div>
        {!confirming && (
          <button
            type="button"
            className={`${buttonClass} ${sandbox ? "border-amber-400 bg-white hover:bg-amber-100" : "border-green-300 bg-white hover:bg-green-100"}`}
            onClick={() => setConfirming(true)}
          >
            {sandbox ? "Pasar a producción" : "Volver a sandbox"}
          </button>
        )}
      </div>
      {confirming && (
        <div className="mt-3 border-t border-current/20 pt-3 text-xs">
          <p>
            {sandbox
              ? `Desde ahora ${integration.label} publicará y conversará con clientes reales. Lo publicado en sandbox no se copia: se vuelve a publicar en producción.`
              : `${integration.label} dejará de llegar a clientes reales. Lo publicado en producción queda allá; en sandbox se vuelve a crear de prueba.`}
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" className={`${buttonClass} border-current bg-white`} disabled={busy} onClick={change}>
              {busy ? "Cambiando…" : sandbox ? "Sí, pasar a producción" : "Sí, volver a sandbox"}
            </button>
            <button type="button" className={`${buttonClass} border-transparent`} disabled={busy} onClick={() => setConfirming(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
