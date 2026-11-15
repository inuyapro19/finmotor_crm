import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, Circle, Lock } from "lucide-react";

import { canManageTeam, requireCrmSession } from "@/lib/auth/session";
import { getOrganization, getOrganizationIntegrations, type OrganizationIntegration } from "@/lib/data/crm";
import { Notice, PageHeader, Panel } from "@/components/ui/primitives";
import { ChannelList } from "@/components/organization/channel-list";
import { MetaChannel } from "@/components/organization/meta-channel";
import { WhatsAppChannel } from "@/components/organization/whatsapp-channel";

/**
 * Configuración de la automotora: sus integraciones, una pestaña cada una (WhatsApp, Facebook
 * e Instagram, Chileautos, MercadoLibre, Sitio web). Aquí se pegan las API keys y se prueba la
 * conexión. El superadmin decide cuáles están habilitadas y en qué modo (sandbox/producción);
 * las no habilitadas se ven, pero bloqueadas. Pestañas por URL (?tab=) para que el OAuth de
 * Meta vuelva a la suya.
 */
type Key = OrganizationIntegration["key"];

const TAB_TITLES: Record<Key, string> = {
  whatsapp: "WhatsApp",
  meta: "Facebook e Instagram",
  chileautos: "Chileautos",
  mercadolibre: "MercadoLibre",
  web_propia: "Sitio web",
};

export default async function SettingsPage({ searchParams }: {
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
      <Panel title="Configuración">
        <div className="p-4">
          <Notice tone="warn">No pudimos cargar los datos de tu automotora.</Notice>
        </div>
      </Panel>
    );
  }

  // La vuelta del OAuth de Meta trae metaGrant/metaError: abre directo esa pestaña.
  const requested = (query.metaGrant || query.metaError ? "meta" : query.tab) as Key | undefined;
  const fallback = integrations.find((i) => i.enabled)?.key ?? integrations[0]?.key ?? "whatsapp";
  const tab: Key = requested && integrations.some((i) => i.key === requested) ? requested : fallback;
  const current = integrations.find((i) => i.key === tab);

  return (
    <>
      <PageHeader
        title="Configuración"
        subtitle="Integraciones de tu automotora: conecta tus cuentas, pega tus API keys y prueba la conexión."
      />

      <nav className="mb-4 flex flex-wrap gap-1.5 border-b border-[var(--border)] pb-2" aria-label="Integraciones">
        {integrations.map((integration) => (
          <Link
            key={integration.key}
            href={`/configuracion?tab=${integration.key}`}
            aria-current={tab === integration.key ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 rounded-[var(--radius-md)] px-3 py-1.5 text-sm transition-colors ${
              tab === integration.key
                ? "bg-[var(--primary)] font-medium text-white"
                : "text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
            }`}
          >
            {!integration.enabled ? (
              <Lock className="h-3.5 w-3.5" />
            ) : integration.connected ? (
              <CheckCircle2 className={`h-3.5 w-3.5 ${integration.lastTestOk === false ? "text-amber-500" : "text-green-500"}`} />
            ) : (
              <Circle className="h-3.5 w-3.5" />
            )}
            {TAB_TITLES[integration.key]}
            {integration.enabled && integration.environment === "sandbox" && (
              <span className="rounded bg-amber-100 px-1.5 py-px text-[10px] font-semibold uppercase text-amber-800">Sandbox</span>
            )}
          </Link>
        ))}
      </nav>

      {current && !current.enabled && (
        <Panel title={current.label} subtitle={current.description}>
          <div className="flex items-start gap-3 p-4">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--muted-foreground)]" />
            <div className="text-sm">
              <p className="font-medium">Esta integración no está habilitada para tu automotora.</p>
              <p className="mt-1 text-[var(--muted-foreground)]">
                Pídela a Finmotor. Cuando la habiliten, aquí mismo pegarás tus credenciales y podrás probar la conexión.
              </p>
            </div>
          </div>
        </Panel>
      )}

      {current?.enabled && (
        <>
          <ModeNotice integration={current} />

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

export const dynamic = "force-dynamic";
