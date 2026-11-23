"use client";

import { CommissionInput } from "@/components/acquisitions/commission-input";
import type { CommissionType } from "@/lib/commission";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Car, Check, ClipboardCheck, Handshake, Inbox, Loader2, Repeat2, ShoppingCart, StickyNote, Store, UserRound, Warehouse, Workflow } from "lucide-react";
import { toast } from "sonner";
import { CurrencyInput } from "@/components/ui/currency-input";
import { FormField, fieldInputClass } from "@/components/ui/form-dialog";
import { Notice, Pill } from "@/components/ui/primitives";
import { crmFetch, crmErrorMessage } from "@/lib/api/crm-fetch";
import { fmtCLP, fmtDateTime } from "@/lib/format";
import {
  SALE_URGENCY, SOURCING_CHANNELS, SOURCING_KIND_FLOW, SOURCING_KINDS, SOURCING_STAGES, VEHICLE_CONDITIONS,
  stageLabel, type SourcingDetails, type SourcingOpportunity, type SourcingSale,
} from "@/lib/sourcing";

const inputClass = `${fieldInputClass} h-11 text-sm transition focus:ring-2 focus:ring-[var(--primary)]/10`;
const textareaClass = `${fieldInputClass} resize-y text-sm transition focus:ring-2 focus:ring-[var(--primary)]/10`;
const primaryClass = "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--fm-green-700)] disabled:opacity-50";
const secondaryClass = "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-white px-3.5 text-sm font-medium transition hover:border-[var(--primary)]";
const PROGRESS_STAGES = ["contact", "evaluation", "appraisal", "negotiation", "accepted", "received"] as const;
const KIND_ICONS = { purchase: Store, consignment: Handshake, trade_in: Repeat2 };
const KIND_HINTS = {
  purchase: "La automotora compra el vehículo",
  consignment: "El dueño conserva la propiedad",
  trade_in: "Entra como abono de otra compra",
};
type SourcingEditableKey = Exclude<keyof SourcingDetails, "consent" | "saleUrgency" | "reports" | "targetVehicle" | "testDriveDone" | "vehicleCondition">;
type SourcingMoneyKey = "requestedPrice" | "purchasePrice" | "minPrice" | "tradeInValue";

/** ISO del backend <-> valor de un input datetime-local (hora local del navegador). */
function toLocalInput(iso: string | null | undefined) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function FormSection({ icon, title, description, badge, children }: { icon: React.ReactNode; title: string; description?: string; badge?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-[0_1px_2px_rgba(7,29,86,0.03)]">
      <header className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3 sm:px-5">
        <span className="rounded-lg bg-[#eef1f8] p-2 text-[var(--fm-navy)]">{icon}</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">{title}</h2>
          {description && <p className="text-xs text-[var(--muted-foreground)]">{description}</p>}
        </div>
        {badge}
      </header>
      <div className="space-y-4 p-4 sm:p-5">{children}</div>
    </section>
  );
}

