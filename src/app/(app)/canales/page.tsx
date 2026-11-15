import { redirect } from "next/navigation";

import { canManageTeam, requireCrmSession } from "@/lib/auth/session";
import { getOrganization } from "@/lib/data/crm";
import { Notice, PageHeader, Panel } from "@/components/ui/primitives";
import { ChannelList } from "@/components/organization/channel-list";
import { MetaChannel } from "@/components/organization/meta-channel";
import { WhatsAppChannel } from "@/components/organization/whatsapp-channel";

/**
 * Canales e integraciones de la automotora: mensajería (WhatsApp), redes sociales (Facebook e
 * Instagram vía Meta) y portales donde se publica el stock. Cada uno con su prueba de conexión.
 */
export default async function ChannelsPage({ searchParams }: {
  searchParams: Promise<{ metaGrant?: string; metaError?: string }>;
}) {
  const query = await searchParams;
  const session = await requireCrmSession();
  if (!canManageTeam(session.role)) redirect("/");

  const organization = await getOrganization(session.dealership.id);
  if (!organization) {
    return (
      <Panel title="Canales">
        <div className="p-4">
          <Notice tone="warn">No pudimos cargar los datos de tu automotora.</Notice>
        </div>
      </Panel>
    );
  }

  return (
    <>
      <PageHeader
        title="Canales e integraciones"
        subtitle="Dónde conversas con tus clientes y dónde se publica tu stock. Prueba cada conexión antes de usarla."
      />

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className="space-y-4">
          <Panel title="Mensajería" subtitle="WhatsApp de tu automotora">
            <WhatsAppChannel />
          </Panel>

          <Panel title="Redes sociales" subtitle="Facebook e Instagram (Meta)">
            <ul>
              <MetaChannel grantId={query.metaGrant} oauthError={Boolean(query.metaError)} />
            </ul>
          </Panel>
        </div>

        <Panel title="Portales y sitio web" subtitle="Dónde se muestra tu stock">
          <ChannelList organizationId={organization.id} channels={organization.channels} exclude={["meta"]} />
        </Panel>
      </div>
    </>
  );
}

export const dynamic = "force-dynamic";
