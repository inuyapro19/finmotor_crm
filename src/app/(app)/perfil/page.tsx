import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, Circle, Lock } from "lucide-react";

import { canManageTeam, requireCrmSession } from "@/lib/auth/session";
import { getListingInterest, getOrganization, getOrganizationIntegrations } from "@/lib/data/crm";
import { fmtDate, fmtNumber } from "@/lib/format";
import { Notice, PageHeader, Panel, StatCard } from "@/components/ui/primitives";
import { ListingInterestTable } from "@/components/organization/listing-interest-table";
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
  searchParams: Promise<{ tab?: string; metaGrant?: string; metaError?: string; dias?: string }>;
}) {
  const query = await searchParams;
  const session = await requireCrmSession();
  if (!canManageTeam(session.role)) redirect("/");
  // Enlaces viejos (pestañas de integración u OAuth de Meta): se terminan en Configuración.
  if (query.tab || query.metaGrant || query.metaError) {
    const forward = Object.entries(query).filter(([key, v]) => v && key !== "dias") as [string, string][];
    redirect(`/configuracion?${new URLSearchParams(forward).toString()}`);
  }
  const days = PERIODS.includes(Number(query.dias)) ? Number(query.dias) : 30;

  const [organization, integrations, interest] = await Promise.all([
    getOrganization(session.dealership.id),
    getOrganizationIntegrations(session.dealership.id),
    getListingInterest(session.dealership.id, days),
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

      {interest && <ListingInterestSection interest={interest} />}
    </>
  );
}

const PERIODS = [7, 30, 90];

function percentOf(part: number, total: number) {
  return total ? `${Math.round((part / total) * 100)}%` : "0%";
}

/** Interés que genera cada auto en finmotor.cl: el mismo cálculo que ve Finmotor en su
 *  reporte de red, pero con el stock completo de esta automotora. */
function ListingInterestSection({ interest }: { interest: NonNullable<Awaited<ReturnType<typeof getListingInterest>>> }) {
  const { totals } = interest;
  return (
    <section id="interes" className="mt-6 scroll-mt-4">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Interés por auto</h2>
          <p className="text-xs text-[var(--muted-foreground)]">
            Clics en la ficha, WhatsApp, favoritos, leads, test drives y ofertas de cada auto en finmotor.cl · últimos {interest.days} días
          </p>
        </div>
        <div className="flex gap-1">
          {PERIODS.map((period) => (
            <Link
              key={period}
              href={`/perfil?dias=${period}#interes`}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium ${period === interest.days ? "border-[var(--primary)] bg-[var(--primary)] text-white" : "border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}
            >
              {period} días
            </Link>
          ))}
        </div>
      </div>

      <p className="mb-3 text-[11px] text-[var(--muted-foreground)]">
        {interest.trackingSince
          ? `Los clics y WhatsApp se cuentan desde el ${fmtDate(interest.trackingSince)}; las visitas de tu propio equipo no suman.`
          : "Los clics y WhatsApp se empiezan a contar desde ahora."}{" "}
        Favoritos, leads, test drives y ofertas incluyen su historial.
      </p>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Autos en stock" value={fmtNumber(totals.listings)} hint={`${fmtNumber(totals.published)} publicados`} />
        <StatCard label="Clics en fichas" value={fmtNumber(totals.views)} hint={`${fmtNumber(totals.whatsapp)} a WhatsApp`} />
        <StatCard label="Favoritos" value={fmtNumber(totals.favorites)} hint="En el período" />
        <StatCard label="Leads" value={fmtNumber(totals.leads)} hint={`${percentOf(totals.leads, totals.views)} de los clics`} />
        <StatCard label="Test drives" value={fmtNumber(totals.testDrives)} hint={`${fmtNumber(totals.offers)} ofertas`} />
      </div>

      <Panel title="Todos tus autos" subtitle="Ordenados por interés; toca una columna para ordenar por ella">
        <ListingInterestTable vehicles={interest.vehicles} />
      </Panel>
    </section>
  );
}

export const dynamic = "force-dynamic";
