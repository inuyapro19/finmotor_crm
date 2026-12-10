/**
 * Vocabulario de estado de una transferencia (`transfer_orders.status`).
 *
 * Fuente única para la tabla de Transferencias, el paso "Transferencia" de la pestaña Cierre
 * y el aviso de la ficha del lead — que hasta ahora mostraba el valor crudo del backend
 * ("Transferencia iniciada — estado SUBMITTED") y daba por "En curso" cualquier estado,
 * incluidos los tres que ya terminaron.
 *
 * `PENDING` es el default de la columna en la base; hoy `start_transfer` siempre escribe un
 * estado explícito, así que una orden en PENDING significa que se creó la fila y el trámite
 * todavía no salió.
 */
import type { PillVariant } from "@/components/ui/primitives";

export type TransferPhase = "pending" | "running" | "done" | "failed";

export const TRANSFER_STATUS: Record<
  string,
  { label: string; variant: PillVariant; phase: TransferPhase }
> = {
  PENDING: { label: "Pendiente", variant: "neutral", phase: "pending" },
  SUBMITTED: { label: "Enviada al registro", variant: "info", phase: "running" },
  BUYER_SIGNED: { label: "Firmó el comprador", variant: "info", phase: "running" },
  SELLER_SIGNED: { label: "Firmó el vendedor", variant: "info", phase: "running" },
  COMPLETED: { label: "Inscrita", variant: "success", phase: "done" },
  FAILED: { label: "Fallida", variant: "danger", phase: "failed" },
  EXPIRED: { label: "Vencida", variant: "danger", phase: "failed" },
  CANCELLED: { label: "Cancelada", variant: "danger", phase: "failed" },
};

export function transferStatus(status: string | null | undefined): {
  label: string;
  variant: PillVariant;
  phase: TransferPhase;
} {
  const key = String(status ?? "").trim().toUpperCase();
  return TRANSFER_STATUS[key] ?? { label: key || "Sin estado", variant: "neutral", phase: "pending" };
}

/**
 * Qué hacer según en qué quedó el trámite. Una transferencia fallida o vencida no es el final
 * del camino: se reintenta desde la pestaña Transferencias.
 */
export const TRANSFER_PHASE_HINT: Record<TransferPhase, string> = {
  pending: "La orden está creada y el trámite todavía no sale.",
  running: "El trámite está en curso en el registro civil.",
  done: "El vehículo quedó inscrito a nombre del comprador.",
  failed: "El trámite no llegó a término. Puedes reintentarlo desde Transferencias.",
};

/** Fee del servicio de transferencia, pagado por MercadoPago antes de ejecutarla (mig 0091). */
export const TRANSFER_SERVICE_FEE_CLP = 53_538;

/** "$44.990 + IVA ($53.538)": el precio se publica neto + IVA y se cobra el total. */
export function transferFeeLabel(totalClp: number): string {
  const net = Math.round(totalClp / 1.19);
  const fmt = (n: number) => "$" + n.toLocaleString("es-CL");
  return `${fmt(net)} + IVA (${fmt(totalClp)})`;
}

export function transferPaymentError(detail: unknown): string {
  const code = typeof detail === "object" && detail ? String((detail as { code?: unknown }).code) : String(detail);
  const messages: Record<string, string> = {
    payment_provider_unavailable: "El pago con MercadoPago no está disponible en este momento",
    transfer_payment_required: "Primero paga el servicio de transferencia",
    transfer_payment_not_required: "Esta transferencia no requiere pago online",
    transfer_payment_not_found: "No encontramos el pago de esta transferencia",
    transfer_payment_mismatch: "El pago informado no corresponde a esta transferencia",
    transfer_closed: "La transferencia ya está cerrada",
    insufficient_transfer_role: "No tienes permiso para operar transferencias",
  };
  return messages[code] || "No pudimos procesar el pago de la transferencia";
}

/* ── Solicitud de transferencia simple (mig 0115) ────────────────────────────────────────
 * La transferencia es un servicio de Finmotor: se registra patente + comprador + vendedor y
 * se paga (MercadoPago o transferencia bancaria). Al confirmarse el pago, Finmotor avisa a
 * SPLEC y un ejecutivo coordina documentos y firma. Sin Nexocar, contrato ni cédulas aquí.
 */

export type TransferParty = {
  name?: string;
  rut?: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  commune?: string | null;
  type?: "person" | "company";
};

export type TransferRequestVehicle = {
  brand?: string;
  model?: string;
  year?: number;
  color?: string;
  vin?: string;
  engineNumber?: string;
  price?: number;
};

export type TransferRequest = {
  id: string;
  folio: string;
  origin: "web" | "crm";
  organizationId: string | null;
  leadId: string | null;
  leadName: string | null;
  vehicleId: string | null;
  plate: string;
  vehicleLabel: string | null;
  vehicle: TransferRequestVehicle;
  buyer: TransferParty;
  seller: TransferParty;
  notes: string | null;
  amountClp: number;
  status: "pending_payment" | "payment_review" | "paid" | "in_progress" | "completed" | "cancelled";
  statusLabel: string;
  statusNote: string | null;
  paymentMethod: "mercadopago" | "bank_transfer" | null;
  paidAt: string | null;
  createdAt: string;
};

export const TRANSFER_REQUEST_STATUS: Record<TransferRequest["status"], { label: string; variant: PillVariant }> = {
  pending_payment: { label: "Pendiente de pago", variant: "warn" },
  payment_review: { label: "Pago en revisión", variant: "info" },
  paid: { label: "Pagada · Finmotor contactará", variant: "info" },
  in_progress: { label: "En trámite", variant: "info" },
  completed: { label: "Completada", variant: "success" },
  cancelled: { label: "Cancelada", variant: "danger" },
};

export function transferRequestError(detail: unknown, fallback = "No pudimos procesar la solicitud"): string {
  const code = typeof detail === "object" && detail ? String((detail as { code?: unknown }).code) : String(detail);
  const messages: Record<string, string> = {
    invalid_plate: "Revisa la patente",
    plate_mismatch: "La patente no corresponde al vehículo seleccionado",
    party_incomplete: "Completa nombre y RUT válido del comprador y del vendedor",
    lead_not_found: "La solicitud seleccionada no pertenece a esta automotora",
    acquisition_not_found: "No encontramos el ingreso seleccionado",
    organization_out_of_scope: "No tienes acceso a esta automotora",
    insufficient_transfer_role: "No tienes permiso para solicitar transferencias",
    payment_method_disabled: "Ese método de pago no está disponible ahora",
    payment_provider_unavailable: "El pago con MercadoPago no está disponible en este momento",
    transfer_request_not_payable: "Esta solicitud ya fue pagada",
    bank_payment_in_review: "Ya enviaste un comprobante; lo estamos revisando",
    transfer_request_payment_mismatch: "El pago informado no corresponde a esta solicitud",
  };
  return messages[code] || fallback;
}
