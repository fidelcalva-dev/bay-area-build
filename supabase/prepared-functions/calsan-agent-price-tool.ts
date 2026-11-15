// CAL 013 — PREPARED read-only price tool for the Calsan agent (NOT deployed).
// Runs with the CALLER'S session (RLS applies): office staff see the catalog; a deactivated
// employee or a customer only sees approved regular prices, so special rates stay hidden.
// No writes, no messages, no SQL from the model: fixed arguments, validated here.
import { quotePrice, isPriceCategory, type PriceCategory, type RateRow, type PriceResult } from "../functions/_shared/customer-pricing.ts";

/** Reads done with the caller's own session (supabase client with the user's JWT). */
export interface SessionReader {
  categoryOf(customerId: string): Promise<PriceCategory | null>;   // null if not visible
  rateCards(category: PriceCategory): Promise<RateRow[]>;          // RLS-filtered
  agreements(customerId: string): Promise<RateRow[]>;              // RLS-filtered
  zones(): Promise<Record<string, string>>;
}

export const AGENT_PRICE_TOOL = {
  type: "function" as const, name: "consultar_precio", strict: false,
  description: "Precio del catálogo para ZIP, tamaño, material y días. Solo consulta; usa la categoría autorizada del cliente si se indica customer_id.",
  parameters: { type: "object", properties: {
    zip: { type: "string" }, size_yd: { type: "integer" }, material_code: { type: "string" },
    rental_days: { type: "integer" }, customer_id: { type: "string" }, category: { type: "string" },
  }, required: ["zip", "size_yd", "material_code"] },
};

export async function consultarPrecio(reader: SessionReader, args: Record<string, unknown>, now = new Date()): Promise<{ mode: "consulta"; category: PriceCategory; result: PriceResult }> {
  const customerId = typeof args.customer_id === "string" ? args.customer_id : null;
  let category: PriceCategory = "regular";
  if (customerId) category = (await reader.categoryOf(customerId)) ?? "regular";
  else if (isPriceCategory(args.category)) category = args.category;
  const [cards, agr, zones] = await Promise.all([
    reader.rateCards(category), customerId ? reader.agreements(customerId) : Promise.resolve([]), reader.zones(),
  ]);
  const result = quotePrice({
    category, customerId, isNewCustomer: false, now,
    zoneForZip: (z) => zones[z] ?? null, rates: [...cards, ...agr], promotions: [],
  }, { zip: String(args.zip ?? ""), size_yd: Number(args.size_yd), material_code: String(args.material_code ?? ""), rental_days: args.rental_days === undefined ? undefined : Number(args.rental_days) });
  return { mode: "consulta", category, result };
}
