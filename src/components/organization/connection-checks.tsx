"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, PlugZap, XCircle } from "lucide-react";
import { crmFetch } from "@/lib/api/crm-fetch";

export type ConnectionCheck = { key: string; label: string; ok: boolean | null; detail: string };
export type ConnectionResult = { ok: boolean; checks: ConnectionCheck[]; at?: string | null };

/** Lista de chequeos de una prueba de conexión: verde ok, ámbar revisar, rojo falla. */
export function ConnectionChecks({ result }: { result: ConnectionResult }) {
  return (
    <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--muted)]/30 p-3">
      <p className={`flex items-center gap-1.5 text-xs font-semibold ${result.ok ? "text-green-700" : "text-red-700"}`}>
        {result.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
        {result.ok ? "Conexión OK" : "La conexión tiene problemas"}
        {result.at && (
          <span className="font-normal text-[var(--muted-foreground)]">· {new Date(result.at).toLocaleString("es-CL")}</span>
        )}
      </p>
      <ul className="space-y-1">
        {result.checks.map((check) => (
          <li key={check.key} className="flex items-start gap-2 text-xs">
            {check.ok === true ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green-600" />
            ) : check.ok === false ? (
              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
            ) : (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
            )}
            <span>
              <span className="font-medium">{check.label}:</span>{" "}
              <span className="text-[var(--muted-foreground)]">{check.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Botón "Probar conexión" + resultado, para un endpoint POST /api/crm/channels/<path>. */
export function TestConnection({ path, label = "Probar conexión", disabled = false }: { path: string; label?: string; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ConnectionResult | null>(null);
  const [error, setError] = useState("");

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await crmFetch(`/api/crm/channels/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok && !Array.isArray(data?.checks)) {
        setResult(null);
        setError(data?.error || "No pudimos probar la conexión.");
        return;
      }
      setResult({ ok: Boolean(data.ok), checks: data.checks ?? [], at: new Date().toISOString() });
    } catch {
      setError("No pudimos contactar al servidor.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={run}
        disabled={busy || disabled}
        className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-1.5 text-xs disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
        {label}
      </button>
      {error && <p className="text-xs text-red-700" role="alert">{error}</p>}
      {result && <ConnectionChecks result={result} />}
    </div>
  );
}
