// CAL 013 — Central price calculation by customer category. PREPARED, NOT ACTIVE.
//
// One calculation for the website, the sales portal and the Calsan agent.
// Pure TypeScript (no network, no database): callers load the catalog rows and the
// customer's AUTHORIZED category on the server and pass them in. Nothing the browser
// sends (price, total, category) is trusted.
//
// Rules (approved by Fidel, 2026-11-15):
//  - Public site shows only regular prices.
//  - Categories: regular, contractor, broker, commercial. Default regular.
//  - Account agreement > category rate card. Missing or unapproved price => sales review.
//  - New-customer promotions never stack with special rates or account agreements.
//  - 7 calendar days included, $50 per additional day from day 8 (stored on each rate row).
//
// Money is integer cents.

import { laDateString } from './rental-policy.ts';

export const PRICE_CATEGORIES = ['regular', 'contractor', 'broker', 'commercial'] as const;
export type PriceCategory = (typeof PRICE_CATEGORIES)[number];
export type MaterialCode = 'GENERAL' | 'CLEAN' | 'MIXED_SOIL';
export type ApprovalStatus = 'draft' | 'pending_approval' | 'approved' | 'rejected' | 'retired';

export interface RateRow {
  id: string;
  scope: 'category' | 'account';
  category?: PriceCategory;          // scope = category
  customer_id?: string;              // scope = account
  catalog_version?: string | null;
  zone_code: string;
  size_yd: number;
  material_code: MaterialCode;
  price_cents: number | null;        // null = pending approval
  included_days: number;
  included_tons: number | null;
  included_volume_yd?: number | null;
  extra_day_rate_cents: number;
  overage_per_ton_cents: number | null;
  extra_charges?: Record<string, number>;
  effective_from: string | null;     // YYYY-MM-DD (America/Los_Angeles)
  effective_to: string | null;
  approval_status: ApprovalStatus;
}

export interface Promotion {
  code: string;
  audience: 'new_customer';
  discount_cents: number | null;
  discount_percent: number | null;
  effective_from: string | null;
  effective_to: string | null;
  approval_status: ApprovalStatus;
}

/** Built on the server only. */
export interface PricingContext {
  category: PriceCategory;           // from the database, never from the request body
  customerId: string | null;
  isNewCustomer: boolean;
  now: Date;
  zoneForZip: (zip: string) => string | null;
  rates: RateRow[];
  promotions: Promotion[];
}

/** What a browser / sales screen / agent may ask for. */
export interface PriceRequest {
  zip: string;
  size_yd: number;
  material_code: string;
  rental_days?: number;
  promotion_code?: string | null;
}

export type PriceResult =
  | {
      status: 'ok';
      total_cents: number;
      base_cents: number;
      extra_days: number;
      extra_day_cents: number;
      promotion_cents: number;
      promotion_code: string | null;
      rate_id: string;
      rate_scope: 'category' | 'account';
      category_applied: PriceCategory;
      catalog_version: string | null;
      zone_code: string;
      included_days: number;
      included_tons: number | null;
      extra_day_rate_cents: number;
      overage_per_ton_cents: number | null;
      notes: string[];
    }
  | { status: 'needs_sales_review'; reason: string; zone_code: string | null; notes: string[] }
  | { status: 'invalid'; reason: string };

const MATERIALS: Record<string, MaterialCode> = {
  GENERAL: 'GENERAL', GENERAL_DEBRIS: 'GENERAL', DEBRIS: 'GENERAL',
  CLEAN: 'CLEAN', CLEAN_SOIL: 'CLEAN', CLEAN_CONCRETE: 'CLEAN', SOIL: 'CLEAN', CONCRETE: 'CLEAN',
  MIXED_SOIL: 'MIXED_SOIL', MIXED: 'MIXED_SOIL',
};

export function normalizeMaterial(m: string): MaterialCode | null {
  return MATERIALS[(m || '').trim().toUpperCase().replace(/[\s-]+/g, '_')] ?? null;
}

export function isPriceCategory(v: unknown): v is PriceCategory {
  return typeof v === 'string' && (PRICE_CATEGORIES as readonly string[]).includes(v);
}

function inEffect(from: string | null, to: string | null, today: string): boolean {
  if (!from || from > today) return false;
  return !to || to >= today;
}

function usable(r: RateRow, today: string): boolean {
  return r.approval_status === 'approved' && inEffect(r.effective_from, r.effective_to, today);
}

