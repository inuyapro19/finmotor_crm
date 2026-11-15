import Link from "next/link";

import { PageHeader } from "@/components/ui/primitives";
import { MarketCard } from "@/components/wholesale/market/market-card";
import { BackendError, backendJson } from "@/lib/api/client";
import { canManageTeam } from "@/lib/auth/roles";
import { requireCrmSession } from "@/lib/auth/session";
import type { WholesaleListing } from "@/lib/wholesale";

export default async function MyBidsPage() {
  const session = await requireCrmSession();
  let items: WholesaleListing[] = [];
  let needsDealership = false;
  try {
    ({ items } = await backendJson<{ items: WholesaleListing[] }>("/wholesale/market/bids"));
  } catch (error) {
    // Un superadmin sin automotora propia no tiene pujas: se explica en vez de romper la página.
    if (!(error instanceof BackendError) || error.message !== "dealership_required") throw error;
    needsDealership = true;
  }
  return (
    <>
      <Link href="/mayorista" className="mb-2 inline-block text-xs text-[var(--muted-foreground)] underline">← Marketplace proveedores</Link>
      <PageHeader title="Mis pujas"
        subtitle="Últimas 200 subastas en las que participó tu automotora. Abre una ficha para revisar el resultado y, si ganaste, confirmar la recepción." />
      {needsDealership && <p className="text-sm text-[var(--muted-foreground)]">Las pujas son de una automotora. Tu usuario no pertenece a ninguna, así que no tiene pujas propias.</p>}
      {!needsDealership && !items.length && (
        <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-[var(--muted-foreground)]">
          <p>Todavía no tienes pujas registradas.</p>
          <Link href="/mayorista" className="mt-3 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-white"
            style={{ background: "var(--fm-teal-600)" }}>
            Ver subastas abiertas
          </Link>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.map((item) => <MarketCard key={item.id} item={item} canBuy={canManageTeam(session.role)} />)}</div>
    </>
  );
}
