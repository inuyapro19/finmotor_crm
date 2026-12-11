"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, Eye, EyeOff, Loader2, MessageCircle, PlugZap, Save, Unplug } from "lucide-react";
import { toast } from "sonner";
import { crmFetch } from "@/lib/api/crm-fetch";
import { ConnectionChecks, type ConnectionCheck, type ConnectionResult } from "@/components/organization/connection-checks";

type Provider = "meta" | "kapso";
type AgentMode = "off" | "lead_only" | "mia";

const AGENT_MODES: { value: AgentMode; label: string; detail: string }[] = [
  { value: "off", label: "Nadie automático", detail: "Los mensajes quedan guardados; un cliente nuevo no abre lead solo." },
  { value: "lead_only", label: "Registrar el lead", detail: "Cada cliente nuevo abre un lead asignado a tu equipo; responden tus ejecutivos." },
  { value: "mia", label: "MIA responde", detail: "MIA conversa con IA usando tu stock y te pasa el cliente cuando pide crédito, visita o una persona." },
];
const PAUSES = [15, 30, 60, 120, 240, 480, 1440];
type WhatsAppState = {
  connected: boolean;
  enabled?: boolean;
  provider?: Provider;
  phoneNumberId?: string;
  wabaId?: string | null;
  displayPhone?: string | null;
  verifiedName?: string | null;
  tokenLast4?: string | null;
  agentMode?: AgentMode;
  agentPauseMinutes?: number;
  lastTest?: { at: string | null; ok: boolean | null; checks: ConnectionCheck[] } | null;
};

const input = "w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)]";
const button = "inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2 text-xs disabled:opacity-50";

