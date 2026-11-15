// CAL 013 — Server-side price service by customer category. PREPARED, NOT ACTIVE.
// Decides WHO is asking and WHICH category applies using server data only, then calls
// the shared calculation (customer-pricing.ts). Data access is injected so the same code
// runs in a backend function, in sales tools and in isolated tests.

import {
  quotePrice, verifySubmittedTotal, sanitizePriceRequest, UNTRUSTED_REQUEST_FIELDS,
  type PriceCategory, type PriceResult, type RateRow, type Promotion,
} from './customer-pricing.ts';
import { laDateString } from './rental-policy.ts';

export type Caller =
  | { kind: 'visitor' }
  | { kind: 'customer'; customerId: string }          // verified customer portal session
  | { kind: 'staff'; userId: string; officeStaff: boolean };

export interface PricingDataSource {
  /** Authorized category stored in the database; null if the account has none (=> regular). */
  getCategory(customerId: string): Promise<PriceCategory | null>;
  isNewCustomer(customerId: string): Promise<boolean>;
  /** Only rows for this category (+ this customer's agreements). Never other customers' data. */
  loadCatalog(category: PriceCategory, customerId: string | null, today: string): Promise<{
    rates: RateRow[]; promotions: Promotion[]; zones: Record<string, string>;
  }>;
}

export interface ServiceResponse {
  status: number;
  body: { result?: PriceResult; error?: string; ignored_fields?: string[]; server_total_cents?: number | null };
}

export async function priceForCaller(
  ds: PricingDataSource, caller: Caller, body: Record<string, unknown>, now = new Date(),
): Promise<ServiceResponse> {
  const ignored = UNTRUSTED_REQUEST_FIELDS.filter((f) => body && f in body);
  let category: PriceCategory = 'regular';
  let customerId: string | null = null;
  let isNew = true;

  if (caller.kind === 'customer') {
    customerId = caller.customerId;
    category = (await ds.getCategory(customerId)) ?? 'regular';
    isNew = await ds.isNewCustomer(customerId);
  } else if (caller.kind === 'staff') {
    if (!caller.officeStaff) return { status: 403, body: { error: 'not_authorized' } };
    const onBehalf = typeof body?.customer_id === 'string' ? body.customer_id : null;
    if (onBehalf) {
      customerId = onBehalf;
      category = (await ds.getCategory(onBehalf)) ?? 'regular';
      isNew = await ds.isNewCustomer(onBehalf);
    }
  } else if (typeof body?.customer_id === 'string') {
    // A visitor naming a customer id gets nothing extra: an id is not proof of identity.
    ignored.push('customer_id' as never);
  }

  const today = laDateString(now);
  const catalog = await ds.loadCatalog(category, customerId, today);
  const result = quotePrice({
    category, customerId, isNewCustomer: isNew, now,
    zoneForZip: (zip) => catalog.zones[zip] ?? null,
    rates: catalog.rates, promotions: catalog.promotions,
  }, sanitizePriceRequest(body));

  if (body && 'submitted_total_cents' in body) {
    const v = verifySubmittedTotal(result, body.submitted_total_cents);
    if ('reason' in v) {
      const failed = v as { reason: string; server_total_cents: number | null };
      return { status: failed.reason === 'price_mismatch' ? 409 : 422, body: { error: failed.reason, server_total_cents: failed.server_total_cents, result, ignored_fields: ignored } };
    }
  }
  const status = result.status === 'invalid' ? 400 : 200;
  return { status, body: { result, ignored_fields: ignored } };
}
