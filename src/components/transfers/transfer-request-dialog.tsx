"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";

import { TransferRequestPay } from "@/components/transfers/transfer-request-pay";
import { FormDialog, FormField, fieldInputClass } from "@/components/ui/form-dialog";
import { crmErrorMessage, crmFetch } from "@/lib/api/crm-fetch";
import type { BankInstructions } from "@/lib/data/crm";
import { fmtCLP } from "@/lib/format";
import { formatRut, RUT_ERROR, validateRut } from "@/lib/rut";
import type { TransferParty, TransferRequest, TransferRequestVehicle } from "@/lib/transfers";

export type TransferSourceOption = { id: string; label: string; plate?: string | null };

type Lookup = "idle" | "loading" | "stock" | "registry" | "notfound";

function plateKey(value: string | null | undefined) {
  return String(value ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

type Source = "stock" | "acquisition" | "lead" | "manual";
type Party = { name: string; rut: string; email: string; phone: string; type: "person" | "company" };

const EMPTY: Party = { name: "", rut: "", email: "", phone: "", type: "person" };

function toParty(p?: TransferParty): Party {
  return {
    name: p?.name ?? "",
    rut: p?.rut ? formatRut(p.rut) : "",
    email: p?.email ?? "",
    phone: p?.phone ?? "",
    type: p?.type === "company" ? "company" : "person",
  };
}

/**
 * Nueva solicitud de transferencia (mig 0115). Se puede partir de un auto del stock (venta),
 * de un ingreso (compra o permuta), de un lead, o escribir todo a mano. Al escribir la patente
 * se busca primero en el stock de la automotora (se vincula la unidad) y, si no está, en el
 * registro de patentes (precarga marca, modelo, año, color, VIN y motor). Los datos sugeridos
 * se pueden corregir. Registrada la solicitud se paga con MercadoPago o transferencia; al
 * confirmarse el pago Finmotor avisa a SPLEC y un ejecutivo coordina documentos y firma.
 */
export function TransferRequestDialog({
  amountClp,
  mercadoPago,
  bank,
  vehicles = [],
  acquisitions = [],
  leads = [],
  fixedLeadId,
  backPath = "/transferencias",
  triggerLabel = "Nueva solicitud",
  triggerClassName = "flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--primary)] px-3.5 py-2 text-sm font-medium text-white",
}: {
  amountClp: number | null;
  mercadoPago: boolean;
  bank: BankInstructions;
  vehicles?: TransferSourceOption[];
  acquisitions?: TransferSourceOption[];
  leads?: TransferSourceOption[];
  fixedLeadId?: string;
  backPath?: string;
  triggerLabel?: string;
  triggerClassName?: string;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingPrefill, setLoadingPrefill] = useState(false);
  const [source, setSource] = useState<Source>(fixedLeadId ? "lead" : vehicles.length ? "stock" : "manual");
  const [sourceId, setSourceId] = useState("");
  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const [plate, setPlate] = useState("");
  const [vehicle, setVehicle] = useState<TransferRequestVehicle>({});
  const [buyer, setBuyer] = useState<Party>(EMPTY);
  const [seller, setSeller] = useState<Party>(EMPTY);
  const [notes, setNotes] = useState("");
  const [created, setCreated] = useState<TransferRequest | null>(null);
  const [lookup, setLookup] = useState<Lookup>("idle");
  // Última patente ya resuelta (por prefill o consulta): evita volver a consultarla.
  const resolved = useRef("");

  const reset = () => {
    setSourceId("");
    setVehicleId(null);
    setPlate("");
    setVehicle({});
    setBuyer(EMPTY);
    setSeller(EMPTY);
    setNotes("");
    setCreated(null);
    setLookup("idle");
    resolved.current = "";
  };

  const prefill = async (params: Record<string, string>) => {
    setLoadingPrefill(true);
    try {
      const response = await crmFetch(`/api/crm/transfer-requests/prefill?${new URLSearchParams(params).toString()}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error("No pudimos cargar los datos sugeridos; puedes escribirlos a mano");
        return;
      }
      setVehicleId(data.vehicleId ?? null);
      resolved.current = plateKey(data.plate);
      setPlate(String(data.plate ?? "").toUpperCase());
      setVehicle(data.vehicle ?? {});
      setBuyer(toParty(data.buyer));
      setSeller(toParty(data.seller));
    } catch (error) {
      const message = crmErrorMessage(error, "No pudimos cargar los datos sugeridos");
      if (message) toast.error(message);
    } finally {
      setLoadingPrefill(false);
    }
  };

  // Patente escrita a mano → ¿está en el stock de la automotora? Si no, registro de patentes.
  useEffect(() => {
    const key = plateKey(plate);
    if (!open || created || key.length < 5 || key.length > 8 || key === resolved.current) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      resolved.current = key;
      const stock = vehicles.find((option) => plateKey(option.plate) === key);
      if (stock) {
        setSource("stock");
        setSourceId(stock.id);
        setLookup("stock");
        // Lo que el usuario ya escribió del comprador no se pisa con el prefill.
        const typedBuyer = buyer.name.trim() || buyer.rut.trim() ? buyer : null;
        await prefill({ vehicleId: stock.id, ...(fixedLeadId ? { leadId: fixedLeadId } : {}) });
        if (typedBuyer) setBuyer(typedBuyer);
        return;
      }
      setLookup("loading");
      setVehicleId(null);
      try {
        const response = await crmFetch(`/api/crm/vehicles/plate-lookup/${encodeURIComponent(key)}`, { cache: "no-store" });
        const data = await response.json().catch(() => ({}));
        if (cancelled) return;
        if (response.ok && data?.status === "success" && data?.vehicle) {
          const v = data.vehicle as Record<string, string | number | null>;
          setVehicle({
            brand: v.brand ? String(v.brand) : undefined,
            model: v.model ? String(v.model) : undefined,
            year: v.year ? Number(v.year) : undefined,
            color: v.color ? String(v.color) : undefined,
            vin: v.vin ? String(v.vin) : undefined,
            engineNumber: v.engine ? String(v.engine) : undefined,
          });
          setLookup("registry");
        } else {
          setLookup("notfound");
        }
      } catch {
        if (!cancelled) setLookup("notfound");
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plate, open, created]);

  const show = () => {
    reset();
    setOpen(true);
    if (fixedLeadId) void prefill({ leadId: fixedLeadId });
  };

  const pick = (id: string) => {
    setSourceId(id);
    if (!id) return;
    const key = source === "stock" ? "vehicleId" : source === "acquisition" ? "acquisitionId" : "leadId";
    void prefill({ [key]: id });
  };

  const changeSource = (next: Source) => {
    setSource(next);
    setSourceId("");
    if (next === "manual") {
      setVehicleId(null);
      void prefill({});
    }
  };

  const partyError = (p: Party, label: string): string | null => {
    if (p.name.trim().length < 2) return `Falta el nombre del ${label}`;
    if (!validateRut(p.rut)) return `${RUT_ERROR} (${label})`;
    return null;
  };

  const submit = async () => {
    const clean = plate.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    if (clean.length < 5) return toast.error("Indica la patente del vehículo");
    const error = partyError(buyer, "comprador") || partyError(seller, "vendedor");
    if (error) return toast.error(error);
    setSaving(true);
    try {
      const party = (p: Party) => ({
        name: p.name.trim(),
        rut: p.rut,
        email: p.email.trim() || null,
        phone: p.phone.trim() || null,
        type: p.type,
      });
      const response = await crmFetch("/api/crm/transfer-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: fixedLeadId || (source === "lead" && sourceId ? sourceId : null),
          vehicleId,
          plate: clean,
          vehicle,
          buyer: party(buyer),
          seller: party(seller),
          notes: notes.trim() || null,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(data?.error || "No pudimos registrar la solicitud");
        return;
      }
      setCreated(data.request as TransferRequest);
      startTransition(() => router.refresh());
    } catch (err) {
      const message = crmErrorMessage(err, "No pudimos conectar con el servidor");
      if (message) toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const close = () => {
    setOpen(false);
    reset();
  };

  const partyFields = (title: string, value: Party, set: (p: Party) => void) => (
    <fieldset className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border)] p-3">
      <legend className="px-1 text-xs font-semibold">{title}</legend>
      <FormField label="Nombre o razón social" required>
        <input className={fieldInputClass} value={value.name} maxLength={160} onChange={(e) => set({ ...value, name: e.target.value })} />
      </FormField>
      <div className="grid grid-cols-2 gap-2">
        <FormField label="RUT" required>
          <input className={fieldInputClass} value={value.rut} maxLength={12} onChange={(e) => set({ ...value, rut: formatRut(e.target.value) })} />
        </FormField>
        <FormField label="Teléfono">
          <input className={fieldInputClass} value={value.phone} maxLength={20} inputMode="tel" onChange={(e) => set({ ...value, phone: e.target.value })} />
        </FormField>
      </div>
      <FormField label="Correo">
        <input className={fieldInputClass} type="email" value={value.email} maxLength={160} onChange={(e) => set({ ...value, email: e.target.value.trim() })} />
      </FormField>
    </fieldset>
  );

  const options = source === "stock" ? vehicles : source === "acquisition" ? acquisitions : source === "lead" ? leads : [];

  return (
    <>
      <button type="button" onClick={show} className={triggerClassName}>
        <Plus className="h-4 w-4" />
        {triggerLabel}
      </button>
      {created ? (
        <FormDialog open={open} title="Solicitud registrada" description={`${created.folio} · Patente ${created.plate}`} submitLabel="Pagar después" onClose={close} onSubmit={close}>
          <p className="mb-3 text-sm">
            Paga el servicio ({fmtCLP(created.amountClp)}, IVA incluido). Al confirmarse el pago avisamos a Finmotor y un ejecutivo se
            pondrá en contacto para coordinar documentos y firma.
          </p>
          <TransferRequestPay requestId={created.id} amountClp={created.amountClp} plate={created.plate} mercadoPago={mercadoPago} bank={bank} backPath={backPath} />
          <p className="mt-3 text-[11px] text-[var(--muted-foreground)]">También puedes pagarla más tarde desde Transferencias.</p>
        </FormDialog>
      ) : (
        <FormDialog
          open={open}
          size="xl"
          title="Solicitar transferencia"
          description="Patente, comprador y vendedor. Contrato y documentos los coordina Finmotor dentro del trámite."
          submitLabel="Registrar solicitud"
          saving={saving}
          onClose={close}
          onSubmit={() => void submit()}
        >
          <div className="mb-4 flex items-center gap-3 rounded-[var(--radius-md)] bg-[var(--muted)] p-3">
            <ArrowRightLeft className="h-5 w-5 text-[var(--primary)]" />
            <div>
              <p className="text-xs font-medium">Servicio de transferencia Finmotor</p>
              <p className="text-sm font-semibold">{amountClp ? `${fmtCLP(amountClp)} IVA incluido` : "Precio vigente"} · MercadoPago o transferencia</p>
            </div>
          </div>
          {!fixedLeadId && (
            <div className="mb-4 grid gap-3 sm:grid-cols-[180px_1fr]">
              <FormField label="Partir desde">
                <select value={source} onChange={(e) => changeSource(e.target.value as Source)} className={fieldInputClass}>
                  <option value="stock">Auto de mi stock (venta)</option>
                  <option value="acquisition">Ingreso: compra o permuta</option>
                  <option value="lead">Lead / solicitud</option>
                  <option value="manual">Sin vínculo (a mano)</option>
                </select>
              </FormField>
              {source !== "manual" && (
                <FormField label="Seleccionar" hint={loadingPrefill ? "Cargando datos…" : "Completa los datos sugeridos; puedes corregirlos."}>
                  <select value={sourceId} onChange={(e) => pick(e.target.value)} className={fieldInputClass}>
                    <option value="">{options.length ? "Elegir…" : "No hay opciones disponibles"}</option>
                    {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                  </select>
                </FormField>
              )}
            </div>
          )}
          <div className="mb-4 grid gap-3 sm:grid-cols-4">
            <FormField label="Patente" required>
              <div className="relative">
                <input
                  className={`${fieldInputClass} font-mono uppercase`}
                  value={plate}
                  maxLength={8}
                  onChange={(e) => {
                    const next = e.target.value.toUpperCase();
                    setPlate(next);
                    if (plateKey(next) !== resolved.current) {
                      setVehicleId(null);
                      setLookup("idle");
                    }
                  }}
                />
                {lookup === "loading" && <Loader2 className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[var(--muted-foreground)]" />}
              </div>
            </FormField>
            <FormField label="Marca">
              <input className={fieldInputClass} value={vehicle.brand ?? ""} maxLength={80} onChange={(e) => setVehicle({ ...vehicle, brand: e.target.value })} />
            </FormField>
            <FormField label="Modelo">
              <input className={fieldInputClass} value={vehicle.model ?? ""} maxLength={120} onChange={(e) => setVehicle({ ...vehicle, model: e.target.value })} />
            </FormField>
            <FormField label="Año">
              <input
                className={fieldInputClass}
                value={vehicle.year ?? ""}
                inputMode="numeric"
                maxLength={4}
                onChange={(e) => setVehicle({ ...vehicle, year: Number(e.target.value.replace(/\D/g, "")) || undefined })}
              />
            </FormField>
          </div>
          {lookup !== "idle" && lookup !== "loading" && (
            <p
              className={`-mt-2 mb-3 text-xs ${lookup === "notfound" ? "text-[var(--fm-badge-warn-fg,#8a6a13)]" : "text-[var(--fm-green-600,#387D09)]"}`}
            >
              {lookup === "stock"
                ? "Unidad de tu stock: vinculada a la solicitud y datos cargados desde la ficha."
                : lookup === "registry"
                  ? `Auto fuera de tu stock: datos cargados desde el registro${vehicle.color || vehicle.vin ? ` (${[vehicle.color, vehicle.vin && `VIN ${vehicle.vin}`].filter(Boolean).join(" · ")})` : ""}. Revísalos.`
                  : "No encontramos datos para esta patente. Completa marca, modelo y año."}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {partyFields("Comprador", buyer, setBuyer)}
            {partyFields("Vendedor", seller, setSeller)}
          </div>
          <div className="mt-3">
            <FormField label="Observaciones para Finmotor">
              <textarea className={fieldInputClass} rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </FormField>
          </div>
        </FormDialog>
      )}
    </>
  );
}
