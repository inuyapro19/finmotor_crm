"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, MessageCircle, QrCode, Store } from "lucide-react";

export type OrganizationStorefront = { slug: string; url: string; visible: boolean };

/**
 * Link de la vitrina pública de la automotora (finmotor.cl/automotoras/{slug}): solo sus autos,
 * para compartir en redes, WhatsApp o su web. Solo lectura: el link lo administra Finmotor.
 */
export function StorefrontShare({
  organizationId,
  storefront,
  compact = false,
}: {
  organizationId: string;
  storefront: OrganizationStorefront;
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const display = storefront.url.replace(/^https?:\/\//, "");
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`Revisa nuestros autos disponibles en Finmotor: ${storefront.url}`)}`;
  const qr = `/api/crm/organizations/${organizationId}/storefront/qr`;

  const copy = async () => {
    await navigator.clipboard.writeText(storefront.url).catch(() => null);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const btn =
    "inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--card)] px-3 text-[13px] font-medium transition hover:bg-[var(--muted)]";

  if (!storefront.visible) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm">
        <Store className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
        <span className="text-[var(--muted-foreground)]">
          Tu vitrina pública está pausada. Escríbenos a Finmotor si necesitas reactivarla.
        </span>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col gap-3 rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 py-3 ${compact ? "lg:flex-row lg:items-center lg:justify-between" : ""}`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[var(--muted)]">
          <Store className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold">Tu vitrina en Finmotor</p>
          <a href={storefront.url} target="_blank" rel="noreferrer" className="block truncate font-mono text-[12.5px] text-[var(--muted-foreground)] hover:underline">
            {display}
          </a>
          {!compact && (
            <p className="mt-1 text-[12px] text-[var(--muted-foreground)]">
              Muestra solo tus autos publicados. Compártelo en redes, WhatsApp o tu sitio web. El link lo administra Finmotor.
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copy} className={btn}>
          {copied ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copiado" : "Copiar link"}
        </button>
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={btn}>
          <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
        </a>
        <a href={qr} download className={btn}>
          <QrCode className="h-3.5 w-3.5" /> QR
        </a>
        <a href={storefront.url} target="_blank" rel="noreferrer" className={btn}>
          <ExternalLink className="h-3.5 w-3.5" /> Ver
        </a>
      </div>
    </div>
  );
}
