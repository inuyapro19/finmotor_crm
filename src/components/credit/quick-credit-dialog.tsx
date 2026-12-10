"use client";

/**
 * "Simular crédito" desde el stock: el agente elige la unidad, carga los datos del cliente y
 * listo. Por detrás el backend crea (o reutiliza) el lead del cliente para esa unidad y lo
 * envía a evaluación — lo mismo que crear el lead y usar su pestaña de financiamiento, en un
 * solo paso. Existe porque las automotoras intentaban pedir el crédito desde la web con su
 * propia cuenta, y la web lo rechaza (el auto es de ellas).
 *
 * La cuota que se muestra es referencial: el backend recalcula monto y cuota desde el precio
 * de la unidad; del navegador sólo viajan pie y plazo.
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banknote, CheckCircle2, Loader2, Search } from "lucide-react";
import { toast } from "sonner";

import { FormDialog, FormField, fieldInputClass } from "@/components/ui/form-dialog";
import { CurrencyInput } from "@/components/ui/currency-input";
import { crmErrorMessage, crmFetch } from "@/lib/api/crm-fetch";
import { fmtCLP, fmtPlate } from "@/lib/format";
import { RUT_ERROR, formatRut, validateRut } from "@/lib/rut";

/** Misma tasa y plazos que el simulador público y la pestaña de financiamiento del lead. */
const MONTHLY_RATE = 0.021;
const TERMS = [12, 24, 36, 48];

const EMPLOYMENT = [
  { value: "dependent", label: "Dependiente" },
  { value: "independent", label: "Independiente" },
  { value: "retired", label: "Jubilado / pensionado" },
  { value: "other", label: "Otro" },
];

export type QuickCreditVehicle = { id: string; label: string; patent: string | null; price: number | null };

function monthlyPayment(amount: number, term: number): number {
  if (amount <= 0 || term <= 0) return 0;
  return Math.round((amount * MONTHLY_RATE) / (1 - (1 + MONTHLY_RATE) ** -term));
}

function maxBirthDate(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 18);
  return d.toISOString().slice(0, 10);
}

export function QuickCreditButton({
  vehicle,
  compact = false,
  primary = false,
}: {
  vehicle?: QuickCreditVehicle;
  compact?: boolean;
  /** Botón destacado (cabecera de Créditos). */
  primary?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={vehicle ? `Simular crédito para ${vehicle.patent ?? vehicle.label}` : "Simular crédito"}
          title="Simular crédito"
          className="inline-flex rounded-md border border-[var(--border)] bg-white p-2 hover:border-[var(--primary)]"
        >
          <Banknote className="h-3.5 w-3.5" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={primary
            ? "inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--fm-green-700)]"
            : "inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--border)] bg-white px-3.5 text-sm font-medium transition hover:border-[var(--primary)]"}
        >
          <Banknote className="h-4 w-4" />
          {primary ? "Nueva simulación de crédito" : "Simular crédito"}
        </button>
      )}
      {open && <QuickCreditDialog vehicle={vehicle} onClose={() => setOpen(false)} />}
    </>
  );
}

