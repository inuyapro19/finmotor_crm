import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowRightLeft, Search } from "lucide-react";

import { TransferRequestDialog } from "@/components/transfers/transfer-request-dialog";
import { TransferRequestPay } from "@/components/transfers/transfer-request-pay";
import { TransferRequestReturn } from "@/components/transfers/transfer-request-return";
import { EmptyState, Notice, PageHeader, Panel, Pill, StatCard } from "@/components/ui/primitives";
import { canManageTransfers, requireCrmSession } from "@/lib/auth/session";
import {
  getAcquisitions,
  getCrmPaymentMethods,
  getDealershipTransfers,
  getLeads,
  getTransferFee,
  getTransferRequests,
  getVehicles,
} from "@/lib/data/crm";
import { fmtCLP, fmtDateTime, fmtNumber, fmtPlate } from "@/lib/format";
import { TRANSFER_REQUEST_STATUS, transferFeeLabel, transferStatus, type TransferRequest } from "@/lib/transfers";

const UUID_RE = /^[0-9a-f-]{36}$/i;

function OriginPill({ request }: { request: TransferRequest }) {
  return request.origin === "web"
    ? <Pill variant="info">Página web</Pill>
    : <Pill variant="neutral">CRM</Pill>;
}

export default async function TransfersPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string; origin?: string; page?: string; solicitud?: string; payment_id?: string; pago?: string }>;
}) {
  const filters = await searchParams;
  const returnId = filters.solicitud && UUID_RE.test(filters.solicitud) ? filters.solicitud : null;
  const mpPaymentId = filters.payment_id && /^\d{1,40}$/.test(filters.payment_id) ? filters.payment_id : null;
  const origin = filters.origin === "web" || filters.origin === "crm" ? filters.origin : undefined;
  // El filtro se llama `estado` (no `status`): MercadoPago agrega `status=approved` a la URL de
  // regreso y, con `status`, la página pedía un estado inexistente y fallaba sin confirmar el pago.
  const estado = filters.estado && filters.estado in TRANSFER_REQUEST_STATUS ? filters.estado : undefined;
  const session = await requireCrmSession();
  const orgId = session.dealership.id;
  const page = Math.max(1, Number(filters.page) || 1);
  const canOperate = canManageTransfers(session.dealership.memberRole);
  const [result, fee, methods, vehicles, acquisitions, leads, legacy] = await Promise.all([
    getTransferRequests(orgId, { page, limit: 25, status: estado, origin }),
    getTransferFee(),
    getCrmPaymentMethods(orgId),
    canOperate ? getVehicles({ limit: 200 }).catch(() => null) : Promise.resolve(null),
    canOperate ? getAcquisitions() : Promise.resolve([]),
    canOperate ? getLeads(session) : Promise.resolve([]),
    getDealershipTransfers(orgId, { page: 1, limit: 50 }),
  ]);
  const mercadoPago = methods.methods.includes("mercadopago");
  const stockOptions = (vehicles?.items ?? [])
    .filter((v) => v.patent && !["SOLD", "sold", "ARCHIVED", "archived"].includes(String(v.status)))
    .map((v) => ({ id: v.id, plate: v.patent, label: `${fmtPlate(v.patent)} · ${[v.brand, v.model, v.year].filter(Boolean).join(" ")}` }));
  const acquisitionOptions = acquisitions
    .filter((a) => a.organizationId === orgId && ["purchase", "trade_in"].includes(a.kind) && a.status !== "cancelled")
    .map((a) => ({ id: a.id, label: `${fmtPlate(a.plate)} · ${a.ownerName ?? "Sin dueño"} · ${a.kind === "trade_in" ? "Permuta" : "Compra"}` }));
  const leadOptions = leads
    .filter((l) => l.organizationId === orgId)
    .map((l) => ({ id: l.id, label: `${l.contactName}${l.vehicleLabel ? ` · ${l.vehicleLabel}` : ""}` }));

  const query = (p: number) => `/transferencias?estado=${estado ?? ""}&origin=${origin ?? ""}&page=${p}`;

  return (
    <>
      <PageHeader
        title="Transferencias"
        subtitle={`Servicio de transferencia Finmotor${fee ? ` · ${transferFeeLabel(fee)}` : ""}. Al confirmarse el pago, un ejecutivo de Finmotor coordina documentos y firma.`}
        action={
          canOperate ? (
            <TransferRequestDialog
              amountClp={fee}
              mercadoPago={mercadoPago}
              bank={methods.bank}
              vehicles={stockOptions}
              acquisitions={acquisitionOptions}
              leads={leadOptions}
            />
          ) : undefined
        }
      />
      {returnId && (
        <div className="mb-4">
          <TransferRequestReturn requestId={returnId} mpPaymentId={mpPaymentId} failed={filters.pago === "fallido"} />
        </div>
      )}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Solicitudes" value={fmtNumber(result.summary.total)} />
        <StatCard label="Por pagar" value={fmtNumber(result.summary.unpaid)} tone={result.summary.unpaid > 0 ? "alert" : "neutral"} />
        <StatCard label="En trámite" value={fmtNumber(result.summary.inProgress)} />
        <StatCard label="Completadas" value={fmtNumber(result.summary.completed)} />
      </div>
      <Panel className="mb-4">
        <form action="/transferencias" className="flex flex-col gap-3 p-3 sm:flex-row">
          <select name="estado" defaultValue={estado ?? ""} className="flex-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 text-sm">
            <option value="">Todos los estados</option>
            {Object.entries(TRANSFER_REQUEST_STATUS).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select name="origin" defaultValue={origin ?? ""} className="flex-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 text-sm">
            <option value="">Todos los orígenes</option>
            <option value="crm">Solicitadas desde el CRM</option>
            <option value="web">Llegadas desde la página</option>
          </select>
          <button className="flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--fm-navy)] px-4 py-2.5 text-sm font-medium text-white"><Search className="h-4 w-4" />Filtrar</button>
        </form>
      </Panel>
      <Panel title="Solicitudes de transferencia" subtitle={`${fmtNumber(result.pagination.total)} solicitudes`}>
        {result.requests.length === 0 ? (
          <EmptyState icon={<ArrowRightLeft className="h-6 w-6" />} title="No hay solicitudes" description="Solicita una desde un auto de tu stock, un ingreso o un lead." />
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {result.requests.map((request) => {
              const status = TRANSFER_REQUEST_STATUS[request.status] ?? { label: request.statusLabel, variant: "neutral" as const };
              return (
                <li key={request.id} className="grid gap-3 p-4 text-xs lg:grid-cols-[1.2fr_1fr_1fr_auto] lg:items-center">
                  <div>
                    <p className="flex items-center gap-2"><span className="font-mono text-sm font-semibold">{fmtPlate(request.plate)}</span><OriginPill request={request} /></p>
                    <p className="text-[var(--muted-foreground)]">{request.vehicleLabel || "Vehículo"} · {request.folio}</p>
                    <p className="text-[var(--muted-foreground)]">{request.leadName ? `Lead: ${request.leadName} · ` : ""}{fmtDateTime(request.createdAt)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-[var(--muted-foreground)]">Comprador</p>
                    <p className="font-medium">{request.buyer.name || "—"}</p>
                    <p className="font-mono text-[var(--muted-foreground)]">{request.buyer.rut || "—"}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-[var(--muted-foreground)]">Vendedor</p>
                    <p className="font-medium">{request.seller.name || "—"}</p>
                    <p className="font-mono text-[var(--muted-foreground)]">{request.seller.rut || "—"}</p>
                  </div>
                  <div className="flex flex-col items-start gap-2 lg:items-end">
                    <Pill variant={status.variant}>{status.label}</Pill>
                    <p className="font-mono font-medium">{fmtCLP(request.amountClp)}</p>
                    {canOperate && request.origin === "crm" && request.status === "pending_payment" && (
                      <TransferRequestPay requestId={request.id} amountClp={request.amountClp} plate={request.plate} mercadoPago={mercadoPago} bank={methods.bank} />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {result.pagination.pages > 1 && (
          <div className="flex items-center justify-between border-t border-[var(--border)] px-4 py-3 text-xs">
            <Link href={query(Math.max(1, page - 1))} className={page <= 1 ? "pointer-events-none opacity-40" : "flex items-center gap-1"}><ArrowLeft className="h-3.5 w-3.5" />Anterior</Link>
            <span>Página {page} de {result.pagination.pages}</span>
            <Link href={query(Math.min(result.pagination.pages, page + 1))} className={page >= result.pagination.pages ? "pointer-events-none opacity-40" : "flex items-center gap-1"}>Siguiente<ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>
        )}
      </Panel>
      {legacy.transfers.length > 0 && (
        <Panel className="mt-4" title="Transferencias anteriores" subtitle="Registradas con el flujo anterior (solo consulta)">
          <div className="mb-2 px-4 pt-2"><Notice>Las nuevas transferencias se solicitan arriba; estas quedan como historial.</Notice></div>
          <ul className="divide-y divide-[var(--border)]">
            {legacy.transfers.map((transfer) => (
              <li key={transfer.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                <span><span className="font-mono font-semibold">{fmtPlate(transfer.plate)}</span> · {transfer.seller.name || "—"}</span>
                <span className="flex items-center gap-2"><Pill variant={transferStatus(transfer.status).variant}>{transferStatus(transfer.status).label}</Pill>{fmtDateTime(transfer.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

export const dynamic = "force-dynamic";
