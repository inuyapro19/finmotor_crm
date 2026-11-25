import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, Circle, Lock } from "lucide-react";

import { canManageTeam, requireCrmSession } from "@/lib/auth/session";
import { getOrganization, getOrganizationIntegrations } from "@/lib/data/crm";
import { Notice, PageHeader, Panel } from "@/components/ui/primitives";
import { OrganizationForm } from "@/components/organization/organization-form";
import { OrganizationLogoUpload } from "@/components/organization/organization-logo-upload";
import { StorefrontShare } from "@/components/organization/storefront-share";

/**
 * Perfil de la automotora: logo y datos de la empresa. Las integraciones (API keys, pruebas
 * de conexión) viven en su propio menú, Configuración; aquí solo se resume su estado.
 *
 * Los datos no son decorativos: alimentan el contrato de consignación (razón social, RUT,
 * representante legal, comisión por defecto).
 */
export default async function ProfilePage({ searchParams }: {
  searchParams: Promise<{ tab?: string; metaGrant?: string; metaError?: string }>;
}) {
  const query = await searchParams;
  const session = await requireCrmSession();
  if (!canManageTeam(session.role)) redirect("/");
  // Enlaces viejos (pestañas de integración u OAuth de Meta): se terminan en Configuración.
  if (query.tab || query.metaGrant || query.metaError) {
    redirect(`/configuracion?${new URLSearchParams(Object.entries(query).filter(([, v]) => v) as [string, string][]).toString()}`);
  }

  const [organization, integrations] = await Promise.all([
    getOrganization(session.dealership.id),
    getOrganizationIntegrations(session.dealership.id),
  ]);
  if (!organization) {
    return (
      <Panel title="Perfil">
        <div className="p-4">
          <Notice tone="warn">No pudimos cargar los datos de tu automotora.</Notice>
        </div>
      </Panel>
    );
  }

  return (
    <>
      <PageHeader title="Perfil de la automotora" subtitle="Logo y datos de la empresa." />

      {organization.storefront && (
        <div className="mb-4">
          <StorefrontShare organizationId={organization.id} storefront={organization.storefront} />
        </div>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className="space-y-4">
          <Panel title="Identidad visual" subtitle="Marca que aparece en los documentos operativos">
            <div className="p-4">
              <OrganizationLogoUpload organization={organization} />
            </div>
          </Panel>
          <Panel title="Datos de la empresa" subtitle="Se usan en contratos y documentos">
            <div className="p-4">
              <OrganizationForm organization={organization} />
            </div>
          </Panel>
        </div>

        <Panel title="Integraciones" subtitle="Se configuran en el menú Configuración">
          <ul className="divide-y divide-[var(--border)]">
            <li className="flex items-center gap-3 px-4 py-3">
              <CheckCircle2 className="h-4 w-4 text-green-600" />
              <div className="flex-1">
                <p className="text-sm font-medium">Marketplace Finmotor</p>
                <p className="text-xs text-[var(--muted-foreground)]">Tu stock siempre está publicado en finmotor.cl.</p>
              </div>
            </li>
            {integrations.map((integration) => (
              <li key={integration.key} className="flex items-center gap-3 px-4 py-3">
                {!integration.enabled ? (
                  <Lock className="h-4 w-4 text-[var(--muted-foreground)]" />
                ) : integration.connected ? (
                  <CheckCircle2 className="h-4 w-4 text-green-600" />
                ) : (
                  <Circle className="h-4 w-4 text-[var(--muted-foreground)]" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    {integration.label}
                    {integration.enabled && integration.environment === "sandbox" && (
                      <span className="rounded bg-amber-100 px-1.5 py-px text-[10px] font-semibold uppercase text-amber-800">Sandbox</span>
                    )}
                  </p>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    {!integration.enabled
                      ? "No habilitada para tu automotora. Pídela a Finmotor."
                      : integration.connected
                        ? `Conectada${integration.detail ? ` · ${integration.detail}` : ""}`
                        : "Habilitada: falta conectar tus credenciales."}
                  </p>
                </div>
                <Link
                  href={`/configuracion?tab=${integration.key}`}
                  className="shrink-0 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-1.5 text-xs"
                >
                  {!integration.enabled ? "Ver" : integration.connected ? "Configurar" : "Conectar"}
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}

export const dynamic = "force-dynamic";
