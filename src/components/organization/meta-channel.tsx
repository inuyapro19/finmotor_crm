"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { crmFetch } from "@/lib/api/crm-fetch";
import { TestConnection } from "@/components/organization/connection-checks";

type Account = { id: string; page_id: string; page_name: string; instagram_id: string | null; source?: "oauth" | "manual"; app_id?: string | null };
type Page = { id: string; name: string; instagramId: string | null };
type Post = { id: string; platform: string; status: string; payload: { message: string }; external_id: string | null };
type LeadEvent = { id: string; leadgen_id: string; status: string };
const input = "w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm";
const button = "rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2 text-xs disabled:opacity-50";
const status: Record<string, string> = {
  pending: "Programada", sending: "Enviando", published: "Publicada", failed: "Falló",
  uncertain: "Revisar en la red social antes de volver a publicar", cancelled: "Cancelada",
};

async function api(path: string, method = "GET", body?: unknown) {
  const response = await crmFetch(`/api/crm/meta/${path}`, {
    method, headers: { "Content-Type": "application/json" },
    ...(method === "POST" ? { body: JSON.stringify(body ?? {}) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    // 422 de validación: el backend devuelve el detalle como lista; se traduce a algo legible.
    if (response.status === 422) throw new Error("Revisa los datos: el ID de página y el App ID son números, y el App Secret tiene 32 caracteres.");
    throw new Error(data.error || "No pudimos consultar Meta.");
  }
  return data;
}

export function MetaChannel({ grantId, oauthError }: { grantId?: string; oauthError?: boolean }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [events, setEvents] = useState<LeadEvent[]>([]);
  const [pages, setPages] = useState<Page[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [accountId, setAccountId] = useState("");
  const [platform, setPlatform] = useState("facebook");
  const [message, setMessage] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const requestKey = useRef<{ fingerprint: string; key: string } | null>(null);
  // Credenciales propias: null = formulario cerrado; "" = nueva página; id = editar esa cuenta.
  const [manualFor, setManualFor] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [connection, publication, leads] = await Promise.all([
      api("accounts"), api("posts"), api("lead-events"),
    ]);
    setAccounts(connection.accounts);
    setConfigured(connection.configured);
    setPosts(publication.posts);
    setEvents(leads.events);
    setError("");
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        await refresh();
        if (grantId) {
          const grant = await api(`grants/${encodeURIComponent(grantId)}`);
          if (active) setPages(grant.pages);
        }
      } catch (err) { if (active) setError(err instanceof Error ? err.message : "No pudimos consultar Meta."); }
      finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [grantId, refresh]);

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await fn(); }
    catch (err) { setError(err instanceof Error ? err.message : "No pudimos completar la operación."); }
    finally { setBusy(false); }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await act(async () => {
      const body = { accountId: accountId || accounts[0]?.id, platform, message,
        imageUrl: imageUrl || null, scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null };
      const fingerprint = JSON.stringify(body);
      if (requestKey.current?.fingerprint !== fingerprint) {
        requestKey.current = { fingerprint, key: crypto.randomUUID() };
      }
      await api("posts", "POST", { ...body, idempotencyKey: requestKey.current.key });
      requestKey.current = null;
      setMessage(""); setImageUrl(""); setScheduledAt("");
      toast.success("Publicación agregada a la cola.");
      await refresh();
    });
  }

  return <li className="space-y-3 px-4 py-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-sm font-medium">Facebook e Instagram</p>
        <p className="mt-1 text-xs text-[var(--muted-foreground)]">Publicaciones y leads de formularios de Meta Ads.</p></div>
      <div className="flex flex-wrap gap-2">
        {configured && <button className={button} disabled={busy || loading} onClick={() => act(async () => {
          const data = await api("connect", "POST"); window.location.assign(data.authorizationUrl);
        })}>Conectar con Meta</button>}
        <button className={button} disabled={busy || loading} onClick={() => setManualFor(manualFor === "" ? null : "")}>
          {manualFor === "" ? "Cerrar" : "Conectar con credenciales propias"}
        </button>
      </div>
    </div>
    {loading && <p className="text-xs" role="status">Cargando conexión…</p>}
    {!loading && !configured && accounts.length === 0 && manualFor === null && <p className="text-xs text-[var(--muted-foreground)]">
      Conecta tu página con las credenciales de tu propia app de Meta (botón de arriba). El inicio de sesión directo con Meta estará disponible cuando Finmotor active su app.
    </p>}
    {manualFor === "" && <ManualCredentials busy={busy} act={act} onDone={async () => { setManualFor(null); await refresh(); }} />}
    {oauthError && <p className="text-xs text-red-700" role="alert">No se completó la autorización. Vuelve a conectar con Meta.</p>}
    {error && <p className="text-xs text-red-700" role="alert">{error}</p>}
    {pages.length > 0 && <div className="space-y-2 rounded-lg border border-[var(--border)] p-3">
      <p className="text-sm font-medium">Elige las páginas de esta automotora</p>
      {pages.map(page => <label key={page.id} className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={selected.includes(page.id)} onChange={event => setSelected(current =>
          event.target.checked ? [...current, page.id] : current.filter(id => id !== page.id))} />
        {page.name}{page.instagramId ? " · Instagram conectado" : ""}
      </label>)}
      <button className={button} disabled={busy || selected.length === 0} onClick={() => act(async () => {
        await api("accounts", "POST", { grantId, pageIds: selected });
        setPages([]); window.history.replaceState(null, "", "/configuracion?tab=meta"); await refresh();
      })}>Guardar páginas</button>
    </div>}
    {accounts.map(account => <div key={account.id} className="space-y-2 rounded-lg border border-[var(--border)] p-3 text-xs">
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium">{account.page_name}{account.instagram_id ? " · Facebook e Instagram" : " · Facebook"}</span>
        <div className="flex flex-wrap gap-2">
          {account.source === "manual" && <button className={button} disabled={busy} onClick={() => setManualFor(manualFor === account.id ? null : account.id)}>
            {manualFor === account.id ? "Cerrar" : "Editar credenciales"}
          </button>}
          <button className={button} disabled={busy} onClick={() => act(async () => {
            await api(`accounts/${account.id}`, "DELETE"); setAccountId(""); setPlatform("facebook"); await refresh();
          })}>Desconectar</button>
        </div>
      </div>
      <p className="text-[var(--muted-foreground)]">
        Página {account.page_id} · {account.source === "manual" ? `credenciales propias${account.app_id ? ` (app ${account.app_id})` : ""}` : "conectada con Meta"}
      </p>
      {manualFor === account.id && <ManualCredentials busy={busy} act={act} account={account}
        onDone={async () => { setManualFor(null); await refresh(); }} />}
      {/* Verifica contra la API de Meta: permiso vigente, página e Instagram vinculado. */}
      <TestConnection path={`meta/accounts/${account.id}/test`} />
    </div>)}
    {accounts.length > 0 && <form onSubmit={submit} className="space-y-3 rounded-lg border border-[var(--border)] p-3">
      <p className="text-sm font-medium">Preparar publicación</p>
      <label className="block space-y-1 text-xs">Página
        <select className={input} value={accountId || accounts[0].id} onChange={e => { setAccountId(e.target.value); setPlatform("facebook"); }}>
          {accounts.map(account => <option key={account.id} value={account.id}>{account.page_name}</option>)}
        </select></label>
      <label className="block space-y-1 text-xs">Red social
        <select className={input} value={platform} onChange={e => setPlatform(e.target.value)}>
          <option value="facebook">Facebook</option>
          <option value="instagram" disabled={!accounts.find(a => a.id === (accountId || accounts[0].id))?.instagram_id}>Instagram</option>
        </select></label>
      <label className="block space-y-1 text-xs">Texto
        <textarea className={input} value={message} onChange={e => setMessage(e.target.value)} required maxLength={2200} rows={3} /></label>
      <label className="block space-y-1 text-xs">Enlace público de la imagen {platform === "instagram" ? "(JPEG obligatorio)" : "(opcional)"}
        <input className={input} type="url" pattern="https://.*" value={imageUrl} onChange={e => setImageUrl(e.target.value)} required={platform === "instagram"} /></label>
      <label className="block space-y-1 text-xs">Programar (opcional, hora de este equipo)
        <input className={input} type="datetime-local" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)} /></label>
      <button className={button} type="submit" disabled={busy || (!configured && accounts.find(a => a.id === (accountId || accounts[0].id))?.source !== "manual")}>Agregar a publicaciones</button>
    </form>}
    {(posts.length > 0 || events.length > 0) && <div className="space-y-2">
      <div className="flex items-center justify-between"><p className="text-xs font-medium">Actividad reciente</p>
        <button className={button} disabled={busy} onClick={() => act(refresh)}>Actualizar</button></div>
      {posts.slice(0, 10).map(post => <div key={post.id} className="space-y-1 border-t border-[var(--border)] py-2 text-xs">
        <p className="line-clamp-2">{post.payload.message}</p>
        <p className="text-[var(--muted-foreground)]">{post.platform} · {status[post.status] ?? post.status}</p>
        {post.status === "pending" && <button className={button} disabled={busy} onClick={() => act(async () => {
          await api(`posts/${post.id}`, "DELETE"); await refresh();
        })}>Cancelar</button>}
      </div>)}
      <p className="text-xs text-[var(--muted-foreground)]">Leads recibidos: {events.filter(e => e.status === "done").length} de los últimos {events.length} eventos.</p>
      {events.filter(e => e.status === "failed").map(event => <div key={event.id} className="flex items-center justify-between gap-2 text-xs">
        <span>Lead {event.leadgen_id}: requiere revisión</span>
        <button className={button} disabled={busy} onClick={() => act(async () => {
          await api(`lead-events/${event.id}/retry`, "POST"); await refresh();
        })}>Reintentar</button>
      </div>)}
    </div>}
  </li>;
}