function StageProgress({ stage, kind }: { stage: keyof typeof SOURCING_STAGES; kind: keyof typeof SOURCING_KINDS }) {
  if (stage === "cancelled") {
    return <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm"><span className="font-medium text-red-800">Esta captación fue cancelada</span><Pill variant="danger">{stageLabel(stage, kind)}</Pill></div>;
  }
  const current = PROGRESS_STAGES.indexOf(stage);
  return (
    <ol aria-label="Avance de la captación" className="flex overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-3 sm:px-5">
      {PROGRESS_STAGES.map((step, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li key={step} aria-current={active ? "step" : undefined} className="flex min-w-[112px] flex-1 items-center gap-2 last:flex-none">
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${done ? "bg-[var(--primary)] text-white" : active ? "bg-[var(--fm-navy)] text-white" : "bg-[var(--muted)] text-[var(--muted-foreground)]"}`}>
              {done ? <Check className="h-3.5 w-3.5" /> : index + 1}
            </span>
            <span className={`whitespace-nowrap text-xs ${active ? "font-semibold" : "text-[var(--muted-foreground)]"}`}>{SOURCING_STAGES[step]}</span>
            {index < PROGRESS_STAGES.length - 1 && <span aria-hidden className={`mx-1 h-px min-w-3 flex-1 ${done ? "bg-[var(--primary)]" : "bg-[var(--border)]"}`} />}
          </li>
        );
      })}
    </ol>
  );
}

export function SourcingForm({ opportunity, initialDetails, relatedLeadId, sale, writable = true }: {
  opportunity?: SourcingOpportunity; initialDetails?: SourcingDetails; relatedLeadId?: string;
  sale?: SourcingSale | null; writable?: boolean;
}) {
  const router = useRouter();
  const [details, setDetails] = useState<SourcingDetails>(opportunity?.details ?? initialDetails ?? {});
  const [commissionType, setCommissionType] = useState<CommissionType>(details.commissionAmount != null ? "fixed" : "percentage");
  const [kind, setKind] = useState(opportunity?.kind ?? (relatedLeadId ? "trade_in" : "purchase"));
  const [channel, setChannel] = useState(opportunity?.channel ?? "whatsapp");
  const [stage, setStage] = useState(opportunity?.stage ?? "contact");
  const [leadId, setLeadId] = useState(opportunity?.relatedLeadId ?? relatedLeadId ?? "");
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const closed = !writable || opportunity?.stage === "received" || opportunity?.stage === "cancelled";
  const stages = Object.keys(SOURCING_STAGES) as (keyof typeof SOURCING_STAGES)[];
  const currentIndex = stages.indexOf(opportunity?.stage ?? "contact");
  const availableStages = opportunity
    ? stages.filter((s, i) => s === opportunity.stage || (!closed && s !== "received" && (s === "cancelled" || Math.abs(i - currentIndex) <= 1)))
    : ["contact"] as const;
  const change = (key: keyof SourcingDetails, value: string | number | boolean | null) => setDetails(d => ({ ...d, [key]: value }));
  const field = (key: SourcingEditableKey, label: string, type = "text", required = false, placeholder?: string) => (
    <FormField label={label} required={required}>
      <input className={`${inputClass} ${key === "plate" ? "font-mono uppercase tracking-wide" : ""}`} type={type} required={required} placeholder={placeholder} value={(details[key] as string | number | null | undefined) ?? ""}
        min={type === "number" ? (key === "year" ? 1900 : 0) : undefined}
        max={key === "commissionPct" ? 100 : key === "year" ? 2100 : undefined}
        step={key === "commissionPct" ? "0.1" : undefined}
        onChange={e => change(key, e.target.value === "" ? null : type === "number" ? Number(e.target.value) : key === "plate" ? e.target.value.toUpperCase() : e.target.value)} />
    </FormField>
  );
  const money = (key: SourcingMoneyKey, label: string) => (
    <FormField label={label}>
      <CurrencyInput ariaLabel={label} placeholder="0" value={details[key] ?? null} onChange={value => change(key, value)} className="[&_input]:h-11" />
    </FormField>
  );
  const target = details.targetVehicle;
  const hasPublicData = Boolean(details.saleUrgency || target || details.consent);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy.current || closed) return;
    busy.current = true; setSaving(true);
    try {
      const response = await crmFetch(`/api/crm/sourcing${opportunity ? `/${opportunity.id}` : ""}`, {
        method: opportunity ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, kind, stage, details, relatedLeadId: kind === "trade_in" ? leadId || null : null, version: opportunity?.version }),
      });
      const data = await response.json();
      if (!response.ok) { toast.error(data.error); return; }
      toast.success(kind === "trade_in" && !opportunity?.relatedLeadId && data.opportunity.relatedLeadId
        ? "Captación guardada. Se abrió la venta del cliente."
        : "Captación guardada");
      router.push(`/captacion/${data.opportunity.id}`);
      router.refresh();
    } catch (error) {
      const message = crmErrorMessage(error, "No pudimos guardar la captación. Conservamos los datos del formulario.");
      if (message) toast.error(message);
    } finally { busy.current = false; setSaving(false); }
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <StageProgress stage={opportunity?.stage ?? "contact"} kind={kind} />
      {closed && <Notice>{writable ? "Esta captación está cerrada y conserva los datos del acuerdo." : "Tienes acceso de solo lectura a esta captación."}</Notice>}

      <fieldset disabled={closed || saving} className="space-y-4 disabled:opacity-80">
        <FormSection icon={<Workflow className="h-4 w-4" />} title="Gestión" description="Cómo llegó el vehículo y en qué etapa está.">
          <div role="group" aria-label="Modalidad de ingreso" className="grid gap-2.5 sm:grid-cols-3">
            {(Object.entries(SOURCING_KINDS) as [keyof typeof SOURCING_KINDS, string][]).map(([value, label]) => {
              const Icon = KIND_ICONS[value];
              const selected = kind === value;
              return (
                <button key={value} type="button" aria-pressed={selected} onClick={() => setKind(value)} className={`flex items-center gap-3 rounded-lg border p-3 text-left transition disabled:cursor-not-allowed ${selected ? "border-[var(--primary)] bg-[var(--accent)] ring-1 ring-[var(--primary)]" : "border-[var(--border)] bg-white hover:border-[var(--primary)]/50"}`}>
                  <span className={`rounded-md p-2 ${selected ? "bg-[var(--primary)] text-white" : "bg-[var(--muted)] text-[var(--muted-foreground)]"}`}><Icon className="h-4 w-4" /></span>
                  <span className="min-w-0"><span className="block text-sm font-semibold">{label}</span><span className="block text-[11px] text-[var(--muted-foreground)]">{KIND_HINTS[value]}</span></span>
                </button>
              );
            })}
          </div>
          <p className="rounded-lg bg-[#f8f8f5] px-3 py-2.5 text-xs leading-relaxed text-[var(--muted-foreground)]">{SOURCING_KIND_FLOW[kind]}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Canal de captación"><select className={inputClass} value={channel} onChange={e => setChannel(e.target.value as typeof channel)}>{Object.entries(SOURCING_CHANNELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></FormField>
            <FormField label="Etapa de gestión"><select className={inputClass} value={stage} onChange={e => setStage(e.target.value as typeof stage)}>{availableStages.map(v => <option key={v} value={v}>{stageLabel(v, kind)}</option>)}</select></FormField>
          </div>
        </FormSection>

        {hasPublicData && <FormSection icon={<Inbox className="h-4 w-4" />} title="Solicitud del propietario" description="Datos enviados desde el formulario público.">
          <div className="space-y-1.5 text-sm">
            {details.saleUrgency && <p>{SALE_URGENCY[details.saleUrgency]}</p>}
            {target && <p>Auto que quiere comprar: <span className="font-medium">{[target.brand, target.model, target.year].filter(Boolean).join(" ")}{target.plate ? ` (${target.plate})` : ""}</span>{target.price ? ` · ${fmtCLP(target.price)}` : ""}</p>}
            {details.consent && <p className="text-xs text-[var(--muted-foreground)]">{details.consent.accepted ? "Aceptó" : "No aceptó"} términos y política de privacidad · {fmtDateTime(details.consent.acceptedAt)}</p>}
          </div>
        </FormSection>}

        <FormSection icon={<UserRound className="h-4 w-4" />} title="Contacto" description="Quién ofrece el vehículo.">
          <div className="grid gap-4 sm:grid-cols-2">
            {field("ownerName", "Nombre de quien ofrece el vehículo", "text", true)}
            {field("ownerRut", "RUT", "text", false, "12.345.678-9")}
            {field("ownerPhone", "Teléfono", "tel", false, "+56 9 1234 5678")}
            {field("ownerEmail", "Correo", "email", false, "nombre@correo.cl")}
          </div>
          {field("ownerAddress", "Domicilio")}
        </FormSection>

        <FormSection icon={<Car className="h-4 w-4" />} title="Vehículo ofrecido">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {field("plate", "Patente", "text", false, "ABCD12")}{field("brand", "Marca")}{field("model", "Modelo")}
            {field("year", "Año", "number")}{field("mileage", "Kilometraje", "number")}
            {money("requestedPrice", "Precio esperado por el propietario")}
          </div>
        </FormSection>

        <FormSection icon={<ClipboardCheck className="h-4 w-4" />} title="Evaluación del vehículo" description="Test drive e inspección." badge={kind === "purchase" ? <Pill variant="warn">Obligatoria antes de tasar</Pill> : undefined}>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="Test drive agendado">
              <input className={inputClass} type="datetime-local" value={toLocalInput(details.testDriveAt)}
                onChange={e => change("testDriveAt", e.target.value ? new Date(e.target.value).toISOString() : null)} />
            </FormField>
            <FormField label="Test drive realizado">
              <select className={inputClass} value={details.testDriveDone ? "yes" : "no"} onChange={e => change("testDriveDone", e.target.value === "yes")}>
                <option value="no">Pendiente</option><option value="yes">Realizado</option>
              </select>
            </FormField>
            <FormField label="Condición del vehículo" required={kind === "purchase"}>
              <select className={inputClass} value={details.vehicleCondition ?? ""} onChange={e => change("vehicleCondition", e.target.value || null)}>
                <option value="">Sin evaluar</option>
                {Object.entries(VEHICLE_CONDITIONS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </FormField>
          </div>
          <FormField label="Resultado de la inspección"><textarea className={textareaClass} rows={3} placeholder="Estado general, detalles encontrados, mantenciones…" value={details.inspectionNotes ?? ""} onChange={e => change("inspectionNotes", e.target.value || null)} /></FormField>
        </FormSection>

        <FormSection icon={<Handshake className="h-4 w-4" />} title="Tasación y acuerdo" description="Lo que se acordó con el propietario.">
          {kind === "purchase" && <div className="sm:max-w-sm">{money("purchasePrice", "Precio de compra")}</div>}
          {kind === "consignment" && <div className="grid items-start gap-4 sm:grid-cols-2">
            <div className="space-y-4">
              {money("minPrice", "Mínimo de venta autorizado")}
              <div className="grid grid-cols-2 gap-3">{field("startsAt", "Vigencia desde", "date")}{field("endsAt", "Vigencia hasta", "date")}</div>
            </div>
            <CommissionInput type={commissionType} value={String((commissionType === "fixed" ? details.commissionAmount : details.commissionPct) ?? "")}
              onTypeChange={(type) => { setCommissionType(type); setDetails((current) => ({ ...current, commissionPct: null, commissionAmount: null })); }}
              onChange={(value) => setDetails((current) => ({ ...current, commissionPct: commissionType === "percentage" && value !== "" ? Number(value) : null, commissionAmount: commissionType === "fixed" && value !== "" ? Number(value) : null }))} />
          </div>}
          {kind === "trade_in" && <div className="space-y-4">
            <div className="sm:max-w-sm">{money("tradeInValue", "Valor de recepción")}</div>
            {sale ? <div className="rounded-lg border border-[var(--border)] bg-[#f8f8f5] p-3.5 text-sm">
              <p className="font-medium">Venta vinculada: {sale.contactName ?? "Cliente"}</p>
              <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                {sale.tradeInAmount != null
                  ? `Parte de pago tasada en la venta: ${fmtCLP(sale.tradeInAmount)}${sale.abonoApplied ? " · abonada a la compra" : " · se abona al aceptar este acuerdo"}`
                  : "La venta aún no tiene la parte de pago tasada: al aceptar este acuerdo, el valor de recepción se abona a la compra."}
              </p>
            </div> : !leadId && <p className="rounded-lg bg-[#f8f8f5] px-3 py-2.5 text-xs text-[var(--muted-foreground)]">Al guardar se abre una venta (lead) para este cliente, con su auto como parte de pago.</p>}
            <FormField label="Solicitud de venta vinculada" hint="Se completa sola al guardar. Si el cliente ya tiene una venta abierta, pega aquí su identificador o enlace antes de guardar.">
              <input className={`${inputClass} disabled:bg-[var(--muted)] disabled:text-[var(--muted-foreground)]`} value={leadId} disabled={Boolean(opportunity?.relatedLeadId)} onChange={e => setLeadId(e.target.value.trim().split("/solicitudes/").pop()?.split(/[?#]/)[0] ?? "")} />
            </FormField>
          </div>}
        </FormSection>

        <FormSection icon={<StickyNote className="h-4 w-4" />} title="Observaciones">
          <FormField label="Notas internas"><textarea className={textareaClass} rows={3} placeholder="Acuerdos, próximos pasos o cualquier dato útil…" value={details.notes ?? ""} onChange={e => change("notes", e.target.value)} /></FormField>
        </FormSection>
      </fieldset>

      <div className="sticky bottom-16 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 shadow-[0_-2px_10px_rgba(7,29,86,0.08)] lg:bottom-2">
        <Link href="/captacion" className={secondaryClass}><ArrowLeft className="h-4 w-4" />Volver</Link>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {opportunity?.relatedLeadId && <Link href={`/solicitudes/${opportunity.relatedLeadId}`} className={secondaryClass}><ShoppingCart className="h-4 w-4" />Ver venta</Link>}
          {opportunity?.vehicleId && <Link className={secondaryClass} href={`/vehiculos/editar/${opportunity.vehicleId}`}><Car className="h-4 w-4" />Ver en stock</Link>}
          {opportunity?.stage === "accepted" && writable && <Link className={secondaryClass} href={`/vehiculos/create?sourcing=${opportunity.id}`}><Warehouse className="h-4 w-4" />Preparar recepción</Link>}
          {!closed && <button className={primaryClass} disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}{saving ? "Guardando…" : "Guardar captación"}</button>}
        </div>
      </div>
    </form>
  );
}
