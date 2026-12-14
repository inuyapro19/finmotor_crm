"use client";

/**
 * Tarjeta de datos estratégicos y avisos de MIA (sin modelo): sale tal cual del backend.
 * - Automotora: KPIs contra el periodo anterior, avisos buenos y malos, stock detenido, autos
 *   más vistos y, solo para dueño o administrador, el equipo (para acompañar, no para sancionar).
 * - Red (backoffice): KPIs de la red, avisos por automotora y la tabla de automotoras.
 */
import Link from "next/link";
import { AlertTriangle, ChevronRight, Eye, HeartHandshake, Timer, TrendingDown, TrendingUp } from "lucide-react";

export type InsightAlert = { tone: "good" | "bad" | "coach"; title: string; detail: string; href?: string; ask?: string };
type StockItem = { vehicleId: string; label: string; daysPublished: number; views: number; leads: number };
type Stock = { published: number; staleDays: number; staleCount: number; stale: StockItem[]; topViewed: StockItem[] };
type TeamRow = { name: string; openLeads: number; slaLate: number; newLeads: number; won: number; conversion: number; avgFirstResponseMin: number | null };
type DealerRow = {
  organizationId: string;
  name: string;
  leads: number;
  contactedWithin1hPct: number | null;
  medianContactMinutes: number | null;
  won: number;
  conversion: number;
  uncontactedLate: number;
  published: number;
  stale: number;
};

export type DealerInsights = {
  scope: "dealership" | "agent";
  days: number;
  kpis: {
    newLeads: number;
    openLeads: number;
    slaLate: number;
    overdueActions: number;
    won: number;
    lost: number;
    conversion: number;
    avgFirstResponseMin: number | null;
    previous: { newLeads: number; won: number; conversion: number; avgFirstResponseMin: number | null };
  };
  stock: Stock;
  team: TeamRow[] | null;
  teamNote: string | null;
  alerts: InsightAlert[];
};
export type NetworkInsights = {
  scope: "network";
  days: number;
  kpis: { dealerships: number; activeDealerships: number; leads: number; won: number; conversion: number; contactedWithin1hPct: number | null; published: number; stale: number };
  dealerships: DealerRow[];
  stock: Stock;
  alerts: InsightAlert[];
};
export type Insights = DealerInsights | NetworkInsights;

export function isInsights(d: unknown): d is Insights {
  const x = d as Insights | null;
  return Boolean(x && typeof x === "object" && Array.isArray(x.alerts) && x.kpis && (x.scope === "network" || x.scope === "dealership" || x.scope === "agent"));
}

export const minutes = (m: number | null | undefined) =>
  m == null ? "—" : m < 60 ? `${Math.round(m)} min` : m < 1440 ? `${(m / 60).toFixed(1).replace(".0", "").replace(".", ",")} h` : `${Math.round(m / 1440)} d`;

/** Avisos que conviene atender (para el contador del globo). */
export const badAlerts = (i: Insights | null) => (i ? i.alerts.filter((a) => a.tone !== "good").length : 0);

/** Frase corta para el mensaje de MIA que acompaña la tarjeta. */
export function insightsText(i: Insights): string {
  const bad = i.alerts.filter((a) => a.tone !== "good");
  const good = i.alerts.filter((a) => a.tone === "good");
  const head =
    i.scope === "network"
      ? `Así va la red en los últimos ${i.days} días: ${i.kpis.leads} leads y ${i.kpis.won} ventas en ${i.kpis.activeDealerships} automotoras activas.`
      : `${i.scope === "agent" ? "Tus" : "Los"} últimos ${i.days} días: ${i.kpis.newLeads} leads nuevos y ${i.kpis.won} venta${i.kpis.won === 1 ? "" : "s"}.`;
  const tail = bad.length
    ? ` Hay ${bad.length} cosa${bad.length > 1 ? "s" : ""} por atender${good.length ? ` y ${good.length} que va${good.length > 1 ? "n" : ""} bien` : ""}.`
    : good.length
      ? " Todo en orden: te dejo lo que va bien."
      : "";
  return head + tail;
}

