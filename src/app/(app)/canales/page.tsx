import { redirect } from "next/navigation";

/** Canales se mudó al menú Configuración (una pestaña por integración). */
export default async function ChannelsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = new URLSearchParams(Object.entries(await searchParams).filter(([, v]) => v) as [string, string][]);
  redirect(`/configuracion${query.size ? `?${query.toString()}` : ""}`);
}
