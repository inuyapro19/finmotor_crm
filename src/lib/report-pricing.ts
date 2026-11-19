import type { ReportType } from "@/lib/data/crm";

/**
 * Cómo se cobra cada informe en el CRM. Debe calzar con el backend
 * (`reports.py::REPORT_TOKEN_COST` y `DEFAULT_POSTPAID_PRICES_CLP`).
 *
 * - Prepago: descuenta tokens comprados (premium 2; el estándar, ya no vendido, usaba 1).
 * - Mensual (postpago): se factura al cierre del ciclo con la tarifa de la automotora; sin
 *   tarifa propia, premium $5.990 (2 tokens = 1 informe).
 */
/**
 * Tipos que se pueden pedir hoy: solo el Premium. El estándar ya no se vende; su tipo se
 * mantiene para mostrar los informes antiguos.
 */
export const SELLABLE_REPORT_TYPES: ReportType[] = ["premium"];

export const REPORT_TOKEN_COST: Record<ReportType, number> = { standard: 1, premium: 2 };

export const POSTPAID_DEFAULT_PRICE_CLP: Record<ReportType, number> = { standard: 5_990, premium: 5_990 };

export const REPORT_TYPE_INFO: Record<ReportType, { label: string; description: string }> = {
  standard: { label: "Estándar", description: "Dueños, multas y deudas del vehículo." },
  premium: { label: "Premium", description: "Lo anterior, más antecedentes ampliados y el documento del proveedor." },
};

export function reportCostLabel(type: ReportType, prepaid: boolean): string {
  if (prepaid) {
    const tokens = REPORT_TOKEN_COST[type];
    return `${tokens} ${tokens === 1 ? "token" : "tokens"}`;
  }
  return `$${POSTPAID_DEFAULT_PRICE_CLP[type].toLocaleString("es-CL")} · a fin de ciclo`;
}
