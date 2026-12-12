import { redirect } from "next/navigation";

import { canManageTeam, requireCrmSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/primitives";
import { ContractClausesEditor } from "@/components/contracts/contract-clauses-editor";

/**
 * Contratos de la automotora: textos y condiciones de consignación, compra, permuta,
 * compraventa, nota de venta y carta de responsabilidad. Lo ve administración (admin y
 * supervisor); guardar lo decide el backend (solo administrador).
 */
export default async function ContractsPage({ searchParams }: { searchParams: Promise<{ doc?: string }> }) {
  const session = await requireCrmSession();
  if (!canManageTeam(session.role)) redirect("/");
  const { doc } = await searchParams;

  return (
    <>
      <PageHeader
        title="Contratos"
        subtitle="Personaliza los textos y condiciones de tus contratos y documentos de venta."
      />
      <ContractClausesEditor selected={doc} />
    </>
  );
}

export const dynamic = "force-dynamic";
