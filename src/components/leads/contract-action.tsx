"use client";

/**
 * Contrato de compraventa de respaldo: se genera antes de enviar la transferencia. No pide
 * firma; deja constancia de la venta. Si faltan datos del comprador se piden aquí mismo.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { FormField, fieldInputClass } from "@/components/ui/form-dialog";
import { Notice } from "@/components/ui/primitives";
import { crmErrorMessage, crmFetch } from "@/lib/api/crm-fetch";
import { fmtDate } from "@/lib/format";
import type { Lead } from "@/lib/leads";
import { formatRut, RUT_ERROR, validateRut } from "@/lib/rut";

const PAID_STATUSES = new Set(["PAYMENT_CONFIRMED", "CONTRACT_SIGNED", "TRANSFER_IN_PROGRESS", "COMPLETED"]);
const OTHER_MISSING: Record<string, string> = {
  buyer_name: "Falta el nombre del comprador. Complétalo en los datos de la solicitud.",
  seller_name: "Falta la razón social de la automotora en Perfil y configuración.",
  seller_rut: "Falta el RUT de la automotora en Perfil y configuración.",
  seller_address: "Falta la dirección de la automotora en Perfil y configuración.",
  plate: "Falta la patente del vehículo.",
  price: "Falta el precio de venta.",
};

export function ContractAction({ lead, canWrite }: { lead: Lead; canWrite: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);
  const [rut, setRut] = useState(lead.contactRut ?? "");
  const [address, setAddress] = useState("");

  if (lead.contractId) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-xs text-[var(--muted-foreground)]">
          Generado el {fmtDate(lead.contractCreatedAt)}. Queda como respaldo de la venta y no requiere firma.
        </p>
        <a
          href={`/api/crm/leads/${lead.id}/contract`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] px-4 py-2.5 text-sm font-medium hover:border-[var(--primary)]"
        >
          <FileText className="h-4 w-4" />
          Ver contrato
        </a>
      </div>
    );
  }

  if (!lead.purchaseStatus || !PAID_STATUSES.has(lead.purchaseStatus)) {
    return <p className="px-4 py-3 text-xs text-[var(--muted-foreground)]">Se habilita cuando quede registrado el pago.</p>;
  }
  if (!canWrite) {
    return <p className="px-4 py-3 text-xs text-[var(--muted-foreground)]">Tu rol no puede generar contratos.</p>;
  }

  const needsRut = missing.includes("buyer_rut");
  const needsAddress = missing.includes("buyer_address");
  const otherMissing = missing.filter((code) => code !== "buyer_rut" && code !== "buyer_address");
  const rutInvalid = needsRut && Boolean(rut) && !validateRut(rut);

  const generate = async () => {
    if ((needsRut && !rut.trim()) || (needsAddress && !address.trim())) {
      toast.error("Completa los datos del comprador");
      return;
    }
    if (rutInvalid) {
      toast.error(RUT_ERROR);
      return;
    }
    setSaving(true);
    try {
      const res = await crmFetch(`/api/crm/leads/${lead.id}/contract`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ buyerRut: needsRut ? rut : undefined, buyerAddress: needsAddress ? address : undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "No pudimos generar el contrato");
        return;
      }
      if (!data.ok) {
        if (data.reason === "contract_data_incomplete") {
          setMissing(Array.isArray(data.missing) ? data.missing : []);
          toast.error("Faltan datos para generar el contrato");
        } else {
          toast.error("Primero registra el pago de la venta");
        }
        return;
      }
      setMissing([]);
      toast.success("Contrato generado");
      startTransition(() => router.refresh());
    } catch (error) {
      const message = crmErrorMessage(error, "No pudimos conectar con el servidor");
      if (message) toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 p-4">
      {(needsRut || needsAddress) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {needsRut && (
            <FormField label="RUT del comprador" required hint={rutInvalid ? RUT_ERROR : undefined}>
              <input value={rut} onChange={(e) => setRut(formatRut(e.target.value))} placeholder="12.345.678-9" aria-invalid={rutInvalid} className={fieldInputClass} />
            </FormField>
          )}
          {needsAddress && (
            <FormField label="Domicilio del comprador" required>
              <input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} placeholder="Calle, número y comuna" className={fieldInputClass} />
            </FormField>
          )}
        </div>
      )}
      {otherMissing.length > 0 && (
        <Notice tone="warn">
          <ul className="list-disc space-y-0.5 pl-4">
            {otherMissing.map((code) => <li key={code}>{OTHER_MISSING[code] ?? `Falta: ${code}`}</li>)}
          </ul>
        </Notice>
      )}
      <button
        onClick={() => void generate()}
        disabled={saving || pending}
        className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[var(--fm-navy)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
      >
        {saving || pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
        Generar contrato de respaldo
      </button>
      <p className="text-center text-[11px] text-[var(--muted-foreground)]">Es obligatorio para enviar la transferencia. No requiere firma.</p>
    </div>
  );
}
