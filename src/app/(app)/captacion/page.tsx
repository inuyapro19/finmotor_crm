import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  CircleDollarSign,
  ClipboardCheck,
  Clock3,
  FileText,
  Gauge,
  Handshake,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  ShoppingCart,
  Warehouse,
  X,
  Car,
} from "lucide-react";

import { ScrollSyncedTable } from "@/components/stock/scroll-synced-table";
import { EmptyState, Notice, PageHeader, Panel, Pill, type PillVariant } from "@/components/ui/primitives";
import { backendJson } from "@/lib/api/client";
import { canWrite, requireCrmSession } from "@/lib/auth/session";
import { commissionLabel } from "@/lib/commission";
import { fmtCLP, fmtDate, fmtNumber, fmtPlate, toDialable } from "@/lib/format";
import { SOURCING_CHANNELS, SOURCING_KINDS, SOURCING_STAGES, stageLabel, type SourcingOpportunity } from "@/lib/sourcing";

const PAGE_SIZE = 50;
const FETCH_SIZE = 100;
/** Tope de seguridad: 5.000 captaciones. Si se alcanza, la pantalla lo avisa. */
const MAX_FETCH_PAGES = 50;
const STALE_DAYS = 7;
const DAY_MS = 86_400_000;

const STAGE_ORDER = ["contact", "evaluation", "appraisal", "negotiation", "accepted", "received", "cancelled"] as const;
const IN_PROGRESS = new Set<string>(["contact", "evaluation", "appraisal", "negotiation"]);
const OPEN = new Set<string>([...IN_PROGRESS, "accepted"]);

const SORT_LABEL = {
  createdAt: "Fecha de captación",
  updatedAt: "Última actualización",
  ownerName: "Propietario",
  plate: "Patente",
  brand: "Marca",
  model: "Modelo",
  year: "Año",
  mileage: "Kilometraje",
  value: "Valor",
  stage: "Etapa",
  days: "Días en gestión",
} as const;
type SourcingSort = keyof typeof SORT_LABEL;
type SortDirection = "asc" | "desc";
const SORT_VALUES = Object.keys(SORT_LABEL) as SourcingSort[];

const GRID_HEAD = "whitespace-nowrap border-b border-r border-[#203568] bg-[var(--fm-navy)] px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-white";
const GRID_CELL = "whitespace-nowrap border-b border-r border-[var(--border)] px-3 py-2.5 align-middle";
const FIELD_CLASS = "h-10 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-sm outline-none transition focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/10";
const ACTION_CLASS = "inline-flex rounded-md border border-[var(--border)] bg-white p-2 hover:border-[var(--primary)]";

type SourcingSearchParams = {
  q?: string;
  stage?: string;
  kind?: string;
  channel?: string;
  view?: string;
  lead?: string;
  sort?: string;
  direction?: string;
  page?: string;
};

/** El backend pagina sin agregados: los KPIs deben contar todas las captaciones, no una página. */
async function fetchAllSourcing(lead?: string) {
  const items: SourcingOpportunity[] = [];
  let total = 0;
  for (let page = 1; page <= MAX_FETCH_PAGES; page += 1) {
    const params = new URLSearchParams({ page: String(page), limit: String(FETCH_SIZE) });
    if (lead) params.set("relatedLeadId", lead);
    const data = await backendJson<{ items: SourcingOpportunity[]; total: number }>(`/backoffice/sourcing?${params}`);
    total = data.total;
    items.push(...data.items);
    if (!data.items.length || items.length >= total) break;
  }
  return { items, total, truncated: items.length < total };
}

function agreedValue(item: SourcingOpportunity): number | null {
  const { details, kind } = item;
  const value = kind === "purchase" ? details.purchasePrice : kind === "trade_in" ? details.tradeInValue : details.minPrice;
  return value ?? null;
}

function agreedLabel(item: SourcingOpportunity) {
  if (item.kind === "purchase") return "Precio de compra";
  if (item.kind === "trade_in") return "Valor de recepción";
  return "Mínimo autorizado";
}

