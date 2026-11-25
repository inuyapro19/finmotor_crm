import Link from "next/link";
import { redirect } from "next/navigation";

import { canManageTeam, requireCrmSession } from "@/lib/auth/session";
import { getListingInterest } from "@/lib/data/crm";
import { fmtDate, fmtNumber } from "@/lib/format";
import { Notice, PageHeader, Panel, StatCard } from "@/components/ui/primitives";
import { ListingInterestTable } from "@/components/organization/listing-interest-table";

/**
 * Publicación vehículos: interés que genera cada auto del stock en finmotor.cl (clics en la
 * ficha, WhatsApp, favoritos, leads, test drives y ofertas). Mismo cálculo que el reporte de
 * red del backoffice, con el stock completo de esta automotora. Solo dueño, administrador o
 * supervisor: el backend responde 403 al agente.
 */
export default async function ListingInterestPage({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const query = await searchParams;
  const session = await requireCrmSession();
  if (!canManageTeam(session.role)) redirect("/");
  const days = PERIODS.includes(Number(query.dias)) ? Number(query.dias) : 30;
  const interest = await getListingInterest(session.dealership.id, days);

  if (!interest) {
    return (
      <>
        <PageHeader title="Publicación vehículos" subtitle="Interés por auto en finmotor.cl." />
        <Notice tone="warn">No pudimos cargar las estadísticas de tus publicaciones.</Notice>
      </>
    );
  }
  const { totals } = interest;

  return (
    <>
      <PageHeader
        title="Publicación vehículos"
        subtitle={`Interés de cada auto en finmotor.cl · últimos ${interest.days} días`}
        action={<div className="flex gap-1">
          {PERIODS.map((period) => (
            <Link
              key={period}
              href={`/publicacion-vehiculos?dias=${period}`}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium ${period === interest.days ? "border-[var(--primary)] bg-[var(--primary)] text-white" : "border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}
            >
              {period} días
            </Link>
          ))}
        </div>}
      />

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
    </>
  );
}

const PERIODS = [7, 30, 90];

function percentOf(part: number, total: number) {
  return total ? `${Math.round((part / total) * 100)}%` : "0%";
}

export const dynamic = "force-dynamic";
