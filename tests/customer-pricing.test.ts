// CAL 013 — Central price calculation by customer category (prepared, not active).
// Fictitious rates only. Run: bun test ./tests/customer-pricing.test.ts
import { describe, expect, test } from 'bun:test';
import { quotePrice, verifySubmittedTotal, type RateRow, type Promotion, type PricingContext } from '../supabase/functions/_shared/customer-pricing';
import { priceForCaller, type PricingDataSource } from '../supabase/functions/_shared/customer-price-service';

const NOW = new Date('2026-11-15T20:00:00Z');
const base = { catalog_version: 'TEST', included_days: 7, included_tons: 1, extra_day_rate_cents: 5000, overage_per_ton_cents: null, effective_from: '2026-01-01', effective_to: null } as const;
const RATES: RateRow[] = [
  { ...base, id: 'reg', scope: 'category', category: 'regular', zone_code: 'Z1', size_yd: 10, material_code: 'GENERAL', price_cents: 60000, approval_status: 'approved' },
  { ...base, id: 'con', scope: 'category', category: 'contractor', zone_code: 'Z1', size_yd: 10, material_code: 'GENERAL', price_cents: 55000, approval_status: 'approved' },
  { ...base, id: 'bro', scope: 'category', category: 'broker', zone_code: 'Z1', size_yd: 10, material_code: 'GENERAL', price_cents: null, approval_status: 'pending_approval', effective_from: null },
  { ...base, id: 'reg-draft', scope: 'category', category: 'regular', zone_code: 'Z2', size_yd: 10, material_code: 'GENERAL', price_cents: 61000, approval_status: 'draft' },
  { ...base, id: 'reg-old', scope: 'category', category: 'regular', zone_code: 'Z1', size_yd: 20, material_code: 'GENERAL', price_cents: 50000, approval_status: 'approved', effective_to: '2026-06-30' },
  { ...base, id: 'agr', scope: 'account', customer_id: 'C2', zone_code: 'Z1', size_yd: 10, material_code: 'GENERAL', price_cents: 52000, approval_status: 'approved' },
];
const PROMOS: Promotion[] = [{ code: 'NEW25', audience: 'new_customer', discount_cents: 2500, discount_percent: null, effective_from: '2026-01-01', effective_to: null, approval_status: 'approved' }];
const ZONES: Record<string, string> = { '94606': 'Z1', '95112': 'Z2' };
const ctx = (o: Partial<PricingContext>): PricingContext => ({ category: 'regular', customerId: null, isNewCustomer: true, now: NOW, zoneForZip: (z) => ZONES[z] ?? null, rates: RATES, promotions: PROMOS, ...o });
const req = { zip: '94606', size_yd: 10, material_code: 'GENERAL' };
const total = (r: ReturnType<typeof quotePrice>) => (r.status === 'ok' ? r.total_cents : r.status);

describe('category rates', () => {
  test('regular price for a regular account', () => expect(total(quotePrice(ctx({}), req))).toBe(60000));
  test('authorized contractor gets contractor card', () => expect(total(quotePrice(ctx({ category: 'contractor', customerId: 'C9' }), req))).toBe(55000));
  test('account agreement wins over the category card', () => {
    const r = quotePrice(ctx({ category: 'contractor', customerId: 'C2' }), req);
    expect(r.status === 'ok' && [r.total_cents, r.rate_scope]).toEqual([52000, 'account']);
  });
  test('pending broker rate -> sales review, no invented price', () => {
    const r = quotePrice(ctx({ category: 'broker' }), req);
    expect(r.status === 'needs_sales_review' && r.reason).toBe('rate_pending_approval');
  });
  test('commercial without any rate -> sales review (no fallback to regular)', () => {
    const r = quotePrice(ctx({ category: 'commercial' }), req);
    expect(r.status === 'needs_sales_review' && r.reason).toBe('rate_missing');
  });
  test('draft rate is never quoted', () => expect(total(quotePrice(ctx({}), { ...req, zip: '95112' }))).toBe('needs_sales_review'));
  test('expired rate is never quoted', () => expect(total(quotePrice(ctx({}), { ...req, size_yd: 20 }))).toBe('needs_sales_review'));
  test('ZIP without zone -> sales review', () => expect(total(quotePrice(ctx({}), { ...req, zip: '99999' }))).toBe('needs_sales_review'));
  test('clean soil and clean concrete map to the same CLEAN material', () => {
    expect(quotePrice(ctx({}), { ...req, material_code: 'clean_soil' }).status).toBe('needs_sales_review');
    expect(quotePrice(ctx({}), { ...req, material_code: 'paint' }).status).toBe('invalid');
  });
});

