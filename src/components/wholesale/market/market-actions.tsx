"use client";

/**
 * Panel lateral de la ficha mayorista: armazón de `PurchaseActions` de frontend-web
 * (`frontend-web/src/components/vehicles/purchase-actions.tsx`): encabezado oscuro, card
 * destacada, filas en acordeón y pie de confianza. El contenido es la subasta: siempre visible
 * porque es la acción principal de la ficha, más el informe histórico y los pasos.
 */
import { useState } from "react";
import { ChevronDown, ChevronRight, FileText, Gavel, ListChecks, Lock } from "lucide-react";

import { AuctionPanel } from "@/components/wholesale/auction-panel";
import { NegotiationSteps } from "@/components/wholesale/market/negotiation-steps";
import { ReportButton } from "@/components/wholesale/report-button";
import type { WholesaleDeal, WholesaleListing } from "@/lib/wholesale";

type Key = "informe" | "pasos";

function headline(listing: WholesaleListing, deal: WholesaleDeal | null, vehicleLabel: string): [string, string] {
  const auction = listing.auction;
  if (deal?.status === "completed") return ["Compra completada", `${vehicleLabel} ya está en tu stock.`];
  if (auction && ["awarded", "completed"].includes(auction.status)) {
    return auction.isLeading
      ? ["Ganaste la subasta", `Coordina el pago y la transferencia de este ${vehicleLabel}.`]
      : ["Subasta adjudicada", `Este ${vehicleLabel} se adjudicó a otra automotora.`];
  }
  if (auction?.status === "open") return ["Subasta en vivo", `Compite por este ${vehicleLabel}. La mayor puja válida gana al cierre.`];
  return ["Subasta finalizada", `Este ${vehicleLabel} ya no recibe pujas.`];
}

export function MarketActions({
  listing,
  deal,
  canBuy,
  vehicleLabel,
  reportLabel,
}: {
  listing: WholesaleListing;
  deal: WholesaleDeal | null;
  canBuy: boolean;
  vehicleLabel: string;
  reportLabel: string;
}) {
  const [open, setOpen] = useState<Key | null>(null);
  const [title, subtitle] = headline(listing, deal, vehicleLabel);

  const rows: { key: Key; icon: typeof FileText; title: string; blurb: string }[] = [
    { key: "informe", icon: FileText, title: reportLabel, blurb: "Antecedentes del vehículo en PDF. Revísalo antes de pujar." },
    { key: "pasos", icon: ListChecks, title: "Cómo funciona la subasta", blurb: "De la puja a la unidad en tu stock, en 5 pasos." },
  ];

  return (
    <div id="oferta" className="overflow-hidden rounded-[22px] bg-white"
      style={{ border: "1px solid var(--fm-border)", boxShadow: "0 18px 48px -28px rgba(7,29,86,0.35)", scrollMarginTop: "90px" }}>
      <div className="px-6 py-5 text-white" style={{ background: "var(--fm-teal-600)" }}>
        <span className="flex items-center gap-2.5 text-lg font-bold tracking-tight">
          <Gavel className="h-5 w-5" style={{ color: "#B3FF00" }} /> {title}
        </span>
        <p className="mt-2 text-sm leading-snug" style={{ color: "rgba(255,255,255,0.72)" }}>{subtitle}</p>
      </div>

      <AuctionPanel listing={listing} deal={deal} canBuy={canBuy} />

      <div className="space-y-2.5 border-t px-4 py-4" style={{ borderColor: "var(--fm-border)" }}>
        {rows.map((row) => {
          const isOpen = open === row.key;
          return (
            <div key={row.key} className="overflow-hidden rounded-[14px] transition-colors"
              style={{ border: `1px solid ${isOpen ? "var(--fm-teal-600)" : "var(--fm-border)"}`, background: "#fff" }}>
              <button type="button" onClick={() => setOpen(isOpen ? null : row.key)} aria-expanded={isOpen}
                className="flex w-full items-center gap-3.5 px-4 py-3 text-left hover:bg-[var(--fm-bg)]">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                  style={{ background: "var(--fm-teal-50)", color: "var(--fm-teal-600)" }}>
                  <row.icon className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold" style={{ color: "var(--fm-teal-600)" }}>{row.title}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{row.blurb}</span>
                </span>
                {isOpen ? <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" /> : <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />}
              </button>
              {isOpen && (
                <div className="border-t border-slate-100 px-4 py-3.5">
                  {row.key === "informe" ? (
                    <ReportButton listingId={listing.id} report={listing.report} />
                  ) : (
                    <NegotiationSteps deal={deal} hasBid={!!listing.myParticipation} />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2.5 border-t px-6 py-4 text-[13px] font-medium"
        style={{ background: "var(--fm-bg)", borderColor: "var(--fm-border)", color: "var(--fm-ink-500)" }}>
        <Lock className="h-4 w-4 shrink-0" style={{ color: "var(--fm-teal-600)" }} />
        Pago y transferencia fuera de Finmotor · Al confirmar ambas partes, entra a tu stock
      </div>
    </div>
  );
}