function Delta({ now, before, invert = false, unit = "" }: { now: number | null; before: number | null; invert?: boolean; unit?: string }) {
  if (now == null || before == null || now === before) return null;
  const up = now > before;
  const good = invert ? !up : up;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[10px] ${good ? "text-[var(--mia-emerald-300)]" : "text-amber-300"}`}>
      {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      antes {before}
      {unit}
    </span>
  );
}

function Tile({ label, value, extra }: { label: string; value: string | number; extra?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2">
      <p className="text-[10px] uppercase tracking-wide text-white/45">{label}</p>
      <p className="text-[17px] font-semibold leading-tight text-white">{value}</p>
      {extra}
    </div>
  );
}

const TONE = {
  bad: { icon: AlertTriangle, cls: "text-amber-300", ring: "border-amber-300/20 bg-amber-300/[0.06]" },
  coach: { icon: HeartHandshake, cls: "text-sky-300", ring: "border-sky-300/20 bg-sky-300/[0.06]" },
  good: { icon: TrendingUp, cls: "text-[var(--mia-emerald-300)]", ring: "border-[var(--mia-emerald-500)]/20 bg-[var(--mia-emerald-500)]/[0.06]" },
} as const;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-3">
      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-white/45">{title}</p>
      {children}
    </div>
  );
}

export function InsightsCard({ data, onAsk, vehicleHref }: { data: Insights; onAsk: (q: string) => void; vehicleHref?: (id: string) => string }) {
  return (
    <div className="mt-2 rounded-2xl border border-white/[0.08] bg-black/20 p-3 text-[12.5px] text-white/85">
      {data.scope === "network" ? (
        <div className="grid grid-cols-2 gap-1.5">
          <Tile label="Automotoras activas" value={`${data.kpis.activeDealerships}/${data.kpis.dealerships}`} />
          <Tile label="Leads" value={data.kpis.leads} />
          <Tile label="Ventas" value={data.kpis.won} extra={<span className="text-[10px] text-white/45">{data.kpis.conversion}% conversión</span>} />
          <Tile label="Contacto < 1 h" value={data.kpis.contactedWithin1hPct == null ? "—" : `${data.kpis.contactedWithin1hPct}%`} />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-1.5">
          <Tile label="Leads nuevos" value={data.kpis.newLeads} extra={<Delta now={data.kpis.newLeads} before={data.kpis.previous.newLeads} />} />
          <Tile label="Ventas" value={data.kpis.won} extra={<Delta now={data.kpis.won} before={data.kpis.previous.won} />} />
          <Tile label="Sin contacto > 1 h" value={data.kpis.slaLate} extra={<span className="text-[10px] text-white/45">{data.kpis.openLeads} abiertos</span>} />
          <Tile label="1ª respuesta" value={minutes(data.kpis.avgFirstResponseMin)} extra={<span className="text-[10px] text-white/45">{data.kpis.conversion}% conversión</span>} />
        </div>
      )}

      {data.alerts.length ? (
        <Section title="Avisos">
          <div className="space-y-1.5">
            {data.alerts.slice(0, 8).map((a, i) => {
              const t = TONE[a.tone] ?? TONE.bad;
              const Icon = t.icon;
              const body = (
                <>
                  <Icon className={`mt-[1px] h-3.5 w-3.5 shrink-0 ${t.cls}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-white">{a.title}</span>
                    <span className="block text-[11.5px] text-white/55">{a.detail}</span>
                  </span>
                  {a.ask || a.href ? <ChevronRight className="mt-[1px] h-3.5 w-3.5 shrink-0 text-white/35" /> : null}
                </>
              );
              const cls = `flex w-full items-start gap-2 rounded-xl border px-2.5 py-2 text-left ${t.ring}`;
              if (a.ask) {
                return (
                  <button key={i} type="button" onClick={() => onAsk(a.ask as string)} className={`${cls} hover:brightness-125`}>
                    {body}
                  </button>
                );
              }
              if (a.href) {
                return (
                  <Link key={i} href={a.href} className={`${cls} hover:brightness-125`}>
                    {body}
                  </Link>
                );
              }
              return (
                <div key={i} className={cls}>
                  {body}
                </div>
              );
            })}
          </div>
        </Section>
      ) : null}

      {data.stock.stale.length ? (
        <Section title={`Stock detenido (+${data.stock.staleDays} días) · ${data.stock.staleCount}`}>
          <ul className="space-y-1">
            {data.stock.stale.slice(0, 3).map((v) => (
              <li key={v.vehicleId}>
                <StockRow v={v} href={vehicleHref?.(v.vehicleId)} right={<span className="flex items-center gap-1"><Timer className="h-3 w-3" />{v.daysPublished} d</span>} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {data.stock.topViewed.length ? (
        <Section title="Más vistos">
          <ul className="space-y-1">
            {data.stock.topViewed.slice(0, 3).map((v) => (
              <li key={v.vehicleId}>
                <StockRow v={v} href={vehicleHref?.(v.vehicleId)} right={<span className="flex items-center gap-1"><Eye className="h-3 w-3" />{v.views} · {v.leads} leads</span>} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {data.scope !== "network" && data.team?.length ? (
        <Section title="Equipo">
          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px]">
              <thead className="text-white/45">
                <tr>
                  <th className="py-1 text-left font-normal">Ejecutivo</th>
                  <th className="whitespace-nowrap py-1 pl-2 text-right font-normal" title="Leads nuevos del periodo">Nuevos</th>
                  <th className="whitespace-nowrap py-1 pl-2 text-right font-normal" title="Sin contacto hace más de 1 h">Esperan</th>
                  <th className="whitespace-nowrap py-1 pl-2 text-right font-normal">Ventas</th>
                  <th className="whitespace-nowrap py-1 pl-2 text-right font-normal">1ª resp.</th>
                </tr>
              </thead>
              <tbody>
                {data.team.slice(0, 8).map((r) => (
                  <tr key={r.name} className="border-t border-white/[0.06]">
                    <td className="max-w-[110px] truncate py-1">{r.name.split(" ")[0]}</td>
                    <td className="py-1 pl-2 text-right">{r.newLeads}</td>
                    <td className={`py-1 pl-2 text-right ${r.slaLate >= 2 ? "text-amber-300" : ""}`}>{r.slaLate}</td>
                    <td className="py-1 pl-2 text-right">{r.won}</td>
                    <td className="py-1 pl-2 text-right">{minutes(r.avgFirstResponseMin)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.teamNote ? <p className="mt-1.5 text-[10.5px] text-white/40">{data.teamNote}</p> : null}
        </Section>
      ) : null}

      {data.scope === "network" && data.dealerships.length ? (
        <Section title="Automotoras">
          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px]">
              <thead className="text-white/45">
                <tr>
                  <th className="py-1 text-left font-normal">Automotora</th>
                  <th className="whitespace-nowrap py-1 pl-2 text-right font-normal">Leads</th>
                  <th className="whitespace-nowrap py-1 pl-2 text-right font-normal" title="Contactados en menos de 1 h">&lt; 1 h</th>
                  <th className="whitespace-nowrap py-1 pl-2 text-right font-normal">Ventas</th>
                  <th className="whitespace-nowrap py-1 pl-2 text-right font-normal" title={`Autos con más de ${data.stock.staleDays} días`}>Detenidos</th>
                </tr>
              </thead>
              <tbody>
                {data.dealerships.slice(0, 8).map((r) => (
                  <tr key={r.organizationId} className="border-t border-white/[0.06]">
                    <td className="max-w-[120px] truncate py-1">{r.name}</td>
                    <td className="py-1 pl-2 text-right">{r.leads}</td>
                    <td className="py-1 pl-2 text-right">{r.contactedWithin1hPct == null ? "—" : `${Math.round(r.contactedWithin1hPct)}%`}</td>
                    <td className="py-1 pl-2 text-right">{r.won}</td>
                    <td className={`py-1 pl-2 text-right ${r.published && r.stale / r.published >= 0.5 ? "text-amber-300" : ""}`}>
                      {r.stale}/{r.published}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      ) : null}
    </div>
  );
}

function StockRow({ v, href, right }: { v: StockItem; href?: string; right: React.ReactNode }) {
  const inner = (
    <>
      <span className="min-w-0 flex-1 truncate">{v.label}</span>
      <span className="shrink-0 text-[11px] text-white/55">{right}</span>
    </>
  );
  const cls = "flex items-center gap-2 rounded-lg bg-white/[0.03] px-2.5 py-1.5";
  return href ? (
    <Link href={href} className={`${cls} hover:bg-white/[0.07]`}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}