export function quotePrice(ctx: PricingContext, req: PriceRequest): PriceResult {
  const zip = (req.zip || '').trim();
  if (!/^\d{5}$/.test(zip)) return { status: 'invalid', reason: 'invalid_zip' };
  if (!Number.isInteger(req.size_yd) || req.size_yd <= 0) return { status: 'invalid', reason: 'invalid_size' };
  const material = normalizeMaterial(req.material_code);
  if (!material) return { status: 'invalid', reason: 'invalid_material' };
  const days = req.rental_days ?? 7;
  if (!Number.isInteger(days) || days < 1 || days > 365) return { status: 'invalid', reason: 'invalid_rental_days' };
  if (!isPriceCategory(ctx.category)) return { status: 'invalid', reason: 'invalid_category' };

  const zone = ctx.zoneForZip(zip);
  const notes: string[] = [];
  if (!zone) return { status: 'needs_sales_review', reason: 'zip_without_zone', zone_code: null, notes };

  const today = laDateString(ctx.now);
  const match = (r: RateRow) => r.zone_code === zone && r.size_yd === req.size_yd && r.material_code === material;

  // 1) Account agreement for this customer
  const agreement = ctx.customerId
    ? ctx.rates.find((r) => r.scope === 'account' && r.customer_id === ctx.customerId && match(r) && usable(r, today))
    : undefined;
  // 2) Rate card of the AUTHORIZED category
  const card = ctx.rates.find((r) => r.scope === 'category' && r.category === ctx.category && match(r) && usable(r, today));
  const rate = agreement ?? card;

  if (!rate) {
    const pendingExists = ctx.rates.some((r) => r.scope === 'category' && r.category === ctx.category && match(r));
    return {
      status: 'needs_sales_review',
      reason: pendingExists ? 'rate_pending_approval' : 'rate_missing',
      zone_code: zone, notes,
    };
  }
  if (rate.price_cents === null || !Number.isInteger(rate.price_cents) || rate.price_cents <= 0) {
    return { status: 'needs_sales_review', reason: 'rate_without_price', zone_code: zone, notes };
  }

  const extraDays = Math.max(0, days - rate.included_days);
  const extraDayCents = extraDays * rate.extra_day_rate_cents;
  const base = rate.price_cents;

  // Promotions: regular category card only, new customers only, never with special rates.
  let promoCents = 0;
  let promoCode: string | null = null;
  if (req.promotion_code) {
    const promo = ctx.promotions.find((p) => p.code === req.promotion_code);
    const special = rate.scope === 'account' || ctx.category !== 'regular';
    if (!promo || promo.approval_status !== 'approved' || !inEffect(promo.effective_from, promo.effective_to, today)) {
      notes.push('promotion_not_valid');
    } else if (special) {
      notes.push('promotion_not_combined_with_special_rate');
    } else if (!ctx.isNewCustomer) {
      notes.push('promotion_new_customers_only');
    } else {
      promoCents = promo.discount_cents ?? Math.round((base * (promo.discount_percent ?? 0)) / 100);
      promoCents = Math.min(promoCents, base);
      promoCode = promo.code;
    }
  }

  return {
    status: 'ok',
    total_cents: base + extraDayCents - promoCents,
    base_cents: base,
    extra_days: extraDays,
    extra_day_cents: extraDayCents,
    promotion_cents: promoCents,
    promotion_code: promoCode,
    rate_id: rate.id,
    rate_scope: rate.scope,
    category_applied: rate.scope === 'account' ? ctx.category : (rate.category as PriceCategory),
    catalog_version: rate.catalog_version ?? null,
    zone_code: zone,
    included_days: rate.included_days,
    included_tons: rate.included_tons,
    extra_day_rate_cents: rate.extra_day_rate_cents,
    overage_per_ton_cents: rate.overage_per_ton_cents,
    notes,
  };
}

/** The server recomputes; any browser total that differs by even 1 cent is rejected. */
export function verifySubmittedTotal(
  server: PriceResult, submittedTotalCents: unknown,
): { ok: true; total_cents: number } | { ok: false; reason: string; server_total_cents: number | null } {
  if (server.status !== 'ok') return { ok: false, reason: server.status === 'invalid' ? server.reason : 'needs_sales_review', server_total_cents: null };
  if (submittedTotalCents === undefined || submittedTotalCents === null) return { ok: true, total_cents: server.total_cents };
  if (typeof submittedTotalCents !== 'number' || !Number.isInteger(submittedTotalCents) || submittedTotalCents !== server.total_cents) {
    return { ok: false, reason: 'price_mismatch', server_total_cents: server.total_cents };
  }
  return { ok: true, total_cents: server.total_cents };
}

/** Request fields a browser might add that the server must ignore. */
export const UNTRUSTED_REQUEST_FIELDS = ['category', 'price_category', 'price', 'price_cents', 'total', 'total_cents', 'subtotal', 'discount', 'customer_type'] as const;

/** Copy only the fields the calculation accepts; everything else is dropped. */
export function sanitizePriceRequest(body: Record<string, unknown>): PriceRequest {
  return {
    zip: String(body?.zip ?? ''),
    size_yd: Number(body?.size_yd),
    material_code: String(body?.material_code ?? ''),
    rental_days: body?.rental_days === undefined ? undefined : Number(body.rental_days),
    promotion_code: typeof body?.promotion_code === 'string' ? body.promotion_code.slice(0, 40) : null,
  };
}
