"use client";

import { useEffect, useState } from "react";

export function remainingLabel(ms: number): string {
  if (ms <= 0) return "Cerrada";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${String(s % 60).padStart(2, "0")}s`;
}

/** Reloj de cierre sincronizado con la hora del servidor (no con el reloj del equipo). */
export function useRemaining(endsAt: string, serverTime: string): number {
  const [now, setNow] = useState(() => new Date(serverTime).getTime());
  useEffect(() => {
    const offset = new Date(serverTime).getTime() - Date.now();
    const timer = window.setInterval(() => setNow(Date.now() + offset), 1000);
    return () => window.clearInterval(timer);
  }, [serverTime]);
  return new Date(endsAt).getTime() - now;
}

/** Tiempo restante; en la última hora pasa a rojo. */
export function AuctionCountdown({ endsAt, serverTime, className }: { endsAt: string; serverTime: string; className?: string }) {
  const remaining = useRemaining(endsAt, serverTime);
  return (
    <span className={`fm-num ${className ?? ""}`} style={{ color: remaining < 3_600_000 ? "#b91c1c" : "var(--fm-teal-600)" }}>
      {remaining > 0 ? remainingLabel(remaining) : "Adjudicando…"}
    </span>
  );
}
