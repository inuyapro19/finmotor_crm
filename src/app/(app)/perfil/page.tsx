import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, Circle } from "lucide-react";

import { canManageTeam, requireCrmSession } from "@/lib/auth/session";
import { getOrganization, getOrganizationIntegrations, type OrganizationIntegration } from "@/lib/data/crm";
import { Notice, PageHeader, Panel } from "@/components/ui/primitives";
import { OrganizationForm } from "@/components/organization/organization-form";
import { ChannelList } from "@/components/organization/channel-list";
import { MetaChannel } from "@/components/organization/meta-channel";
import { WhatsAppChannel } from "@/components/organization/whatsapp-channel";
import { OrganizationLogoUpload } from "@/components/organization/organization-logo-upload";

/**
 * Perfil y configuración de la automotora: datos de la empresa y, en pestañas, cada
 * integración que el superadmin le habilitó (WhatsApp, Facebook e Instagram, Chileautos,
 * MercadoLibre, sitio web). La automotora pega aquí sus propias credenciales y prueba la
 * conexión. Las pestañas van por URL (?tab=) para que el OAuth de Meta vuelva a la suya.
 *
 * Los datos de la empresa no son decorativos: alimentan el contrato de consignación (razón
 * social, RUT, representante legal, comisión por defecto).
 */
type Tab = "empresa" | OrganizationIntegration["key"];

const TAB_TITLES: Record<OrganizationIntegration["key"], string> = {
  whatsapp: "WhatsApp",
  meta: "Facebook e Instagram",
  chileautos: "Chileautos",
  mercadolibre: "MercadoLibre",
  web_propia: "Sitio web",
};

export default async function ProfilePage({ searchParams }: {
  searchParams: Promise<{ tab?: string; metaGrant?: string; metaError?: string }>;
}) {
  const query = await searchParams;
  const session = await requireCrmSession();
  if (!canManageTeam(session.role)) redirect("/");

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

  const enabled = integrations.filter((i) => i.enabled);
  // La vuelta del OAuth de Meta trae metaGrant/metaError: abre directo esa pestaña.
  const requested = (query.metaGrant || query.metaError ? "meta" : query.tab) as Tab | undefined;
  const tab: Tab = requested && enabled.some((i) => i.key === requested) ? requested : "empresa";
  const href = (key: Tab) => (key === "empresa" ? "/perfil" : `/perfil?tab=${key}`);
  const current = enabled.find((i) => i.key === tab);

  return (
    <>
      <PageHeader
        title="Perfil y configuración"
        subtitle="Datos de tu automotora y las integraciones que tienes habilitadas."
      />

      <nav className="mb-4 flex flex-wrap gap-1.5 border-b border-[var(--border)] pb-2" aria-label="Secciones del perfil">
        <TabLink href={href("empresa")} active={tab === "empresa"}>Empresa</TabLink>
        {enabled.map((integration) => (
          <TabLink key={integration.key} href={href(integration.key)} active={tab === integration.key}>
            {integration.connected ? (
              <CheckCircle2 className={`h-3.5 w-3.5 ${integration.lastTestOk === false ? "text-amber-600" : "text-green-600"}`} />
            ) : (
              <Circle className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
            )}
            {TAB_TITLES[integration.key]}
            {integration.environment === "sandbox" && (
              <span className="rounded bg-amber-100 px-1.5 py-px text-[10px] font-semibold uppercase text-amber-800">Sandbox</span>
            )}
          </TabLink>
        ))}
      </nav>

      {tab === "empresa" && (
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

          <Panel title="Integraciones" subtitle="Habilitadas por Finmotor para tu automotora">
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
                  {integration.enabled && integration.connected ? (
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
                  {integration.enabled && (
                    <Link href={href(integration.key)} className="shrink-0 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-1.5 text-xs">
                      {integration.connected ? "Configurar" : "Conectar"}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      )}

      {current && <ModeNotice integration={current} />}

      {tab === "whatsapp" && (
        <Panel title="WhatsApp Business" subtitle="El número de tu automotora: conversaciones y leads de tus clientes">
          <WhatsAppChannel />
        </Panel>
      )}

      {tab === "meta" && (
        <Panel title="Facebook e Instagram" subtitle="Publicaciones en tu página y leads de formularios de Meta Ads">
          <ul>
            <MetaChannel grantId={query.metaGrant} oauthError={Boolean(query.metaError)} />
          </ul>
        </Panel>
      )}

      {(tab === "chileautos" || tab === "mercadolibre" || tab === "web_propia") && (
        <Panel title={TAB_TITLES[tab]} subtitle="Publicación de tu stock">
          <ChannelList organizationId={organization.id} channels={organization.channels} only={tab} />
        </Panel>
      )}
    </>
  );
}

function ModeNotice({ integration }: { integration: OrganizationIntegration }) {
  if (integration.environment === "sandbox") {
    return (
      <div className="mb-4 rounded-[var(--radius-md)] border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
        <p className="font-semibold">Modo sandbox: estás probando, nada de esto llega a clientes reales.</p>
        <p className="mt-0.5 text-xs">{integration.sandboxBehavior}</p>
        <p className="mt-1 text-xs">Cuando todo funcione, pide a Finmotor pasar {integration.label} a producción.</p>
      </div>
    );
  }
  return (
    <div className="mb-4 rounded-[var(--radius-md)] border border-green-200 bg-green-50 px-4 py-2.5 text-xs text-green-900" role="status">
      <span className="font-semibold">Modo producción:</span> {integration.label} opera en vivo con tus clientes.
    </div>
  );
}

function TabLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex items-center gap-1.5 rounded-[var(--radius-md)] px-3 py-1.5 text-sm transition-colors ${
        active ? "bg-[var(--primary)] font-medium text-white" : "text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
      }`}
    >
      {children}
    </Link>
  );
}

export const dynamic = "force-dynamic";