function referenceValue(item: SourcingOpportunity) {
  return agreedValue(item) ?? item.details.requestedPrice ?? null;
}

function daysSince(value: string, until = Date.now()) {
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : Math.max(0, Math.floor((until - time) / DAY_MS));
}

/** En las cerradas el contador se detiene en su último movimiento. */
function daysInProcess(item: SourcingOpportunity) {
  const end = OPEN.has(item.stage) ? Date.now() : new Date(item.updatedAt).getTime();
  return daysSince(item.createdAt, end);
}

function isStale(item: SourcingOpportunity) {
  return OPEN.has(item.stage) && daysSince(item.updatedAt) > STALE_DAYS;
}

function stageVariant(stage: string): PillVariant {
  if (stage === "received") return "success";
  if (stage === "accepted") return "info";
  if (stage === "appraisal" || stage === "negotiation") return "warn";
  if (stage === "cancelled") return "danger";
  return "neutral";
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function matches(item: SourcingOpportunity, filters: SourcingSearchParams) {
  if (filters.stage && item.stage !== filters.stage) return false;
  if (filters.kind && item.kind !== filters.kind) return false;
  if (filters.channel && item.channel !== filters.channel) return false;
  if (filters.view === "active" && !IN_PROGRESS.has(item.stage)) return false;
  if (filters.view === "stale" && !isStale(item)) return false;
  const query = normalize(filters.q?.trim() ?? "");
  if (!query) return true;
  const { ownerName, ownerPhone, ownerRut, plate, brand, model, year } = item.details;
  return normalize([ownerName, ownerPhone, ownerRut, plate, brand, model, year].filter(Boolean).join(" ")).includes(query);
}

function sortValue(item: SourcingOpportunity, sort: SourcingSort): string | number | null {
  switch (sort) {
    case "createdAt": return new Date(item.createdAt).getTime();
    case "updatedAt": return new Date(item.updatedAt).getTime();
    case "ownerName": return item.details.ownerName ? normalize(item.details.ownerName) : null;
    case "plate": return item.details.plate ?? null;
    case "brand": return item.details.brand ? normalize(item.details.brand) : null;
    case "model": return item.details.model ? normalize(item.details.model) : null;
    case "year": return item.details.year ?? null;
    case "mileage": return item.details.mileage ?? null;
    case "value": return referenceValue(item);
    case "stage": return STAGE_ORDER.indexOf(item.stage);
    case "days": return daysInProcess(item);
  }
}

/** Los datos faltantes quedan siempre al final, sea cual sea la dirección. */
function sortItems(items: SourcingOpportunity[], sort: SourcingSort, direction: SortDirection) {
  const factor = direction === "asc" ? 1 : -1;
  return [...items].sort((a, b) => {
    const left = sortValue(a, sort);
    const right = sortValue(b, sort);
    if (left === null && right === null) return 0;
    if (left === null) return 1;
    if (right === null) return -1;
    if (typeof left === "number" && typeof right === "number") return (left - right) * factor;
    return String(left).localeCompare(String(right), "es") * factor;
  });
}

function queryHref(params: SourcingSearchParams, changes: Record<string, string | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key !== "page" && value) query.set(key, value);
  }
  for (const [key, value] of Object.entries(changes)) {
    if (value) query.set(key, value);
    else query.delete(key);
  }
  const result = query.toString();
  return `/captacion${result ? `?${result}` : ""}`;
}

