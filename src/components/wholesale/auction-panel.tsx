"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { CurrencyInput } from "@/components/ui/currency-input";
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
  const labels = { open: expired ? "Cerrada · procesando adjudicación" : "Subasta abierta", awarded: "Subasta adjudicada", completed: "Compra completada", no_bids: "Finalizada sin pujas", cancelled: "Subasta cancelada" };
  return (
    <div className="space-y-2 text-sm" aria-live="polite">
      <p className="font-semibold">
        {labels[auction.status]}
        {(auction.round ?? 1) > 1 && <span className="ml-2 text-xs font-normal">· convocatoria {auction.round}</span>}
      </p>
      <p>Precio base: {fmtCLP(auction.startingPrice)}</p>
      <p>Mayor puja: {auction.highestAmount == null ? "Sin pujas" : fmtCLP(auction.highestAmount)} · {auction.bidCount} pujas</p>
      <p>Incremento mínimo: {fmtCLP(auction.minIncrement)}</p>
      <p>
        Cierre: <time dateTime={auction.endsAt}>{fmtDateTime(auction.endsAt)}</time>
        {(auction.extensions ?? 0) > 0 && <span className="ml-1 text-xs text-amber-700">(extendido por pujas de último minuto)</span>}
      </p>
      {auction.status === "open" && !expired && (
        <p className="text-xs">Si alguien puja en los últimos {SOFT_CLOSE_MINUTES} minutos, el cierre se extiende {SOFT_CLOSE_MINUTES} minutos.</p>
      )}
      {auction.status === "open" && !expired && <p>Próxima puja desde {fmtCLP(auction.nextMinimum)}</p>}
      {auction.isLeading && <p className="font-semibold text-emerald-700">Tu automotora tiene la mayor puja.</p>}
      {listing.myParticipation && !auction.isLeading && <p>Tu mayor puja: {fmtCLP(listing.myParticipation.highestAmount)}. Otra automotora tiene la mayor puja.</p>}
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
      <p className="text-xs text-[var(--muted-foreground)]">Pago y transferencia fuera de Finmotor. Con ambas confirmaciones, la unidad ingresa al stock pendiente de publicación.</p>
      {deal && <DealThread deal={deal} side="dealership" apiBase="/api/crm/wholesale" canAct={canBuy} />}
    </div>
  );
}
