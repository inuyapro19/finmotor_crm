"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDown, Search } from "lucide-react";

import { Pill, type PillVariant } from "@/components/ui/primitives";
import type { ListingInterestVehicle } from "@/lib/data/crm";
import { fmtCLP, fmtNumber, fmtPlate } from "@/lib/format";

type MetricKey = "views" | "whatsapp" | "favorites" | "leads" | "testDrives" | "offers";

const METRICS: { key: MetricKey; label: string }[] = [
  { key: "views", label: "Clics" },
  { key: "whatsapp", label: "WhatsApp" },
  { key: "favorites", label: "Favoritos" },
  { key: "leads", label: "Leads" },
  { key: "testDrives", label: "Test drive" },
  { key: "offers", label: "Ofertas" },
];

const STATUS: Record<string, { label: string; variant: PillVariant }> = {
  PUBLISHED: { label: "Publicado", variant: "success" },
  PUBLISHED_VERIFIED: { label: "Publicado y verificado", variant: "success" },
  RESERVED: { label: "Reservado", variant: "warn" },
  SOLD: { label: "Vendido", variant: "info" },
  DRAFT: { label: "Borrador", variant: "neutral" },
  PAUSED: { label: "Pausado", variant: "neutral" },
};

const INPUT =
  "h-9 w-full rounded-lg border border-[var(--border)] bg-white pl-8 pr-3 text-sm outline-none focus:border-[var(--primary)]";

/** Listado completo del stock con su interés. Busca y ordena en el navegador: el backend ya
 *  entrega todas las unidades de la automotora, ordenadas por interés. */
export function ListingInterestTable({ vehicles }: { vehicles: ListingInterestVehicle[] }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<MetricKey | null>(null);
  const [onlyPublished, setOnlyPublished] = useState(false);

  const rows = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = vehicles.filter((v) => {
      if (onlyPublished && !(v.status.startsWith("PUBLISHED") || v.status === "RESERVED")) return false;
      const haystack = `${v.label} ${v.patent ?? ""} ${v.publicationCode ?? ""}`.toLowerCase();
      return words.every((w) => haystack.includes(w));
    });
    return sort ? [...filtered].sort((a, b) => b[sort] - a[sort]) : filtered;
  }, [vehicles, query, sort, onlyPublished]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 border-b border-[var(--border)] px-4 py-3">
        <label className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
          <input
            className={INPUT}
            placeholder="Buscar por marca, modelo o patente"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <input type="checkbox" checked={onlyPublished} onChange={(e) => setOnlyPublished(e.target.checked)} />
          Solo publicados
        </label>
        <span className="ml-auto text-xs text-[var(--muted-foreground)]">
          {fmtNumber(rows.length)} de {fmtNumber(vehicles.length)} autos
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="p-4 text-sm text-[var(--muted-foreground)]">
          {vehicles.length ? "Ningún auto calza con la búsqueda." : "Aún no tienes autos en stock."}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-left text-xs text-[var(--muted-foreground)]">
                <th className="px-4 py-2 font-medium">Auto</th>
                <th className="px-3 py-2 font-medium">Patente</th>
                <th className="px-3 py-2 font-medium">Estado</th>
                <th className="px-3 py-2 text-right font-medium">Precio</th>
                {METRICS.map((m) => (
                  <th key={m.key} className="px-3 py-2 text-right font-medium">
                    <button
                      type="button"
                      onClick={() => setSort(sort === m.key ? null : m.key)}
                      className={`inline-flex items-center gap-1 hover:text-[var(--foreground)] ${sort === m.key ? "text-[var(--foreground)]" : ""}`}
                      title={`Ordenar por ${m.label.toLowerCase()}`}
                    >
                      {m.label}
                      {sort === m.key && <ArrowDown className="h-3 w-3" />}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {rows.map((v) => {
                const status = STATUS[v.status] ?? { label: v.status, variant: "neutral" as const };
                return (
                  <tr key={v.id} className="hover:bg-[var(--muted)]/40">
                    <td className="px-4 py-2.5">
                      <Link href={`/vehiculos/editar/${v.id}`} className="font-medium hover:underline">
                        {v.label}
                      </Link>
                      {v.publicationCode && (
                        <span className="block text-[11px] text-[var(--muted-foreground)]">{v.publicationCode}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs">{fmtPlate(v.patent)}</td>
                    <td className="px-3 py-2.5"><Pill variant={status.variant}>{status.label}</Pill></td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{v.price === null ? "—" : fmtCLP(v.price)}</td>
                    {METRICS.map((m) => (
                      <td
                        key={m.key}
                        className={`px-3 py-2.5 text-right tabular-nums ${v[m.key] ? "font-medium" : "text-[var(--muted-foreground)]"}`}
                      >
                        {fmtNumber(v[m.key])}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
