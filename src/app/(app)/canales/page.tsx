import { redirect } from "next/navigation";

/** Canales se mudó a Perfil y configuración (una pestaña por integración). */
export default async function ChannelsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = new URLSearchParams(Object.entries(await searchParams).filter(([, v]) => v) as [string, string][]);
  redirect(`/perfil${query.size ? `?${query.toString()}` : ""}`);
}
