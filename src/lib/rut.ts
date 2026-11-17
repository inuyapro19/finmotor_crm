/*
 * RUT chileno: misma regla que `frontend-web/src/lib/validations.ts` (formato, rango real y
 * dígito verificador). Vacío = válido; la obligatoriedad la decide cada formulario.
 */

const RUT_BODY_MIN = 1_000_000;
const RUT_BODY_MAX = 99_999_999;

function rutParts(rut: string): { body: string; dv: string } | null {
  const clean = rut.replace(/[.\-\s]/g, "").toUpperCase();
  if (!/^\d{7,8}[\dK]$/.test(clean)) return null;
  return { body: clean.slice(0, -1), dv: clean.slice(-1) };
}

function rutDv(body: string): string {
  let sum = 0;
  let mul = 2;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * mul;
    mul = mul === 7 ? 2 : mul + 1;
  }
  const expected = 11 - (sum % 11);
  return expected === 11 ? "0" : expected === 10 ? "K" : String(expected);
}

export function validateRut(rut: string): boolean {
  if (!rut) return true;
  const parts = rutParts(rut);
  if (!parts) return false;
  const body = Number(parts.body);
  if (body < RUT_BODY_MIN || body > RUT_BODY_MAX) return false;
  return parts.dv === rutDv(parts.body);
}

/** Formato visible mientras se escribe: 12.345.678-9. */
export function formatRut(value: string): string {
  const clean = value.replace(/[^\dkK]/g, "").toUpperCase().slice(0, 9);
  if (clean.length <= 1) return clean;
  const body = clean.slice(0, -1).replace(/K/g, "");
  const dv = clean.slice(-1);
  return `${body.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${dv}`;
}

export const RUT_ERROR = "Ingresa un RUT válido (ej.: 12.345.678-9)";