describe('7 days included, $50 per extra day', () => {
  for (const [days, extra] of [[7, 0], [8, 5000], [10, 15000], [14, 35000]] as const) {
    test(`${days} days -> +$${extra / 100}`, () => {
      const r = quotePrice(ctx({}), { ...req, rental_days: days });
      expect(r.status === 'ok' && [r.extra_day_cents, r.total_cents]).toEqual([extra, 60000 + extra]);
    });
  }
});

describe('new-customer promotions do not stack with special rates', () => {
  test('regular new customer: $25 off', () => expect(total(quotePrice(ctx({}), { ...req, promotion_code: 'NEW25' }))).toBe(57500));
  test('contractor: promotion ignored', () => {
    const r = quotePrice(ctx({ category: 'contractor', customerId: 'C9' }), { ...req, promotion_code: 'NEW25' });
    expect(r.status === 'ok' && [r.total_cents, r.notes]).toEqual([55000, ['promotion_not_combined_with_special_rate']]);
  });
  test('account agreement: promotion ignored', () => expect(total(quotePrice(ctx({ category: 'regular', customerId: 'C2' }), { ...req, promotion_code: 'NEW25' }))).toBe(52000));
  test('returning customer: promotion ignored', () => expect(total(quotePrice(ctx({ isNewCustomer: false }), { ...req, promotion_code: 'NEW25' }))).toBe(60000));
});

describe('server rejects manipulated prices', () => {
  const r = quotePrice(ctx({}), req);
  test('1 cent less is rejected', () => expect(verifySubmittedTotal(r, 59999)).toEqual({ ok: false, reason: 'price_mismatch', server_total_cents: 60000 }));
  test('a string total or a dollar amount instead of cents is rejected', () => {
    expect(verifySubmittedTotal(r, '60000').ok).toBe(false);
    expect(verifySubmittedTotal(r, 600.0).ok).toBe(false);
  });
  test('exact server total is accepted', () => expect(verifySubmittedTotal(r, 60000)).toEqual({ ok: true, total_cents: 60000 }));
});

// In-memory data source shaped like the database (category per account, server side).
const ds: PricingDataSource = {
  async getCategory(id) { return ({ C2: 'contractor', C3: 'broker' } as Record<string, any>)[id] ?? 'regular'; },
  async isNewCustomer(id) { return id !== 'C2'; },
  async loadCatalog(category, customerId) {
    return { rates: RATES.filter((r) => (r.scope === 'category' && r.category === category) || (r.scope === 'account' && r.customer_id === customerId)), promotions: PROMOS, zones: ZONES };
  },
};

describe('server decides the category, never the browser', () => {
  test('visitor claiming "contractor" still gets regular; field reported as ignored', async () => {
    const r = await priceForCaller(ds, { kind: 'visitor' }, { ...req, category: 'contractor', price_cents: 100 }, NOW);
    expect(r.body.result?.status === 'ok' && r.body.result.total_cents).toBe(60000);
    expect(r.body.ignored_fields).toEqual(['category', 'price_cents']);
  });
  test('visitor naming another customer id gets no special rate', async () => {
    const r = await priceForCaller(ds, { kind: 'visitor' }, { ...req, customer_id: 'C2' }, NOW);
    expect(r.body.result?.status === 'ok' && r.body.result.total_cents).toBe(60000);
  });
  test('manipulated total -> 409 with the server amount', async () => {
    const r = await priceForCaller(ds, { kind: 'customer', customerId: 'C2' }, { ...req, submitted_total_cents: 10000 }, NOW);
    expect([r.status, r.body.error, r.body.server_total_cents]).toEqual([409, 'price_mismatch', 52000]);
  });
  test('deactivated / non-office staff -> 403', async () => {
    const r = await priceForCaller(ds, { kind: 'staff', userId: 'U', officeStaff: false }, req, NOW);
    expect(r.status).toBe(403);
  });
});

describe('web and sales calculate the same amount', () => {
  test('public web (visitor) == sales without customer', async () => {
    const web = await priceForCaller(ds, { kind: 'visitor' }, { ...req, rental_days: 10 }, NOW);
    const sales = await priceForCaller(ds, { kind: 'staff', userId: 'S', officeStaff: true }, { ...req, rental_days: 10 }, NOW);
    expect(web.body.result).toEqual(sales.body.result);
  });
  test('logged-in customer == sales quoting for that customer', async () => {
    const portal = await priceForCaller(ds, { kind: 'customer', customerId: 'C2' }, { ...req, rental_days: 14 }, NOW);
    const sales = await priceForCaller(ds, { kind: 'staff', userId: 'S', officeStaff: true }, { ...req, rental_days: 14, customer_id: 'C2' }, NOW);
    expect(portal.body.result).toEqual(sales.body.result);
    expect(portal.body.result?.status === 'ok' && portal.body.result.total_cents).toBe(52000 + 35000);
  });
});
