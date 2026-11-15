import { redirect } from "next/navigation";

import { canManageTeam, requireCrmSession } from "@/lib/auth/session";
import { getOrganization } from "@/lib/data/crm";
import { Notice, PageHeader, Panel } from "@/components/ui/primitives";
import { OrganizationForm } from "@/components/organization/organization-form";
import Link from "next/link";
import { OrganizationLogoUpload } from "@/components/organization/organization-logo-upload";

/**
 * Perfil de la automotora: los datos de la empresa y los canales donde publica.
 *
 * Los datos no son decorativos: alimentan el contrato de consignación (razón social, RUT,
 * representante legal, comisión por defecto). Hasta ahora no había forma de editarlos.
 */
export default async function ProfilePage({ searchParams }: {
  searchParams: Promise<{ metaGrant?: string; metaError?: string }>;
}) {
  const query = await searchParams;
  const session = await requireCrmSession();
  if (!canManageTeam(session.role)) redirect("/");
  // Enlaces viejos del OAuth de Meta: la conexión se termina en Canales.
  if (query.metaGrant || query.metaError) {
    redirect(`/canales?${new URLSearchParams(Object.entries(query).filter(([, v]) => v) as [string, string][]).toString()}`);
  }

  const organization = await getOrganization(session.dealership.id);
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
      <PageHeader
        title="Perfil de la automotora"
        subtitle="Datos de la empresa y canales donde publicas tu stock."
      />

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

        <Panel title="Canales e integraciones" subtitle="WhatsApp, redes sociales y portales">
          <div className="space-y-2 p-4 text-sm">
            <p className="text-[var(--muted-foreground)]">
              WhatsApp, Facebook e Instagram, Chileautos, MercadoLibre y tu sitio web ahora se
              administran en su propia sección, con prueba de conexión.
            </p>
            <Link href="/canales" className="inline-flex text-sm font-medium text-[var(--primary)] hover:underline">
              Ir a Canales →
            </Link>
          </div>
        </Panel>
      </div>
    </>
  );
}

export const dynamic = "force-dynamic";
