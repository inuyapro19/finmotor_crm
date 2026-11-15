/**
 * Catálogo de marcas/modelos y la coincidencia por nombre. Son las mismas reglas que el
 * trigger `fm_vehicles_sync_taxonomy` del backend (migración 0089), para que lo que el
 * formulario muestra como elegido sea lo que queda guardado.
 */
export type TaxonomyBrand = { id: string; name: string };
export type TaxonomyModel = { id: string; name: string; brandId: string };
export type Taxonomy = { brands: TaxonomyBrand[]; models: TaxonomyModel[] };

/** Minúsculas, sin tildes y solo alfanumérico: "MERCEDES BENZ" = "Mercedes-Benz". */
export function taxonomyKey(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Marca por nombre: exacta, o la más larga que sea prefijo ("KIA MOTORS" -> Kia). */
export function matchBrand(text: string, brands: TaxonomyBrand[]): TaxonomyBrand | null {
  const key = taxonomyKey(text);
  if (!key) return null;
  const exact = brands.find((brand) => taxonomyKey(brand.name) === key);
  if (exact) return exact;
  return brands
    .filter((brand) => {
      const brandKey = taxonomyKey(brand.name);
      return brandKey.length >= 2 && key.startsWith(brandKey);
    })
    .sort((a, b) => taxonomyKey(b.name).length - taxonomyKey(a.name).length)[0] ?? null;
}

/** Modelo de la marca: exacto, o el más largo seguido de espacio ("4008 ALLURE" -> 4008). */
export function matchModel(text: string, brandId: string, models: TaxonomyModel[]): TaxonomyModel | null {
  const key = taxonomyKey(text);
  if (!key || !brandId) return null;
  const own = models.filter((model) => model.brandId === brandId);
  const exact = own.find((model) => taxonomyKey(model.name) === key);
  if (exact) return exact;
  const lower = text.trim().toLowerCase();
  return own
    .filter((model) => lower.startsWith(`${model.name.trim().toLowerCase()} `))
    .sort((a, b) => b.name.length - a.name.length)[0] ?? null;
}
