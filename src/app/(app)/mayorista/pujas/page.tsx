import Link from "next/link";

import { PageHeader } from "@/components/ui/primitives";
import { AutoRefresh } from "@/components/wholesale/auto-refresh";
import { MarketCard } from "@/components/wholesale/market/market-card";
import { BackendError, backendJson } from "@/lib/api/client";
import { canManageTeam } from "@/lib/auth/roles";
import { requireCrmSession } from "@/lib/auth/session";
import type { WholesaleListing } from "@/lib/wholesale";

type Group = "action" | "leading" | "won" | "closed";

/** Dónde va cada subasta. Una participación de una convocatoria anterior ya no compite. */
function groupOf(item: WholesaleListing): Group {
  const auction = item.auction;
  if (auction?.status === "open" && item.myParticipation) return auction.isLeading ? "leading" : "action";
  if (auction && ["awarded", "completed"].includes(auction.status) && auction.isLeading) return "won";
  return "closed";
}

const GROUPS: { key: Group; title: string; hint: string }[] = [
  { key: "action", title: "Te superaron", hint: "Todavía puedes volver a liderar." },
  { key: "leading", title: "Vas ganando", hint: "Tu puja es la más alta por ahora." },
  { key: "won", title: "Ganadas", hint: "Coordina el pago y confirma la recepción." },
  { key: "closed", title: "Finalizadas", hint: "Subastas que no se adjudicaron a tu automotora." },
];

export default async function MyBidsPage() {
  const session = await requireCrmSession();
  const canBuy = canManageTeam(session.role);
  let items: WholesaleListing[] = [];
  let needsDealership = false;
  try {
    ({ items } = await backendJson<{ items: WholesaleListing[] }>("/wholesale/market/bids"));
  } catch (error) {
    // Un superadmin sin automotora propia no tiene pujas: se explica en vez de romper la página.
    if (!(error instanceof BackendError) || error.message !== "dealership_required") throw error;
    needsDealership = true;
  }
  const grouped = GROUPS
    .map((group) => ({ ...group, items: items.filter((item) => groupOf(item) === group.key) }))
    .filter((group) => group.items.length > 0);
  const hasLive = items.some((item) => item.auction?.status === "open");

  return (
    <>
      <Link href="/mayorista" className="mb-2 inline-block text-xs text-[var(--muted-foreground)] underline">← Catálogo de subastas</Link>
      <PageHeader title="Mis pujas" subtitle="Lo que requiere tu atención primero, hasta las últimas 200 subastas de tu automotora." />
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
      <div className="space-y-8">
        {grouped.map((group) => (
          <section key={group.key} aria-labelledby={`pujas-${group.key}`}>
            <div className="mb-3 flex flex-wrap items-baseline gap-x-2">
              <h2 id={`pujas-${group.key}`} className="text-base font-bold" style={{ color: "var(--fm-teal-600)" }}>
                {group.title} <span className="fm-num font-medium text-[var(--muted-foreground)]">({group.items.length})</span>
              </h2>
              <p className="text-xs text-[var(--muted-foreground)]">{group.hint}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {group.items.map((item) => <MarketCard key={item.id} item={item} canBuy={canBuy} />)}
            </div>
          </section>
        ))}
      </div>
      {hasLive && <AutoRefresh seconds={15} />}
    </>
  );
}