async function call(path: string, method: string, body?: unknown) {
  const response = await crmFetch(`/api/crm/channels/${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, data };
}

/**
 * WhatsApp Business de la automotora: su propio número (Meta Cloud API o Kapso). Los mensajes
 * que reciba ese número se vinculan a los leads de esta automotora.
 */
export function WhatsAppChannel() {
  const [state, setState] = useState<WhatsAppState | null>(null);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [provider, setProvider] = useState<Provider>("meta");
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [token, setToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [result, setResult] = useState<ConnectionResult | null>(null);
  const [error, setError] = useState("");
  const [miaEnabled, setMiaEnabled] = useState(false);

  const load = useCallback(async () => {
    const { ok, data } = await call("whatsapp", "GET");
    if (!ok) {
      setError(data?.error || "No pudimos cargar WhatsApp.");
      return;
    }
    const channel = data.channel as WhatsAppState;
    setState(channel);
    setWebhookUrl(data.webhookUrl || "");
    setMiaEnabled(Boolean(data.miaEnabled));
    if (channel.connected) {
      setProvider(channel.provider ?? "meta");
      setPhoneNumberId(channel.phoneNumberId ?? "");
      setWabaId(channel.wabaId ?? "");
      if (channel.lastTest?.at) setResult({ ok: Boolean(channel.lastTest.ok), checks: channel.lastTest.checks ?? [], at: channel.lastTest.at });
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        await load();
      } catch {
        if (active) setError("No pudimos cargar WhatsApp.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [load]);

  const payload = () => ({
    provider,
    phoneNumberId: phoneNumberId.trim() || null,
    wabaId: wabaId.trim() || null,
    accessToken: token.trim() || null,
  });

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError("");
    try {
      await fn();
    } catch {
      setError("No pudimos contactar al servidor.");
    } finally {
      setBusy(null);
    }
  };

  const test = () =>
    run("test", async () => {
      const { ok, data } = await call("whatsapp/test", "POST", payload());
      if (!ok && !Array.isArray(data?.checks)) return setError(data?.error || "No pudimos probar la conexión.");
      setResult({ ok: Boolean(data.ok), checks: data.checks ?? [], at: new Date().toISOString() });
    });

  const save = () =>
    run("save", async () => {
      const { ok, data } = await call("whatsapp", "PUT", payload());
      if (Array.isArray(data?.checks)) setResult({ ok: Boolean(data.ok ?? ok), checks: data.checks, at: new Date().toISOString() });
      if (!ok) return setError(data?.error || "No pudimos guardar.");
      setToken("");
      setShowToken(false);
      setEditing(false);
      setState(data.channel);
      toast.success("WhatsApp conectado.");
    });

  const disconnect = () =>
    run("delete", async () => {
      const { ok, data } = await call("whatsapp", "DELETE");
      if (!ok) return setError(data?.error || "No pudimos desconectar.");
      setState({ connected: false });
      setResult(null);
      setPhoneNumberId("");
      setWabaId("");
      toast.success("Número desconectado.");
    });

  const saveAgent = (patch: { mode: AgentMode; pauseMinutes?: number }) =>
    run("agent", async () => {
      const { ok, data } = await call("whatsapp/agent", "PUT", patch);
      if (!ok) return setError(data?.error || "No pudimos guardar quién atiende.");
      setState(data.whatsapp);
      toast.success("Listo, actualizamos quién atiende tu WhatsApp.");
    });

  if (loading) return <p className="px-4 py-4 text-xs" role="status">Cargando WhatsApp…</p>;

  const connected = Boolean(state?.connected);
  const showForm = !connected || editing;

  return (
    <div className="space-y-4 px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${connected ? "bg-green-100 text-green-700" : "bg-[var(--muted)] text-[var(--muted-foreground)]"}`}>
            <MessageCircle className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-medium">WhatsApp Business</p>
            {connected ? (
              <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                {state?.displayPhone ?? "—"} · {state?.verifiedName ?? "sin nombre verificado"} ·{" "}
                {state?.provider === "kapso" ? "vía Kapso" : "Meta Cloud API"} · token ••••{state?.tokenLast4}
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                Conecta el número de tu automotora: los mensajes de tus clientes quedan en su lead.
              </p>
            )}
          </div>
        </div>
        {connected && !editing && (
          <div className="flex flex-wrap gap-2">
            <button className={button} disabled={!!busy} onClick={test}>
              {busy === "test" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />} Probar conexión
            </button>
            <button className={button} disabled={!!busy} onClick={() => setEditing(true)}>Editar</button>
            <button className={button} disabled={!!busy} onClick={disconnect}>
              {busy === "delete" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unplug className="h-3.5 w-3.5" />} Desconectar
            </button>
          </div>
        )}
      </div>

      {connected && !editing && (
        <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border)] p-3">
          <div>
            <p className="text-sm font-medium">¿Quién atiende tu WhatsApp?</p>
            <p className="text-xs text-[var(--muted-foreground)]">Puedes cambiarlo cuando quieras; tus ejecutivos siempre pueden responder desde la ficha del lead.</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {AGENT_MODES.map((m) => {
              const locked = m.value === "mia" && !miaEnabled;
              const selected = (state?.agentMode ?? "off") === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  disabled={!!busy || locked}
                  onClick={() => saveAgent({ mode: m.value })}
                  aria-pressed={selected}
                  className={`rounded-[var(--radius-md)] border p-3 text-left text-xs disabled:cursor-not-allowed disabled:opacity-60 ${selected ? "border-[var(--primary)] bg-[var(--accent)]" : "border-[var(--border)]"}`}
                >
                  <span className="block text-sm font-medium">
                    {m.label} {busy === "agent" && selected ? <Loader2 className="inline h-3.5 w-3.5 animate-spin" /> : null}
                  </span>
                  <span className="mt-1 block text-[var(--muted-foreground)]">{locked ? "Pide a Finmotor que active MIA para tu automotora." : m.detail}</span>
                </button>
              );
            })}
          </div>
          {state?.agentMode === "mia" && (
            <label className="flex flex-wrap items-center gap-2 text-xs">
              Si un ejecutivo responde, MIA se calla con ese cliente durante
              <select
                className={`${input} w-auto`}
                disabled={!!busy}
                value={state?.agentPauseMinutes ?? 120}
                onChange={(e) => saveAgent({ mode: "mia", pauseMinutes: Number(e.target.value) })}
              >
                {PAUSES.map((m) => (
                  <option key={m} value={m}>
                    {m < 60 ? `${m} minutos` : m === 1440 ? "1 día" : `${m / 60} ${m === 60 ? "hora" : "horas"}`}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      {showForm && (
        <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border)] p-3">
          <div className="flex flex-wrap gap-2 text-xs">
            {(["meta", "kapso"] as Provider[]).map((p) => (
              <label key={p} className={`flex cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 ${provider === p ? "border-[var(--primary)] bg-[var(--accent)]" : "border-[var(--border)]"}`}>
                <input type="radio" name="wa-provider" checked={provider === p} onChange={() => setProvider(p)} />
                {p === "meta" ? "Meta (WhatsApp Cloud API)" : "Kapso"}
              </label>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs font-medium">
              Phone number ID
              <input className={input} inputMode="numeric" value={phoneNumberId} onChange={(e) => setPhoneNumberId(e.target.value.replace(/\D/g, ""))} placeholder="Ej.: 123456789012345" />
              <span className="block font-normal text-[var(--muted-foreground)]">
                {provider === "meta" ? "WhatsApp Manager → Configuración de la API (no es el número de teléfono)." : "En Kapso: Phone numbers → ID del número."}
              </span>
            </label>
            {provider === "meta" && (
              <label className="block space-y-1 text-xs font-medium">
                ID de la cuenta de WhatsApp Business (WABA)
                <input className={input} inputMode="numeric" value={wabaId} onChange={(e) => setWabaId(e.target.value.replace(/\D/g, ""))} placeholder="Opcional, recomendado" />
                <span className="block font-normal text-[var(--muted-foreground)]">Permite verificar que los mensajes entrantes lleguen al CRM.</span>
              </label>
            )}
            <label className="block space-y-1 text-xs font-medium sm:col-span-2">
              {provider === "meta" ? "Token de acceso permanente" : "API key de Kapso"}
              <span className="flex gap-2">
                <input
                  className={`${input} font-mono`}
                  type={showToken ? "text" : "password"}
                  autoComplete="off"
                  spellCheck={false}
                  value={token}
                  onChange={(e) => setToken(e.target.value.replace(/\s/g, ""))}
                  placeholder={connected && state?.provider === provider ? `Guardado (••••${state?.tokenLast4}) — pega uno nuevo para reemplazar` : ""}
                />
                <button type="button" className={button} onClick={() => setShowToken(!showToken)} aria-label={showToken ? "Ocultar" : "Mostrar"}>
                  {showToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </span>
              <span className="block font-normal text-[var(--muted-foreground)]">
                {provider === "meta"
                  ? "Business Settings → Usuarios del sistema → Generar token, con permisos whatsapp_business_messaging y whatsapp_business_management y sin vencimiento. Se guarda cifrado."
                  : "Kapso → Settings → API keys. Se guarda cifrada."}
              </span>
            </label>
          </div>

          {provider === "meta" && webhookUrl && (
            <div className="space-y-1 rounded-[var(--radius-md)] bg-[var(--muted)]/40 p-2.5 text-[11px] text-[var(--muted-foreground)]">
              <p>
                <span className="font-medium text-[var(--foreground)]">Recepción de mensajes:</span> la cuenta debe estar suscrita a la app de Finmotor.
                La prueba de conexión te dice si ya lo está. URL del webhook de Finmotor:
              </p>
              <p className="flex items-center gap-2 font-mono text-[var(--foreground)]">
                {webhookUrl}
                <button type="button" aria-label="Copiar URL" onClick={() => navigator.clipboard?.writeText(webhookUrl).then(() => toast.success("URL copiada"))}>
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button className={button} disabled={!!busy || !phoneNumberId} onClick={test}>
              {busy === "test" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />} Probar conexión
            </button>
            <button
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--primary)] px-3.5 py-2 text-xs font-medium text-white disabled:opacity-60"
              disabled={!!busy || !phoneNumberId || (!token && !(connected && state?.provider === provider))}
              onClick={save}
            >
              {busy === "save" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Guardar conexión
            </button>
            {editing && (
              <button className={button} disabled={!!busy} onClick={() => { setEditing(false); setToken(""); }}>Cancelar</button>
            )}
          </div>
          <p className="text-[11px] text-[var(--muted-foreground)]">Al guardar probamos la conexión: si el token o el número no responden, no se guarda.</p>
        </div>
      )}

      {error && <p className="text-xs text-red-700" role="alert">{error}</p>}
      {result && <ConnectionChecks result={result} />}
    </div>
  );
}
