"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { CurrencyInput } from "@/components/ui/currency-input";
import { AuctionCountdown } from "@/components/wholesale/auction-countdown";
import { DealThread } from "@/components/wholesale/deal-thread";
import { QuickBid } from "@/components/wholesale/quick-bid";
import { fmtCLP, fmtDateTime } from "@/lib/format";
import { WholesaleRequestError, wholesaleRequest } from "@/lib/wholesale-upload";
import { SOFT_CLOSE_MINUTES, isUnusuallyHighBid, type WholesaleDeal, type WholesaleListing } from "@/lib/wholesale";

export function AuctionSummary({ listing }: { listing: WholesaleListing }) {
  const router = useRouter();
  const auction = listing.auction;
  const auctionStatus = auction?.status;
  useEffect(() => {
    if (!auctionStatus || !["open", "awarded"].includes(auctionStatus)) return;
    const timer = window.setInterval(() => router.refresh(), 5000);
    return () => window.clearInterval(timer);
  }, [auctionStatus, router]);
  if (!auction) return <p className="text-sm">Esta unidad todavía no tiene una subasta configurada.</p>;
  const expired = new Date(auction.serverTime) >= new Date(auction.endsAt);
  const live = auction.status === "open" && !expired;
  const sold = auction.status === "awarded" || auction.status === "completed";
  const labels = { open: expired ? "Adjudicando" : "En vivo", awarded: "Adjudicada", completed: "Compra completada", no_bids: "Sin pujas", cancelled: "Cancelada" };
  const priceLabel = sold ? "Adjudicada en" : auction.highestAmount == null ? "Precio base" : "Puja actual";
  const mine = listing.myParticipation;
  const result = sold && auction.isLeading
    ? { tone: "win", text: "Ganaste esta subasta. Coordina el pago y la transferencia con el proveedor." }
    : sold && mine
      ? { tone: "muted", text: `Se adjudicó a otra automotora. Tu mayor puja fue ${fmtCLP(mine.highestAmount)}.` }
      : live && auction.isLeading
        ? { tone: "win", text: "Vas ganando. Te avisaremos si alguien te supera." }
        : live && mine
          ? { tone: "alert", text: `Te superaron. Tu mayor puja fue ${fmtCLP(mine.highestAmount)}.` }
          : null;
  const toneClass = { win: "bg-emerald-50 text-emerald-800", alert: "bg-red-50 text-red-800", muted: "bg-slate-100 text-slate-700" };
  const facts: [string, string][] = [
    ["Precio base", fmtCLP(auction.startingPrice)],
    ["Incremento", fmtCLP(auction.minIncrement)],
    ["Pujas", String(auction.bidCount)],
    [live ? "Próxima desde" : "Cierre", live ? fmtCLP(auction.nextMinimum) : fmtDateTime(auction.endsAt)],
  ];
  return (
    <div className="space-y-3 text-sm" aria-live="polite">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold"
          style={live ? { background: "var(--fm-lime-500)", color: "var(--fm-navy)" } : { background: "var(--fm-ink-100)", color: "var(--fm-ink-700)" }}>
          {live && <span className="h-1.5 w-1.5 animate-pulse rounded-full" style={{ background: "var(--fm-navy)" }} />}
          {labels[auction.status]}
        </span>
        {(auction.round ?? 1) > 1 && <span className="text-xs text-[var(--muted-foreground)]">Convocatoria {auction.round}</span>}
      </div>

      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">{priceLabel}</p>
          <p className="fm-num whitespace-nowrap text-[26px] font-extrabold leading-tight tracking-tight" style={{ color: "var(--fm-teal-600)" }}>
            {fmtCLP(auction.highestAmount ?? auction.startingPrice)}
          </p>
        </div>
        {auction.status === "open" && (
          <div className="shrink-0 text-right">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Cierra en</p>
            <AuctionCountdown endsAt={auction.endsAt} serverTime={auction.serverTime} className="text-lg font-bold" />
          </div>
        )}
      </div>

      {result && <p className={`rounded-lg px-3 py-2 text-xs font-semibold ${toneClass[result.tone as keyof typeof toneClass]}`}>{result.text}</p>}

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-[var(--fm-border)]" style={{ borderColor: "var(--fm-border)" }}>
        {facts.map(([label, value]) => (
          <div key={label} className="bg-white px-3 py-2">
            <dt className="text-[11px] text-slate-500">{label}</dt>
            <dd className="fm-num truncate text-[13px] font-semibold" style={{ color: "var(--fm-teal-600)" }}>{value}</dd>
          </div>
        ))}
      </dl>

      {live && (
        <p className="text-xs text-[var(--muted-foreground)]">
          Cierre: <time dateTime={auction.endsAt}>{fmtDateTime(auction.endsAt)}</time>.{" "}
          {(auction.extensions ?? 0) > 0
            ? "Se extendió por pujas de último minuto."
            : `Una puja en los últimos ${SOFT_CLOSE_MINUTES} minutos lo extiende.`}
        </p>
      )}

      {!!auction.bids?.length && (
        <details className="rounded-xl border p-3" style={{ borderColor: "var(--fm-border)" }} open={auction.bids.length <= 5}>
          <summary className="cursor-pointer text-xs font-semibold" style={{ color: "var(--fm-teal-600)" }}>Historial de pujas</summary>
          <ol className="mt-2 divide-y divide-slate-100">
            {auction.bids.map((bid, index) => (
              <li key={`${bid.createdAt}-${index}`} className="flex items-center justify-between gap-3 py-1.5 text-xs">
                <span className="min-w-0">
                  <span className={bid.isMine ? "font-semibold text-emerald-700" : "font-medium text-slate-700"}>{bid.bidder}</span>
                  <span className="ml-2 text-slate-400">{fmtDateTime(bid.createdAt)}</span>
                </span>
                <span className="fm-num shrink-0 font-semibold" style={{ color: "var(--fm-teal-600)" }}>{fmtCLP(bid.amount)}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

export function AuctionPanel({ listing, deal, canBuy }: {
  listing: WholesaleListing; deal: WholesaleDeal | null; canBuy: boolean;
}) {
  const router = useRouter();
  const auction = listing.auction;
  const [amount, setAmount] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmHigh, setConfirmHigh] = useState(false);
  const request = useRef<{ amount: number; id: string } | null>(null);
  const canBid = canBuy && listing.status === "published" && auction?.status === "open"
    && new Date(auction.serverTime) < new Date(auction.endsAt);
  const value = amount ?? auction?.nextMinimum ?? 0;
  // Monto muy por sobre el mínimo: se pide confirmarlo antes de enviar (la puja es vinculante).
  const unusual = !!auction && isUnusuallyHighBid(value, auction.nextMinimum, auction.minIncrement);
  const bid = async () => {
    if (!canBid || !value || saving || (unusual && !confirmHigh)) return;
    if (!request.current || request.current.amount !== value) request.current = { amount: value, id: crypto.randomUUID() };
    setSaving(true);
    try {
      await wholesaleRequest(`/api/crm/wholesale/listings/${listing.id}/bids`, "POST", {
        amount: value, requestId: request.current.id, confirmHigh: unusual && confirmHigh,
      });
      request.current = null;
      setAmount(null);
      setConfirmHigh(false);
      toast.success("Puja registrada. La adjudicación se realiza al cierre.");
      router.refresh();
    } catch (error) {
      if (error instanceof WholesaleRequestError && error.code === "bid_confirmation_required") setConfirmHigh(false);
      toast.error(error instanceof Error ? error.message : "No pudimos registrar la puja.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="space-y-4 p-4">
      <AuctionSummary listing={listing} />
      {/* Puja en un clic (monto ya calculado + atajos) con unos segundos para cancelar. */}
      <QuickBid listing={listing} canBuy={canBuy} />
      {canBid && (
        <details className="rounded-xl border p-3" style={{ borderColor: "var(--fm-border)" }}>
          <summary className="cursor-pointer text-sm font-semibold">Pujar otro monto</summary>
          <div className="mt-3 space-y-3">
            <CurrencyInput value={value} onChange={(next) => { setAmount(next); setConfirmHigh(false); }} placeholder="Monto de tu puja" />
            {unusual && auction && (
              <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <input type="checkbox" checked={confirmHigh} onChange={(e) => setConfirmHigh(e.target.checked)} className="mt-0.5" />
                <span>
                  Tu puja es {fmtCLP(value - auction.nextMinimum)} más que el mínimo ({fmtCLP(auction.nextMinimum)}).
                  Confirmo que el monto {fmtCLP(value)} es correcto: la puja es vinculante.
                </span>
              </label>
            )}
            <button type="button" onClick={bid} disabled={saving || value < (auction?.nextMinimum ?? 0) || (unusual && !confirmHigh)}
              className="w-full rounded-xl bg-[var(--primary)] px-4 py-3 font-semibold text-white disabled:opacity-50">
              {saving ? "Registrando…" : `Pujar ${fmtCLP(value)}`}
            </button>
          </div>
        </details>
      )}
      {deal && <DealThread deal={deal} side="dealership" apiBase="/api/crm/wholesale" canAct={canBuy} />}
    </div>
  );
}
