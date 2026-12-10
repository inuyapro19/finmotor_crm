/**
 * Paso "Transferencia" del lead (mig 0115): solicitud simple con los datos del lead precargados
 * y pago por MercadoPago o transferencia. Sin Nexocar, contrato ni cédulas: al confirmarse el
 * pago Finmotor avisa a SPLEC y un ejecutivo coordina el trámite.
 */
import { TransferRequestDialog } from "@/components/transfers/transfer-request-dialog";
import { TransferRequestPay } from "@/components/transfers/transfer-request-pay";
import { TransferRequestReturnFromUrl } from "@/components/transfers/transfer-request-return";
import { Pill } from "@/components/ui/primitives";
import { getCrmPaymentMethods, getTransferFee, getTransferRequests } from "@/lib/data/crm";
import { fmtDateTime } from "@/lib/format";
import { TRANSFER_REQUEST_STATUS, transferFeeLabel } from "@/lib/transfers";
import type { Lead } from "@/lib/leads";

export async function LeadTransferRequests({ lead, canManageTransfers }: { lead: Lead; canManageTransfers: boolean }) {
  const orgId = lead.organizationId;
  if (!orgId) return <p className="text-xs text-[var(--muted-foreground)]">Este lead no pertenece a una automotora.</p>;
  const backPath = `/solicitudes/${lead.id}`;
  const [result, fee, methods] = await Promise.all([
    getTransferRequests(orgId, { leadId: lead.id, limit: 10 }),
    getTransferFee(),
    getCrmPaymentMethods(orgId),
  ]);
  const mercadoPago = methods.methods.includes("mercadopago");
  return (
    <div className="space-y-3">
      <TransferRequestReturnFromUrl />
      {result.requests.map((request) => {
        const status = TRANSFER_REQUEST_STATUS[request.status];
        return (
          <div key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] p-3 text-xs">
            <div>
              <p className="font-mono font-semibold">{request.plate} · {request.folio}</p>
              <p className="text-[var(--muted-foreground)]">{request.buyer.name} ← {request.seller.name} · {fmtDateTime(request.createdAt)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Pill variant={status?.variant ?? "neutral"}>{status?.label ?? request.statusLabel}</Pill>
              {canManageTransfers && request.status === "pending_payment" && (
                <TransferRequestPay requestId={request.id} amountClp={request.amountClp} plate={request.plate} mercadoPago={mercadoPago} bank={methods.bank} backPath={backPath} />
              )}
            </div>
          </div>
        );
      })}
      {canManageTransfers ? (
        <div className="flex flex-wrap items-center gap-3">
          <TransferRequestDialog
            amountClp={fee}
            mercadoPago={mercadoPago}
            bank={methods.bank}
            fixedLeadId={lead.id}
            backPath={backPath}
            triggerLabel={result.requests.length ? "Otra solicitud" : "Solicitar transferencia"}
          />
          <span className="text-xs text-[var(--muted-foreground)]">
            {fee ? `${transferFeeLabel(fee)} · ` : ""}MercadoPago o transferencia. Finmotor te contacta al confirmar el pago.
          </span>
        </div>
      ) : (
        <p className="text-xs text-[var(--muted-foreground)]">Pide a un administrador de la automotora que solicite la transferencia.</p>
      )}
    </div>
  );
}