function SummaryCard({ icon, label, value, detail, alert = false }: { icon: React.ReactNode; label: string; value: string | number; detail: string; alert?: boolean }) {
  return (
    <div className={`min-w-0 rounded-xl border bg-white p-3.5 shadow-[0_1px_2px_rgba(7,29,86,0.03)] ${alert ? "border-amber-300" : "border-[var(--border)]"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-medium uppercase tracking-wide text-[var(--muted-foreground)]">{label}</p>
          <p className="mt-1 truncate text-xl font-semibold tabular-nums tracking-tight sm:text-2xl">{value}</p>
        </div>
        <span className={`rounded-lg p-2 ${alert ? "bg-amber-100 text-amber-700" : "bg-[#eef1f8] text-[var(--fm-navy)]"}`}>{icon}</span>
      </div>
      <p className="mt-2 truncate text-[11px] text-[var(--muted-foreground)]" title={detail}>{detail}</p>
    </div>
  );
}

function SortableHead({ column, label, sort, direction, filters, className = "" }: { column: SourcingSort; label: string; sort: SourcingSort; direction: SortDirection; filters: SourcingSearchParams; className?: string }) {
  const active = sort === column;
  const nextDirection: SortDirection = active && direction === "asc" ? "desc" : "asc";
  return (
    <th className={`${GRID_HEAD} ${className}`}>
      <Link href={queryHref(filters, { sort: column, direction: nextDirection })} className="flex items-center gap-1.5 hover:text-[var(--fm-lime)]">
        {label}{active ? direction === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" /> : null}
      </Link>
    </th>
  );
}

function QuickFilter({ href, active, alert = false, children }: { href: string; active: boolean; alert?: boolean; children: React.ReactNode }) {
  const activeClass = alert ? "bg-amber-100 text-amber-800" : "bg-[var(--fm-navy)] text-white";
  return <Link href={href} className={`rounded-md px-2.5 py-1.5 font-medium ${active ? activeClass : "bg-[var(--muted)] text-[var(--muted-foreground)]"}`}>{children}</Link>;
}

function SelectFilter({ name, label, value, allLabel, options }: { name: string; label: string; value?: string; allLabel: string; options: Record<string, string> }) {
  return (
    <label className="block min-w-0 text-xs font-medium text-[var(--muted-foreground)]">
      <span className="mb-1.5 block">{label}</span>
      <select name={name} defaultValue={value ?? ""} className={`${FIELD_CLASS} font-normal text-[var(--foreground)]`}>
        <option value="">{allLabel}</option>
        {Object.entries(options).map(([key, optionLabel]) => <option key={key} value={key}>{optionLabel}</option>)}
      </select>
    </label>
  );
}

export default async function SourcingPage({ searchParams }: { searchParams: Promise<SourcingSearchParams> }) {
  const rawFilters = await searchParams;
  // Una etapa explícita manda sobre la vista rápida: combinarlas podría dejar la tabla vacía.
  const filters = rawFilters.stage ? { ...rawFilters, view: undefined } : rawFilters;
  const session = await requireCrmSession();
  const canEdit = canWrite(session.role);
  const sort = SORT_VALUES.includes(filters.sort as SourcingSort) ? filters.sort as SourcingSort : "createdAt";
  const direction: SortDirection = filters.direction === "asc" ? "asc" : "desc";
  const navigationFilters = { ...filters, sort, direction };
  const baseHref = filters.lead ? `/captacion?lead=${encodeURIComponent(filters.lead)}` : "/captacion";
  const newHref = `/captacion/nueva${filters.lead ? `?lead=${encodeURIComponent(filters.lead)}` : ""}`;

  const { items: allItems, total, truncated } = await fetchAllSourcing(filters.lead);

  const inProgress = allItems.filter((item) => IN_PROGRESS.has(item.stage));
  const accepted = allItems.filter((item) => item.stage === "accepted");
  const received = allItems.filter((item) => item.stage === "received");
  const cancelledCount = allItems.filter((item) => item.stage === "cancelled").length;
  const staleCount = allItems.filter(isStale).length;
  const openValue = [...inProgress, ...accepted].reduce((sum, item) => sum + (referenceValue(item) ?? 0), 0);
  const acceptedValue = accepted.reduce((sum, item) => sum + (agreedValue(item) ?? 0), 0);
  const closedCount = received.length + cancelledCount;
  const closeRate = closedCount ? Math.round((received.length / closedCount) * 100) : null;
  const negotiationCount = inProgress.filter((item) => item.stage === "negotiation").length;

  const filtered = sortItems(allItems.filter((item) => matches(item, filters)), sort, direction);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.max(1, Number(filters.page) || 1);
  if (page > totalPages) redirect(queryHref(navigationFilters, { page: String(totalPages) }));
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pageValue = pageItems.reduce((sum, item) => sum + (referenceValue(item) ?? 0), 0);
  const filterCount = [filters.q?.trim(), filters.stage, filters.kind, filters.channel, filters.view].filter(Boolean).length;
  const noQuickFilter = !filters.stage && !filters.view;

  return (
    <>
      <PageHeader
        title="Captación de vehículos"
        subtitle="Contacto → Evaluación → Tasación → Negociación → Acuerdo → Recepción"
        action={canEdit ? <Link href={newHref} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--primary)] px-3.5 text-sm font-semibold text-white transition hover:bg-[var(--fm-green-700)]"><Plus className="h-4 w-4" />Nueva captación</Link> : undefined}
      />

      {filters.lead && <p className="mb-3 text-sm">Captaciones de la venta seleccionada. <Link className="underline" href="/captacion">Ver todas</Link></p>}
      {truncated && <div className="mb-3"><Notice tone="warn">Se muestran las {fmtNumber(allItems.length)} captaciones más recientes de {fmtNumber(total)}. Los indicadores consideran solo esas.</Notice></div>}

      <div className="mb-4 grid grid-cols-2 gap-2.5 lg:grid-cols-5">
        <SummaryCard icon={<Handshake className="h-4 w-4" />} label="En gestión" value={inProgress.length} detail={`${negotiationCount} en negociación · ${total} en total`} />
        <SummaryCard icon={<CircleDollarSign className="h-4 w-4" />} label="Valor en gestión" value={fmtCLP(openValue)} detail="Valor acordado o esperado" />
        <SummaryCard icon={<Warehouse className="h-4 w-4" />} label="Por recibir" value={accepted.length} detail={`${fmtCLP(acceptedValue)} acordados`} />
        <SummaryCard icon={<CheckCircle2 className="h-4 w-4" />} label="Recibidas" value={received.length} detail={closeRate === null ? "Sin cierres todavía" : `${closeRate}% de cierre · ${cancelledCount} canceladas`} />
        <SummaryCard icon={<Clock3 className="h-4 w-4" />} label="Sin movimiento" value={staleCount} detail={staleCount ? `Abiertas hace más de ${STALE_DAYS} días` : "Todas al día"} alert={staleCount > 0} />
      </div>

      <Panel className="overflow-visible">
        <div className="flex flex-col gap-3 border-b border-[var(--border)] px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <div>
            <h2 className="text-sm font-semibold">Captaciones</h2>
            <p className="text-xs text-[var(--muted-foreground)]">{filtered.length} {filtered.length === 1 ? "captación encontrada" : "captaciones encontradas"}</p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            <QuickFilter href={queryHref(filters, { stage: undefined, view: undefined })} active={noQuickFilter}>Todo</QuickFilter>
            <QuickFilter href={queryHref(filters, { stage: undefined, view: "active" })} active={filters.view === "active" && !filters.stage}>En gestión</QuickFilter>
            <QuickFilter href={queryHref(filters, { stage: "accepted", view: undefined })} active={filters.stage === "accepted" && !filters.view}>Por recibir</QuickFilter>
            <QuickFilter href={queryHref(filters, { stage: "received", view: undefined })} active={filters.stage === "received" && !filters.view}>Recibidas</QuickFilter>
            <QuickFilter href={queryHref(filters, { stage: undefined, view: "stale" })} active={filters.view === "stale" && !filters.stage} alert>+{STALE_DAYS} días sin mover</QuickFilter>
          </div>
        </div>

        <form key={JSON.stringify(filters)} action="/captacion" className="border-b border-[var(--border)]">
          {filters.lead && <input type="hidden" name="lead" value={filters.lead} />}
          {filters.view && <input type="hidden" name="view" value={filters.view} />}
          <div className="flex flex-col gap-2 p-3 sm:p-4 xl:flex-row xl:items-center">
            <label className="relative min-w-0 flex-1 xl:max-w-lg">
              <span className="sr-only">Buscar captación</span>
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--muted-foreground)]" />
              <input name="q" defaultValue={filters.q} placeholder="Buscar propietario, RUT, teléfono, patente, marca o modelo" className="h-10 w-full rounded-lg border border-[var(--border)] bg-white pl-9 pr-3 text-sm outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/10" />
            </label>
            <span className="inline-flex h-10 items-center justify-center rounded-lg bg-[#eef1f8] px-3 text-xs font-semibold text-[var(--fm-navy)]">{filterCount ? `${filterCount} ${filterCount === 1 ? "filtro activo" : "filtros activos"}` : "Filtros visibles"}</span>
            <select name="sort" defaultValue={sort} aria-label="Ordenar captaciones" className="h-10 rounded-lg border border-[var(--border)] bg-white px-3 text-sm outline-none focus:border-[var(--primary)]">
              {Object.entries(SORT_LABEL).map(([value, label]) => <option key={value} value={value}>Ordenar por: {label}</option>)}
            </select>
            <select name="direction" defaultValue={direction} aria-label="Dirección del orden" className="h-10 rounded-lg border border-[var(--border)] bg-white px-3 text-sm outline-none focus:border-[var(--primary)]">
              <option value="desc">Mayor a menor</option>
              <option value="asc">Menor a mayor</option>
            </select>
            {(filterCount > 0 || sort !== "createdAt" || direction !== "desc") && <Link href={baseHref} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium text-[var(--muted-foreground)] hover:bg-[var(--muted)]"><X className="h-3.5 w-3.5" />Limpiar</Link>}
            <button className="h-10 rounded-lg bg-[var(--fm-navy)] px-5 text-sm font-semibold text-white transition hover:bg-[#102b70]">Aplicar</button>
          </div>
          <div className="grid gap-3 border-t border-[var(--border)] bg-[#f8f8f5] p-3 sm:grid-cols-3 sm:p-4">
            <SelectFilter name="stage" label="Etapa" value={filters.stage} allLabel="Todas las etapas" options={SOURCING_STAGES} />
            <SelectFilter name="kind" label="Modalidad" value={filters.kind} allLabel="Todas las modalidades" options={SOURCING_KINDS} />
            <SelectFilter name="channel" label="Canal" value={filters.channel} allLabel="Todos los canales" options={SOURCING_CHANNELS} />
          </div>
        </form>

        <ScrollSyncedTable
          maxHeightClass="max-h-[62vh]"
          footer={
            <div className="flex flex-col gap-3 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[var(--muted-foreground)]">
                <span className="inline-flex items-center gap-1.5"><Gauge className="h-3.5 w-3.5" />Mostrando <strong className="text-[var(--foreground)]">{pageItems.length}</strong> de {filtered.length}</span>
                <span>Valor en esta página: <strong className="text-[var(--foreground)]">{fmtCLP(pageValue)}</strong></span>
                <span>Página {page} de {totalPages}</span>
              </div>
              {totalPages > 1 && (
                <div className="flex gap-2">
                  {page > 1 && <Link href={queryHref(navigationFilters, { page: String(page - 1) })} className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-white px-3 py-2 font-medium"><ArrowLeft className="h-3.5 w-3.5" />Anterior</Link>}
                  {page < totalPages && <Link href={queryHref(navigationFilters, { page: String(page + 1) })} className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-white px-3 py-2 font-medium">Siguiente<ArrowRight className="h-3.5 w-3.5" /></Link>}
                </div>
              )}
            </div>
          }
        >
          <table className="min-w-[2340px] border-separate border-spacing-0 text-left text-xs">
            <thead className="sticky top-0 z-20">
              <tr>
                <SortableHead column="createdAt" label="Fecha" sort={sort} direction={direction} filters={navigationFilters} className="z-30 w-[105px] min-w-[105px] lg:sticky lg:left-0" />
                <SortableHead column="plate" label="Patente" sort={sort} direction={direction} filters={navigationFilters} className="z-30 w-[118px] min-w-[118px] lg:sticky lg:left-[105px]" />
                <SortableHead column="ownerName" label="Propietario" sort={sort} direction={direction} filters={navigationFilters} className="w-[190px] min-w-[190px]" />
                <SortableHead column="brand" label="Marca" sort={sort} direction={direction} filters={navigationFilters} className="w-[130px] min-w-[130px]" />
                <SortableHead column="model" label="Modelo" sort={sort} direction={direction} filters={navigationFilters} className="w-[160px] min-w-[160px]" />
                <SortableHead column="year" label="Año" sort={sort} direction={direction} filters={navigationFilters} className="w-[75px] min-w-[75px]" />
                <SortableHead column="stage" label="Etapa" sort={sort} direction={direction} filters={navigationFilters} className="w-[250px] min-w-[250px]" />
                <th className={`${GRID_HEAD} w-[135px] min-w-[135px]`}>Modalidad</th>
                <SortableHead column="value" label="Valor acordado" sort={sort} direction={direction} filters={navigationFilters} className="w-[140px] min-w-[140px] text-right" />
                <th className={`${GRID_HEAD} w-[140px] min-w-[140px] text-right`}>Precio esperado</th>
                <th className={`${GRID_HEAD} w-[170px] min-w-[170px]`}>Comisión</th>
                <SortableHead column="mileage" label="Kilometraje" sort={sort} direction={direction} filters={navigationFilters} className="w-[120px] min-w-[120px]" />
                <SortableHead column="days" label="Días gestión" sort={sort} direction={direction} filters={navigationFilters} className="w-[110px] min-w-[110px]" />
                <SortableHead column="updatedAt" label="Actualizado" sort={sort} direction={direction} filters={navigationFilters} className="w-[115px] min-w-[115px]" />
                <th className={`${GRID_HEAD} w-[125px] min-w-[125px]`}>Canal</th>
                <th className={`${GRID_HEAD} z-30 w-[236px] min-w-[236px] text-center lg:sticky lg:right-0`}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {pageItems.length === 0 ? (
                <tr><td colSpan={16} className="border-b border-[var(--border)] bg-white"><EmptyState icon={<Car className="h-6 w-6" />} title={total ? "No hay captaciones para esta vista" : "Todavía no hay captaciones"} description={total ? "Cambia los filtros para ver otras captaciones." : "Registra un contacto para comenzar su evaluación."} /></td></tr>
              ) : pageItems.map((item, index) => {
                const { details } = item;
                const agreed = agreedValue(item);
                const days = daysInProcess(item);
                const stale = isStale(item);
                const open = OPEN.has(item.stage);
                // Solo celulares chilenos completos: un número trunco abriría un chat inexistente.
                const whatsapp = toDialable(details.ownerPhone)?.replace("+", "");
                const hasWhatsapp = Boolean(whatsapp && /^569\d{8}$/.test(whatsapp));
                const plate = fmtPlate(details.plate);
                return (
                  <tr key={item.id} className={`${index % 2 ? "bg-[#fbfbf9]" : "bg-white"} transition-colors hover:bg-[#eef4e9]`}>
                    <td className={`${GRID_CELL} z-10 bg-inherit font-medium tabular-nums lg:sticky lg:left-0`}>{fmtDate(item.createdAt)}</td>
                    <td className={`${GRID_CELL} z-10 bg-inherit font-mono text-sm font-bold tracking-wide lg:sticky lg:left-[105px]`}>{plate}</td>
                    <td className={`${GRID_CELL} max-w-[190px] overflow-hidden text-ellipsis font-semibold`} title={details.ownerName ?? undefined}><Link href={`/captacion/${item.id}`} className="hover:text-[var(--primary)] hover:underline">{details.ownerName || "Sin registrar"}</Link></td>
                    <td className={`${GRID_CELL} font-semibold`}>{details.brand || "—"}</td>
                    <td className={GRID_CELL}>{details.model || "—"}</td>
                    <td className={`${GRID_CELL} text-center tabular-nums`}>{details.year ?? "—"}</td>
                    <td className={GRID_CELL}><Pill variant={stageVariant(item.stage)}>{stageLabel(item.stage, item.kind)}</Pill></td>
                    <td className={GRID_CELL}><Pill variant={item.kind === "consignment" ? "warn" : "neutral"}>{SOURCING_KINDS[item.kind]}</Pill></td>
                    <td className={`${GRID_CELL} text-right font-bold tabular-nums`} title={agreedLabel(item)}>{fmtCLP(agreed)}</td>
                    <td className={`${GRID_CELL} text-right font-medium tabular-nums`}>{fmtCLP(details.requestedPrice)}</td>
                    <td className={GRID_CELL}>{item.kind === "consignment" ? commissionLabel(details) : "—"}</td>
                    <td className={`${GRID_CELL} text-right tabular-nums`}>{details.mileage == null ? "—" : `${fmtNumber(details.mileage)} km`}</td>
                    <td className={`${GRID_CELL} text-right tabular-nums`}><span className={`inline-flex min-w-10 justify-center rounded px-2 py-1 font-semibold ${open && days > 30 ? "bg-red-50 text-red-700" : open && days > 14 ? "bg-amber-50 text-amber-700" : "bg-[var(--muted)] text-[var(--foreground)]"}`}>{days}</span></td>
                    <td className={`${GRID_CELL} tabular-nums ${stale ? "font-semibold text-amber-700" : ""}`} title={stale ? `Sin movimiento hace más de ${STALE_DAYS} días` : undefined}>{fmtDate(item.updatedAt)}</td>
                    <td className={GRID_CELL}>{SOURCING_CHANNELS[item.channel]}</td>
                    <td className={`${GRID_CELL} z-10 bg-inherit lg:sticky lg:right-0`}>
                      <div className="flex justify-center gap-1">
                        <Link href={`/captacion/${item.id}`} aria-label={`Gestionar captación de ${details.ownerName ?? plate}`} title="Gestionar captación" className={ACTION_CLASS}><Pencil className="h-3.5 w-3.5" /></Link>
                        {hasWhatsapp && <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" aria-label={`Escribir por WhatsApp a ${details.ownerName ?? "el propietario"}`} title="Escribir por WhatsApp" className={ACTION_CLASS}><MessageCircle className="h-3.5 w-3.5" /></a>}
                        {item.relatedLeadId && <Link href={`/solicitudes/${item.relatedLeadId}`} aria-label={`Ver venta de ${plate}`} title="Ver venta" className={ACTION_CLASS}><ShoppingCart className="h-3.5 w-3.5" /></Link>}
                        {item.vehicleId && <Link href={`/vehiculos/editar/${item.vehicleId}`} aria-label={`Ver stock de ${plate}`} title="Ver en stock" className={ACTION_CLASS}><Car className="h-3.5 w-3.5" /></Link>}
                        {item.acquisitionId && <a href={`/api/crm/acquisitions/${item.acquisitionId}/contract`} target="_blank" rel="noopener noreferrer" aria-label={`Contrato de ${plate}`} title="Ver contrato" className={ACTION_CLASS}><FileText className="h-3.5 w-3.5" /></a>}
                        {item.acquisitionId && <a href={`/api/crm/acquisitions/${item.acquisitionId}/inspection`} target="_blank" rel="noopener noreferrer" aria-label={`Inspección de ${plate}`} title="Imprimir inspección" className={ACTION_CLASS}><ClipboardCheck className="h-3.5 w-3.5" /></a>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollSyncedTable>
      </Panel>

      {canEdit && <div aria-hidden className="h-16 lg:hidden" />}
      {canEdit && (
        <Link href={newHref} aria-label="Nueva captación" className="fixed bottom-[76px] right-4 z-20 inline-flex h-12 items-center gap-2 rounded-full bg-[var(--primary)] px-5 text-sm font-semibold text-white shadow-lg lg:hidden">
          <Plus className="h-5 w-5" />Captar
        </Link>
      )}
    </>
  );
}

export const dynamic = "force-dynamic";