function QuickCreditDialog({ vehicle: initial, onClose }: { vehicle?: QuickCreditVehicle; onClose: () => void }) {
  const router = useRouter();
  const [vehicle, setVehicle] = useState<QuickCreditVehicle | null>(initial ?? null);
  // Precio negociado: parte en el publicado y el agente lo puede ajustar.
  const [priceInput, setPriceInput] = useState<number | null>(initial?.price ?? null);
  const pickVehicle = (v: QuickCreditVehicle) => {
    setVehicle(v);
    setPriceInput(v.price);
    setDown(null);
  };
  const [q, setQ] = useState("");
  const [results, setResults] = useState<QuickCreditVehicle[]>([]);
  const [searching, setSearching] = useState(false);
  const seq = useRef(0);

  const [name, setName] = useState("");
  const [rut, setRut] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [employment, setEmployment] = useState("");
  const [income, setIncome] = useState<number | null>(null);
  const [down, setDown] = useState<number | null>(null);
  const [term, setTerm] = useState(36);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ leadId: string; created: boolean } | null>(null);

  // Buscador del stock sólo cuando se abrió sin unidad (desde la cabecera).
  useEffect(() => {
    if (initial) return;
    const current = ++seq.current;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set("q", q.trim());
        const res = await crmFetch(`/api/crm/vehicles?${params.toString()}`, { cache: "no-store" });
        const data = (await res.json().catch(() => ({}))) as { items?: QuickCreditVehicle[] };
        if (current === seq.current) setResults((data.items ?? []).filter((v) => (v.price ?? 0) > 0).slice(0, 8));
      } catch {
        if (current === seq.current) setResults([]);
      } finally {
        if (current === seq.current) setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [q, initial]);

  const price = priceInput ?? 0;
  const amount = Math.max(price - (down ?? 0), 0);
  const quota = monthlyPayment(amount, term);

  const submit = async () => {
    if (done) return onClose();
    if (!vehicle) return toast.error("Elige la unidad que le estás cotizando");
    if (price <= 0) return toast.error("Ingresa el precio de venta");
    if (name.trim().length < 2) return toast.error("Falta el nombre del cliente");
    if (!validateRut(rut)) return toast.error(RUT_ERROR);
    if (!phone.trim() && !email.trim()) return toast.error("Ingresa al menos un teléfono o un correo del cliente");
    if (!birthDate) return toast.error("Falta la fecha de nacimiento: la financiera la exige para cursar el crédito");
    if (birthDate > maxBirthDate()) return toast.error("El cliente debe ser mayor de edad");
    if (amount <= 0) return toast.error("Con ese pie no queda nada por financiar");
    setSaving(true);
    try {
      const res = await crmFetch("/api/crm/leads/quick-credit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId: vehicle.id,
          contactName: name,
          rut,
          contactPhone: phone,
          contactEmail: email,
          birthDate,
          employmentType: employment || null,
          monthlyIncome: income,
          termMonths: term,
          downPayment: down ?? 0,
          price: vehicle.price && price !== vehicle.price ? price : null,
          notes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "No pudimos enviar la evaluación");
        return;
      }
      setDone({ leadId: String(data.leadId), created: Boolean(data.leadCreated) });
      toast.success("Crédito enviado a evaluación");
      router.refresh();
    } catch (error) {
      const message = crmErrorMessage(error, "No pudimos conectar con el servidor");
      if (message) toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  if (done) {
    return (
      <FormDialog open title="Crédito enviado a evaluación" submitLabel="Listo" onClose={onClose} onSubmit={onClose}>
        <div className="flex items-start gap-3 rounded-[var(--radius-md)] bg-[var(--muted)]/50 p-3 text-sm">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--primary)]" />
          <p>
            {done.created ? "Creamos la solicitud de " : "Usamos la solicitud que ya existía de "}
            <b>{name.trim()}</b> para {vehicle?.label} y quedó <b>En financiamiento</b>. Las propuestas de las
            financieras llegan a esa solicitud y a la sección Créditos.
          </p>
        </div>
        <Link href={`/solicitudes/${done.leadId}`} className="block text-center text-sm font-medium text-[var(--primary)] underline">
          Ver la solicitud del cliente
        </Link>
      </FormDialog>
    );
  }

  const pct = price > 0 ? Math.round(((down ?? 0) / price) * 100) : 0;
  const burden = income && income > 0 && quota > 0 ? Math.round((quota / income) * 100) : null;
  const burdenTone = burden == null ? "" : burden <= 25 ? "text-emerald-700 bg-emerald-50" : burden <= 35 ? "text-amber-800 bg-amber-50" : "text-red-700 bg-red-50";

  return (
    <FormDialog
      open
      size="xl"
      title="Simular crédito"
      description="Mueve precio, pie y plazo con el cliente delante; al enviar se crea su solicitud y va a las financieras."
      submitLabel="Enviar a evaluación"
      saving={saving}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      <div className="grid gap-5 md:grid-cols-2">
        {/* ── Simulador ─────────────────────────────── */}
        <div className="space-y-3">
          <FormField label="Unidad" required>
            {vehicle ? (
              <div className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2 text-sm">
                <span className="min-w-0 truncate">
                  <b>{vehicle.label}</b>
                  {vehicle.patent ? ` · ${fmtPlate(vehicle.patent)}` : ""}
                </span>
                {!initial && (
                  <button type="button" onClick={() => setVehicle(null)} className="shrink-0 text-xs text-[var(--primary)] underline">
                    Cambiar
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Busca por patente, marca o modelo"
                    className={`${fieldInputClass} pl-9`}
                    autoFocus
                  />
                </div>
                <div className="max-h-48 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)]">
                  {searching && <p className="flex items-center gap-2 px-3 py-2 text-xs text-[var(--muted-foreground)]"><Loader2 className="h-3.5 w-3.5 animate-spin" />Buscando…</p>}
                  {!searching && results.length === 0 && <p className="px-3 py-2 text-xs text-[var(--muted-foreground)]">Sin unidades con precio para esa búsqueda.</p>}
                  {!searching && results.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => pickVehicle(v)}
                      className="flex w-full items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2 text-left text-xs last:border-0 hover:bg-[var(--muted)]"
                    >
                      <span className="min-w-0 truncate"><b>{v.label}</b>{v.patent ? ` · ${fmtPlate(v.patent)}` : ""}</span>
                      <span className="shrink-0 tabular-nums">{fmtCLP(v.price)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </FormField>

          <FormField
            label="Precio de venta"
            hint={vehicle?.price && price !== vehicle.price ? `Precio publicado ${fmtCLP(vehicle.price)} · se guarda el negociado` : "Puedes ajustarlo si negociaron otro precio."}
          >
            <CurrencyInput value={priceInput} onChange={setPriceInput} placeholder="0" />
          </FormField>

          <div>
            <div className="mb-1.5 flex items-baseline justify-between text-xs font-medium">
              <span>Pie</span>
              <span className="tabular-nums text-[var(--muted-foreground)]">{pct}% del precio</span>
            </div>
            <input
              type="range"
              min={0}
              max={80}
              step={5}
              value={Math.min(pct, 80)}
              disabled={price <= 0}
              onChange={(e) => setDown(Math.round((price * Number(e.target.value)) / 100))}
              className="mb-2 w-full accent-[var(--primary)]"
              aria-label="Porcentaje de pie"
            />
            <CurrencyInput value={down} onChange={setDown} placeholder="0" />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium">Plazo · toca para elegir</span>
            <div className="grid grid-cols-4 gap-1.5">
              {TERMS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTerm(t)}
                  className={`rounded-[var(--radius-md)] border px-2 py-2 text-center transition-colors ${t === term ? "border-[var(--fm-navy)] bg-[var(--fm-navy)] text-white" : "border-[var(--border)] hover:border-[var(--primary)]"}`}
                >
                  <span className="block text-xs font-semibold">{t} meses</span>
                  <span className={`block text-[11px] tabular-nums ${t === term ? "text-white/80" : "text-[var(--muted-foreground)]"}`}>{fmtCLP(monthlyPayment(amount, t))}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--muted)]/40 p-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-xs text-[var(--muted-foreground)]">Cuota mensual estimada</span>
              <span className="text-2xl font-semibold tabular-nums text-[var(--primary)]">{fmtCLP(quota)}</span>
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-[var(--border)] pt-2 text-[11px]">
              <dt className="text-[var(--muted-foreground)]">Monto a financiar</dt><dd className="text-right tabular-nums">{fmtCLP(amount)}</dd>
              <dt className="text-[var(--muted-foreground)]">Total en cuotas</dt><dd className="text-right tabular-nums">{fmtCLP(quota * term)}</dd>
            </dl>
            {burden != null && (
              <p className={`mt-2 rounded px-2 py-1 text-[11px] font-medium ${burdenTone}`}>
                La cuota es el {burden}% de la renta declarada
                {burden <= 25 ? " · holgado" : burden <= 35 ? " · ajustado" : " · probablemente lo rechacen: sube el pie o el plazo"}
              </p>
            )}
            <p className="mt-2 text-[10px] text-[var(--muted-foreground)]">
              Tasa referencial {(MONTHLY_RATE * 100).toLocaleString("es-CL")}% mensual. La cuota final la fija la financiera.
            </p>
          </div>
        </div>

        {/* ── Cliente ─────────────────────────────── */}
        <div className="space-y-3">
          <FormField label="Nombre del cliente" required>
            <input value={name} onChange={(e) => setName(e.target.value)} className={fieldInputClass} placeholder="Nombre y apellido" maxLength={120} />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="RUT" required>
              <input value={rut} onChange={(e) => setRut(formatRut(e.target.value))} className={fieldInputClass} placeholder="12.345.678-9" maxLength={12} />
            </FormField>
            <FormField label="Fecha de nacimiento" required>
              <input type="date" value={birthDate} max={maxBirthDate()} onChange={(e) => setBirthDate(e.target.value)} className={fieldInputClass} />
            </FormField>
            <FormField label="Teléfono / WhatsApp">
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className={fieldInputClass} placeholder="+56 9 1234 5678" inputMode="tel" maxLength={20} />
            </FormField>
            <FormField label="Correo" hint="Ahí le llegan las propuestas.">
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={fieldInputClass} placeholder="cliente@correo.cl" />
            </FormField>
            <FormField label="Situación laboral">
              <select value={employment} onChange={(e) => setEmployment(e.target.value)} className={fieldInputClass}>
                <option value="">Sin indicar</option>
                {EMPLOYMENT.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </FormField>
            <FormField label="Renta líquida mensual" hint="Con la renta se calcula cuánto pesa la cuota.">
              <CurrencyInput value={income} onChange={setIncome} placeholder="0" />
            </FormField>
          </div>
          <FormField label="Nota para la financiera">
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={`${fieldInputClass} resize-none`} placeholder="Opcional: antigüedad laboral, otros créditos…" />
          </FormField>
        </div>
      </div>
    </FormDialog>
  );
}
