"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, CreditCard, Landmark } from "lucide-react";
import { toast } from "sonner";

import { TokenBankPayment } from "@/components/reports/token-bank-payment";
import { FormDialog, FormField, fieldInputClass } from "@/components/ui/form-dialog";
import { crmErrorMessage, crmFetch } from "@/lib/api/crm-fetch";
import type { CrmPaymentMethods } from "@/lib/data/crm";
import { fmtCLP } from "@/lib/format";

const PREPURCHASE_PRICE = 59_990;

function localDateTime(value: Date) {
  const offset = value.getTimezoneOffset() * 60_000;
  return new Date(value.getTime() - offset).toISOString().slice(0, 16);
}

function defaultSchedule() {
  const value = new Date();
  value.setDate(value.getDate() + 1);
  value.setHours(10, 0, 0, 0);
  return localDateTime(value);
}

export function PrepurchaseVisitDialog({
  initialPlate = "",
  leadId,
  compact = false,
}: {
  initialPlate?: string;
  leadId?: string;
  compact?: boolean;
} = {}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [plate, setPlate] = useState(initialPlate);
  const [scheduledFor, setScheduledFor] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [payment, setPayment] = useState<CrmPaymentMethods | null>(null);
  const [method, setMethod] = useState<"mercadopago" | "bank_transfer">("mercadopago");
  // Precompra recién creada que se paga por transferencia: abre el formulario del comprobante.
  const [bankOrderId, setBankOrderId] = useState<string | null>(null);

  const show = () => {
    setPlate(initialPlate);
    if (!scheduledFor) setScheduledFor(defaultSchedule());
    setOpen(true);
    void fetch("/api/crm/payment-methods", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: CrmPaymentMethods | null) => {
        const next = data ?? { methods: ["mercadopago"], bank: { available: false } };
        setPayment(next);
        setMethod(next.methods.includes("mercadopago") ? "mercadopago" : "bank_transfer");
      })
      .catch(() => setPayment({ methods: ["mercadopago"], bank: { available: false } }));
  };

  const hasMp = !payment || payment.methods.includes("mercadopago");
  const bank = payment?.bank.available ? payment.bank : null;

  const submit = async () => {
    const normalizedPlate = plate.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const date = new Date(scheduledFor);
    if (!normalizedPlate) {
      toast.error("Ingresa una patente válida");
      return;
    }
    if (!scheduledFor || Number.isNaN(date.getTime()) || date <= new Date()) {
      toast.error("Selecciona una fecha y hora futuras");
      return;
    }
    if (address.trim().length < 5) {
      toast.error("Ingresa la dirección donde se hará la inspección");
      return;
    }

    setSaving(true);
    try {
      const response = await crmFetch("/api/crm/prepurchase-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plate: normalizedPlate,
          scheduledFor: date.toISOString(),
          address: address.trim(),
          notes: notes.trim() || null,
          leadId: leadId ?? null,
          paymentMethod: method,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(data?.error || "No pudimos agendar la visita");
        return;
      }
      if (method === "bank_transfer") {
        const id = data?.report?.id;
        setOpen(false);
        if (typeof id === "string") {
          toast.success("Visita creada. Sube el comprobante para reservar la hora.");
          setBankOrderId(id);
        }
        startTransition(() => router.refresh());
        return;
      }
      const redirectUrl = data?.payment?.redirectUrl;
      if (typeof redirectUrl === "string" && redirectUrl.startsWith("https://")) {
        // Se paga al agendar: la orden queda pendiente hasta que MercadoPago confirme el pago.
        toast.success("Visita reservada. Te llevamos a MercadoPago para pagar.");
        window.location.assign(redirectUrl);
        return;
      }
      toast.error("La visita quedó reservada, pero no pudimos abrir el pago. Inténtalo desde la agenda.");
      setOpen(false);
      startTransition(() => router.refresh());
    } catch (error) {
      const message = crmErrorMessage(error, "No pudimos conectar con el servidor para agendar la visita");
      if (message) toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          show();
        }}
        className={compact
          ? "inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-white px-2 py-1.5 text-[11px] font-medium text-[var(--primary)]"
          : "flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--primary)] px-3.5 py-2 text-sm font-medium text-white"}
      >
        <CalendarPlus className="h-4 w-4" />
        {compact ? "Precompra" : "Agendar visita"}
      </button>

      <FormDialog
        open={open}
        title="Agendar informe de precompra"
        description="Lo realiza Todo Garage, nuestro socio de inspección. Se paga al agendar."
        submitLabel={method === "bank_transfer" ? "Agendar y subir comprobante" : "Agendar y pagar"}
        saving={saving}
        onClose={() => setOpen(false)}
        onSubmit={() => void submit()}
      >
        <div className="grid gap-2">
          <p className="text-sm font-semibold">{fmtCLP(PREPURCHASE_PRICE)} por inspección · se paga al agendar</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {hasMp && (
              <button
                type="button"
                onClick={() => setMethod("mercadopago")}
                className={`flex items-center gap-2 rounded-[var(--radius-md)] border p-3 text-left text-xs ${method === "mercadopago" ? "border-[var(--primary)] bg-[var(--muted)]" : "border-[var(--border)]"}`}
              >
                <CreditCard className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span><span className="block font-semibold">MercadoPago</span>Se confirma al instante</span>
              </button>
            )}
            {bank && (
              <button
                type="button"
                onClick={() => setMethod("bank_transfer")}
                className={`flex items-center gap-2 rounded-[var(--radius-md)] border p-3 text-left text-xs ${method === "bank_transfer" ? "border-[var(--primary)] bg-[var(--muted)]" : "border-[var(--border)]"}`}
              >
                <Landmark className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span><span className="block font-semibold">Transferencia</span>Sube el comprobante; Finanzas lo valida</span>
              </button>
            )}
          </div>
          {payment && !hasMp && !bank && (
            <p className="text-xs text-red-700">Por ahora no hay métodos de pago disponibles para agendar.</p>
          )}
        </div>

        <FormField
          label="Patente"
          required
          hint="Debe ser una unidad del inventario de la automotora."
        >
          <input
            value={plate}
            onChange={(event) => setPlate(event.target.value.toUpperCase())}
            className={`${fieldInputClass} font-mono uppercase`}
            placeholder="ABCD12"
            maxLength={10}
            autoFocus
          />
        </FormField>
        <FormField label="Fecha y hora" required>
          <input
            type="datetime-local"
            value={scheduledFor}
            onChange={(event) => setScheduledFor(event.target.value)}
            className={fieldInputClass}
          />
        </FormField>
        <FormField label="Dirección de la inspección" required hint="Calle, número y comuna donde estará el vehículo.">
          <input
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            className={fieldInputClass}
            placeholder="Ej.: Av. Apoquindo 4000, Las Condes"
            maxLength={300}
          />
        </FormField>
        <FormField label="Indicaciones" hint="Opcional. Se entregan al equipo que realizará la inspección.">
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className={`${fieldInputClass} min-h-24 resize-y`}
            maxLength={1000}
            placeholder="Ej.: revisar ruido en tren delantero"
          />
        </FormField>
        <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
          La visita queda reservada y se confirma cuando se aprueba el pago. Si no pagas, no se envía a inspección.
        </p>
      </FormDialog>
      {bankOrderId && bank && (
        <TokenBankPayment
          key={bankOrderId}
          defaultOpen
          packName="Informe de precompra"
          priceClp={PREPURCHASE_PRICE}
          bank={bank}
          endpoint={`/api/crm/prepurchase-reports/${bankOrderId}/bank-transfer`}
          successMessage="Recibimos tu comprobante. La visita se confirma al validar el pago."
          buttonClassName="hidden"
          onClosed={() => setBankOrderId(null)}
        />
      )}
    </>
  );
}