/**
 * Credenciales propias de la automotora: ID de la página + token de página de su app de Meta
 * (y opcionalmente App ID / App Secret). Se comprueban contra Meta antes de guardar; los
 * secretos quedan cifrados y nunca se vuelven a mostrar.
 */
function ManualCredentials({ account, busy, act, onDone }: {
  account?: Account;
  busy: boolean;
  act: (fn: () => Promise<void>) => Promise<void>;
  onDone: () => Promise<void>;
}) {
  const [pageId, setPageId] = useState(account?.page_id ?? "");
  const [token, setToken] = useState("");
  const [appId, setAppId] = useState(account?.app_id ?? "");
  const [appSecret, setAppSecret] = useState("");

  return <form className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--muted)]/30 p-3" onSubmit={event => {
    event.preventDefault();
    void act(async () => {
      const data = await api("manual", "POST", {
        pageId: pageId.trim(), accessToken: token.trim(),
        appId: appId.trim() || null, appSecret: appSecret.trim() || null,
      });
      toast.success(`Conectada: ${data.pageName}${data.instagram ? ` e Instagram @${data.instagram}` : ""}.`);
      await onDone();
    });
  }}>
    <p className="text-sm font-medium">{account ? `Editar credenciales de ${account.page_name}` : "Conectar con credenciales propias"}</p>
    <p className="text-xs text-[var(--muted-foreground)]">
      Usa tu propia app en developers.facebook.com. Genera un <b>token de acceso de la página</b> (de larga duración o de un
      usuario del sistema de Business Manager) con los permisos pages_manage_posts, pages_read_engagement y, para Instagram,
      instagram_content_publish. Lo comprobamos con Meta antes de guardarlo.
    </p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block space-y-1 text-xs">ID de la página de Facebook
        <input className={input} value={pageId} onChange={e => setPageId(e.target.value.replace(/\D/g, ""))} inputMode="numeric"
          required readOnly={Boolean(account)} placeholder="Ej: 102938475610293" /></label>
      <label className="block space-y-1 text-xs">Token de acceso de la página
        <input className={`${input} font-mono`} type="password" autoComplete="off" spellCheck={false} value={token}
          onChange={e => setToken(e.target.value.replace(/\s/g, ""))} required placeholder={account ? "Pega el token nuevo" : "EAAG…"} /></label>
      <label className="block space-y-1 text-xs">App ID (opcional)
        <input className={input} value={appId} onChange={e => setAppId(e.target.value.replace(/\D/g, ""))} inputMode="numeric" /></label>
      <label className="block space-y-1 text-xs">App Secret (opcional, si tu app exige firma)
        <input className={`${input} font-mono`} type="password" autoComplete="off" spellCheck={false} value={appSecret}
          onChange={e => setAppSecret(e.target.value.trim())} placeholder={account ? "Vuelve a pegarlo si tu app lo exige" : ""} /></label>
    </div>
    <p className="text-[11px] text-[var(--muted-foreground)]">
      Las publicaciones funcionan con estas credenciales. Para recibir leads de formularios de Meta Ads, el webhook de tu app debe
      apuntar a Finmotor (pídenos la configuración).
    </p>
    <button className={button} type="submit" disabled={busy || !pageId || token.length < 20}>
      {busy ? "Comprobando con Meta…" : "Probar y guardar"}
    </button>
  </form>;
}
