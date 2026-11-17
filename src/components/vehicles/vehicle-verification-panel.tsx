"use client";

/**
 * Verificación de la unidad por MIA.
 *
 * MIA cruza un informe histórico con la ficha (patente, VIN, motor, marca, modelo y año) y la
 * marca como verificada por 90 días si todo calza y no hay encargo por robo. El informe puede ser
 * el histórico Finmotor ya emitido para la patente o un PDF de cualquier proveedor.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleHelp, FileUp, Loader2, ShieldCheck, ShieldOff, XCircle } from "lucide-react";
import { toast } from "sonner";

import { Panel } from "@/components/ui/primitives";
import { crmErrorMessage, crmFetch } from "@/lib/api/crm-fetch";

type Check = { field: string; label: string; vehicle: string | number | null; report: string | number | null; result: "match" | "mismatch" | "missing" };
type Verification = {
  status: "VALID" | "REJECTED" | "REVIEW" | "EXPIRED" | string;
  verified: boolean;
  source: string | null;
  provider: string | null;
  reportDate: string | null;
  expiresAt: string | null;
  checks: Check[];
  blocking: string[];
  hasTheftReport: boolean | null;
  hasLiens: boolean | null;
  hasFines: boolean | null;
  ownerHistory: number | null;
  createdAt: string | null;
};
type FinmotorReport = { orderId: string; issuedAt: string | null } | null;

const fmtDate = (value: string | null) =>
  value ? new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" }) : "—";

const STATUS: Record<string, { label: string; tone: string; Icon: typeof ShieldCheck }> = {
  VALID: { label: "Verificado por MIA", tone: "border-[var(--primary)] bg-[var(--accent)] text-[var(--primary)]", Icon: ShieldCheck },
  REJECTED: { label: "No verificado", tone: "border-red-300 bg-red-50 text-red-700", Icon: ShieldOff },
  REVIEW: { label: "En revisión", tone: "border-amber-300 bg-amber-50 text-amber-800", Icon: CircleHelp },
  EXPIRED: { label: "Verificación vencida", tone: "border-amber-300 bg-amber-50 text-amber-800", Icon: ShieldOff },
};

function Flag({ label, value, okText, badText }: { label: string; value: boolean | null; okText: string; badText: string }) {
  const bad = value === true;
  return (
    <div className={`rounded-md border px-3 py-2 ${bad ? "border-amber-300 bg-amber-50" : "border-[var(--border)]"}`}>
      <p className="text-[10px] text-[var(--muted-foreground)]">{label}</p>
      <p className={`text-xs font-medium ${bad ? "text-amber-800" : ""}`}>{value == null ? "Sin dato" : bad ? badText : okText}</p>
    </div>
  );
}

export function VehicleVerificationPanel({ vehicleId, patent, canEdit }: { vehicleId: string; patent: string | null; canEdit: boolean }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"report" | "upload" | null>(null);
  const [verification, setVerification] = useState<Verification | null>(null);
  const [finmotorReport, setFinmotorReport] = useState<FinmotorReport>(null);

  useEffect(() => {
    let cancelled = false;
    crmFetch(`/api/crm/vehicles/${vehicleId}/verification`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setVerification(data.verification);
        setFinmotorReport(data.finmotorReport);
      })
      .catch(() => undefined)
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [vehicleId]);

  const run = async (kind: "report" | "upload", file?: File) => {
    setBusy(kind);
    try {
      let init: RequestInit = { method: "POST" };
      if (file) {
        const body = new FormData();
        body.set("file", file, file.name);
        init = { method: "POST", body };
      }
      const response = await crmFetch(`/api/crm/vehicles/${vehicleId}/verification`, init);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(data?.error || "MIA no pudo verificar la unidad");
        return;
      }
      const result = data.verification as Verification;
      setVerification(result);
      if (result.verified) toast.success("MIA verificó la unidad: los datos coinciden con el informe");
      else if (result.status === "REVIEW") toast.warning("MIA no pudo confirmar la unidad con este informe");
      else toast.error("MIA no verificó la unidad: revisa los datos que no coinciden");
      router.refresh();
    } catch (error) {
      const message = crmErrorMessage(error, "No pudimos conectar con MIA");
      if (message) toast.error(message);
    } finally {
      setBusy(null);
    }
  };

  const status = verification ? STATUS[verification.status] ?? STATUS.REVIEW : null;

  return (
    <Panel title="Verificación" subtitle="MIA cruza el informe histórico con la ficha">
      <div className="space-y-3 p-4 text-xs">
        {loading ? (
          <p className="flex items-center gap-2 text-[var(--muted-foreground)]"><Loader2 className="h-3.5 w-3.5 animate-spin" />Cargando…</p>
        ) : verification && status ? (
          <div className={`rounded-lg border p-3 ${status.tone}`}>
            <p className="flex items-center gap-2 text-sm font-semibold"><status.Icon className="h-4 w-4 shrink-0" />{status.label}</p>
            <p className="mt-1 text-[11px] opacity-80">
              Informe {verification.provider ? `de ${verification.provider} ` : ""}del {fmtDate(verification.reportDate)}
              {verification.verified && verification.expiresAt ? ` · vigente hasta el ${fmtDate(verification.expiresAt)}` : ""}
            </p>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-[var(--border)] p-3">
            <p className="flex items-center gap-2 text-sm font-semibold"><ShieldOff className="h-4 w-4 text-[var(--muted-foreground)]" />Sin verificar</p>
            <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">Con un informe histórico vigente, MIA marca la unidad como verificada y el sello aparece en el marketplace.</p>
          </div>
        )}

        {verification && verification.blocking.length > 0 && (
          <ul className="space-y-1">
            {verification.blocking.map((reason) => (
              <li key={reason} className="flex gap-2 text-red-700"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{reason}</li>
            ))}
          </ul>
        )}

        {verification && verification.checks.length > 0 && (
          <div className="divide-y divide-[var(--border)] rounded-md border border-[var(--border)]">
            {verification.checks.map((check) => (
              <div key={check.field} className="grid grid-cols-[18px_1fr] gap-2 px-3 py-2">
                {check.result === "match" ? <CheckCircle2 className="h-4 w-4 text-[var(--primary)]" />
                  : check.result === "mismatch" ? <XCircle className="h-4 w-4 text-red-600" />
                  : <CircleHelp className="h-4 w-4 text-[var(--muted-foreground)]" />}
                <div className="min-w-0">
                  <p className="font-medium">{check.label}</p>
                  <p className="truncate text-[11px] text-[var(--muted-foreground)]">
                    Ficha: <span className="font-mono">{check.vehicle ?? "—"}</span> · Informe: <span className="font-mono">{check.report ?? "—"}</span>
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {verification && (
          <div className="grid grid-cols-2 gap-2">
            <Flag label="Encargo por robo" value={verification.hasTheftReport} okText="Sin encargo" badText="Registra encargo" />
            <Flag label="Prendas" value={verification.hasLiens} okText="No registra" badText="Registra prenda" />
            <Flag label="Multas" value={verification.hasFines} okText="Sin multas" badText="Multas impagas" />
            <div className="rounded-md border border-[var(--border)] px-3 py-2">
              <p className="text-[10px] text-[var(--muted-foreground)]">Dueños</p>
              <p className="text-xs font-medium">{verification.ownerHistory ?? "Sin dato"}</p>
            </div>
          </div>
        )}

        {canEdit && (
          <div className="space-y-2 border-t border-[var(--border)] pt-3">
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void run("upload", file);
              }}
            />
            {finmotorReport && (
              <button
                type="button"
                onClick={() => run("report")}
                disabled={busy !== null}
                className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[var(--primary)] px-3 py-2.5 text-sm font-medium text-white disabled:opacity-60"
              >
                {busy === "report" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                Verificar con el informe Finmotor del {fmtDate(finmotorReport.issuedAt)}
              </button>
            )}
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={busy !== null}
              className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2.5 text-sm font-medium disabled:opacity-60"
            >
              {busy === "upload" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
              {busy === "upload" ? "MIA está leyendo el informe…" : "Subir informe histórico (PDF)"}
            </button>
            {!finmotorReport && (
              <Link href={`/informes/create${patent ? `?patente=${encodeURIComponent(patent)}` : ""}`} className="block text-center text-[11px] text-[var(--primary)] underline">
                ¿No tienes informe? Solicita el histórico Finmotor de esta patente
              </Link>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}
