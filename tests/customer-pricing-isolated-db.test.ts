// CAL 013 — Catalog structure, permissions and server pricing in an ISOLATED local database.
// Never touches the shared backend: tests/isolated-db/pg.ts talks only to /tmp/pgiso:55432.
// Start the local database first (docs/CAL_013_PRICE_CATALOG.md §Pruebas), then:
//   bun test ./tests/customer-pricing-isolated-db.test.ts
import { beforeAll, describe, expect, test } from 'bun:test';
import { psql, resetIsolatedDb, isoAvailable } from './isolated-db/pg';
import { priceForCaller, type PricingDataSource } from '../supabase/functions/_shared/customer-price-service';
import { consultarPrecio, type SessionReader } from '../supabase/prepared-functions/calsan-agent-price-tool';
import type { RateRow, PriceCategory } from '../supabase/functions/_shared/customer-pricing';

const D = 'tests/isolated-db/';
const ADMIN = '00000000-0000-4000-a000-00000000ad01';
const SALES = '00000000-0000-4000-a000-00000000ba01';
const FORMER = '00000000-0000-4000-a000-00000000ad02';
const CUSTOMER_USER = '00000000-0000-4000-a000-00000000cc01';
const C_REG = '00000000-0000-4000-a000-000000000c01';
const C_CON = '00000000-0000-4000-a000-000000000c02';
const NOW = new Date('2026-11-15T20:00:00Z');
const QUOTES_SNAPSHOT = `select md5(string_agg(concat_ws('|',id,display_id,status,zip_code,user_selected_size_yards,material_type,rental_days,subtotal,customer_id), ',' order by id)) from public.quotes`;

const available = isoAvailable();
let quotesBefore = '';

beforeAll(() => {
  if (!available) return;
  resetIsolatedDb([D + '00_supabase_stubs.sql', D + '01_fixtures_before_migration.sql']);
  quotesBefore = psql(QUOTES_SNAPSHOT).out[0];
  resetIsolatedDb([D + '00_supabase_stubs.sql', D + '01_fixtures_before_migration.sql',
    'docs/CAL_013_prepared/01_customer_price_catalog.sql', D + '02_fixtures_catalog.sql']);
  psql(`insert into user_roles (user_id, role) values ('${CUSTOMER_USER}','customer')`);
});

const rows = (sql: string, role: any, sub?: string) => psql(`select coalesce(jsonb_agg(t), '[]') from (${sql}) t;`, { role, sub }).out.at(-1);
const parse = (s: string | undefined) => JSON.parse(s ?? '[]');

describe.skipIf(!available)('isolated database: structure and existing data', () => {
  test('migration does not change existing quotes', () => expect(psql(QUOTES_SNAPSHOT).out[0]).toBe(quotesBefore));
  test('existing accounts start as regular; no special category assigned automatically', () => {
    // First record written for each pre-existing account (change log): all 'regular'.
    expect(parse(rows(`select new_row->>'category' category, count(*)::int n from price_change_log where table_name='customer_price_category' and action='INSERT' and new_row->>'reason' like 'backfill%' group by 1`, 'postgres'))).toEqual([{ category: 'regular', n: 3 }]);
  });
  test('new account gets regular automatically', () => {
    psql(`insert into customers (id, company_name) values ('00000000-0000-4000-a000-000000000c09','TEST New')`);
    expect(psql(`select category from customer_price_category where customer_id='00000000-0000-4000-a000-000000000c09'`).out[0]).toBe('regular');
  });
});

describe.skipIf(!available)('visitor (anon) cannot see special rates', () => {
  test('rate cards: only approved, effective regular rows', () => {
    expect(parse(rows('select category, approval_status from customer_rate_cards', 'anon'))).toEqual([{ category: 'regular', approval_status: 'approved' }]);
  });
  test('account agreements, categories and change log are denied', () => {
    for (const t of ['account_rate_agreements', 'customer_price_category', 'price_change_log']) {
      const r = psql(`select count(*) from ${t}`, { role: 'anon' });
      expect(r.ok).toBe(false);
      expect(r.err).toContain('permission denied');
    }
  });
  test('cannot write rates', () => {
    expect(psql(`insert into customer_rate_cards (catalog_version, category, zone_code, size_yd, material_code) values ('TEST-2026-A','regular','Z',5,'GENERAL')`, { role: 'anon' }).ok).toBe(false);
  });
});

describe.skipIf(!available)('signed-in customer cannot change their category or read other rates', () => {
  test('sees only regular approved rates, no agreements, no categories', () => {
    expect(parse(rows('select category from customer_rate_cards', 'authenticated', CUSTOMER_USER))).toEqual([{ category: 'regular' }]);
    expect(parse(rows('select id from account_rate_agreements', 'authenticated', CUSTOMER_USER))).toEqual([]);
    expect(parse(rows('select customer_id from customer_price_category', 'authenticated', CUSTOMER_USER))).toEqual([]);
  });
  test('cannot update the category table directly', () => {
    const r = psql(`update customer_price_category set category='commercial' where customer_id='${C_REG}'`, { role: 'authenticated', sub: CUSTOMER_USER });
    expect(r.ok).toBe(false);
  });
  test('cannot call the approval function', () => {
    const r = psql(`select set_customer_price_category('${C_REG}','commercial','self upgrade')`, { role: 'authenticated', sub: CUSTOMER_USER });
    expect(r.ok).toBe(false);
    expect(r.err).toContain('Only active administrative staff');
    expect(psql(`select category from customer_price_category where customer_id='${C_REG}'`).out[0]).toBe('regular');
  });
});

describe.skipIf(!available)('staff permissions', () => {
  test('sales (active office staff) sees all rates and agreements but cannot approve categories', () => {
    expect(parse(rows('select id from customer_rate_cards', 'authenticated', SALES)).length).toBe(4);
    expect(parse(rows('select id from account_rate_agreements', 'authenticated', SALES)).length).toBe(1);
    expect(psql(`select set_customer_price_category('${C_REG}','broker','x')`, { role: 'authenticated', sub: SALES }).ok).toBe(false);
  });
  test('deactivated admin loses access to special rates and approvals', () => {
    expect(parse(rows('select category from customer_rate_cards', 'authenticated', FORMER))).toEqual([{ category: 'regular' }]);
    expect(psql(`select set_customer_price_category('${C_REG}','broker','x')`, { role: 'authenticated', sub: FORMER }).ok).toBe(false);
  });
  test('active admin can approve a category, with reason, and it is logged', () => {
    expect(psql(`select set_customer_price_category('${C_REG}','broker','')`, { role: 'authenticated', sub: ADMIN }).ok).toBe(false);
    expect(psql(`select set_customer_price_category('${C_REG}','broker','TEST broker agreement')`, { role: 'authenticated', sub: ADMIN }).ok).toBe(true);
    const log = parse(rows(`select changed_by, new_row->>'category' cat from price_change_log where table_name='customer_price_category' and row_key='${C_REG}' order by id desc limit 1`, 'postgres'));
    expect(log).toEqual([{ changed_by: ADMIN, cat: 'broker' }]);
    psql(`select set_customer_price_category('${C_REG}','regular','TEST revert')`, { role: 'authenticated', sub: ADMIN });
  });
  test('a rate without price cannot be approved, even by an admin', () => {
    const r = psql(`update customer_rate_cards set approval_status='approved', effective_from='2026-01-01' where id='00000000-0000-4000-a000-00000000e003'`, { role: 'authenticated', sub: ADMIN });
    expect(r.ok).toBe(false);
    expect(r.err).toContain('without price');
  });
  test('sales cannot insert or approve rates', () => {
    const r = psql(`insert into customer_rate_cards (catalog_version, category, zone_code, size_yd, material_code, price_cents, effective_from, approval_status) values ('TEST-2026-A','contractor','Z-TEST-1',5,'GENERAL',100,'2026-01-01','approved')`, { role: 'authenticated', sub: SALES });
    expect(r.ok).toBe(false);
  });
});

// Server data source backed by the isolated DB with service-role privileges (like the backend function).
const toRate = (r: any, scope: 'category' | 'account'): RateRow => ({ ...r, scope, price_cents: r.price_cents, included_tons: r.included_tons === null ? null : Number(r.included_tons) });
const serverDs: PricingDataSource = {
  async getCategory(id) { return (psql(`select category from customer_price_category where customer_id='${id}'`, { role: 'service_role' }).out[0] ?? null) as PriceCategory | null; },
  async isNewCustomer() { return false; },
  async loadCatalog(category, customerId) {
    const cards = parse(rows(`select * from customer_rate_cards where category='${category}'`, 'service_role')).map((r: any) => toRate(r, 'category'));
    const agr = customerId ? parse(rows(`select * from account_rate_agreements where customer_id='${customerId}'`, 'service_role')).map((r: any) => toRate(r, 'account')) : [];
    const zones = Object.fromEntries(parse(rows('select zip, zone_code from price_zone_zips', 'service_role')).map((z: any) => [z.zip, z.zone_code]));
    return { rates: [...cards, ...agr], promotions: [], zones };
  },
};

describe.skipIf(!available)('server pricing against the isolated catalog', () => {
  const req = { zip: '94606', size_yd: 10, material_code: 'GENERAL' };
  test('visitor: regular price; contractor customer: contractor price', async () => {
    const v = await priceForCaller(serverDs, { kind: 'visitor' }, req, NOW);
    const c = await priceForCaller(serverDs, { kind: 'customer', customerId: C_CON }, req, NOW);
    expect([v.body.result?.status === 'ok' && v.body.result.total_cents, c.body.result?.status === 'ok' && c.body.result.total_cents]).toEqual([60000, 55000]);
  });
  test('manipulated total rejected', async () => {
    const r = await priceForCaller(serverDs, { kind: 'customer', customerId: C_CON }, { ...req, submitted_total_cents: 1 }, NOW);
    expect(r.status).toBe(409);
  });
  test('portal and sales give the same amount for the same customer and conditions', async () => {
    const a = await priceForCaller(serverDs, { kind: 'customer', customerId: C_CON }, { ...req, size_yd: 20, rental_days: 10 }, NOW);
    const b = await priceForCaller(serverDs, { kind: 'staff', userId: SALES, officeStaff: true }, { ...req, size_yd: 20, rental_days: 10, customer_id: C_CON }, NOW);
    expect(a.body.result).toEqual(b.body.result);
    expect(a.body.result?.status === 'ok' && a.body.result.total_cents).toBe(70000 + 15000);
  });
  test('broker with pending rate -> sales review', async () => {
    psql(`select set_config('request.jwt.claims','{"sub":"${ADMIN}"}',false); select set_customer_price_category('00000000-0000-4000-a000-000000000c03','broker','TEST')`);
    const r = await priceForCaller(serverDs, { kind: 'customer', customerId: '00000000-0000-4000-a000-000000000c03' }, req, NOW);
    expect(r.body.result?.status).toBe('needs_sales_review');
  });
});

// Agent tool reading with the caller's own session (RLS applies).
const sessionReader = (sub: string): SessionReader => ({
  async categoryOf(id) { return (parse(rows(`select category from customer_price_category where customer_id='${id}'`, 'authenticated', sub))[0]?.category ?? null) as PriceCategory | null; },
  async rateCards(category) { return parse(rows(`select * from customer_rate_cards where category='${category}'`, 'authenticated', sub)).map((r: any) => toRate(r, 'category')); },
  async agreements(id) { return parse(rows(`select * from account_rate_agreements where customer_id='${id}'`, 'authenticated', sub)).map((r: any) => toRate(r, 'account')); },
  async zones() { return Object.fromEntries(parse(rows('select zip, zone_code from price_zone_zips', 'authenticated', sub)).map((z: any) => [z.zip, z.zone_code])); },
});

describe.skipIf(!available)('Calsan agent stays read-only and respects the user', () => {
  const args = { zip: '94606', size_yd: 10, material_code: 'GENERAL', customer_id: C_CON };
  test('active sales user: sees the contractor price', async () => {
    const r = await consultarPrecio(sessionReader(SALES), args, NOW);
    expect([r.mode, r.category, r.result.status === 'ok' && r.result.total_cents]).toEqual(['consulta', 'contractor', 55000]);
  });
  test('deactivated employee: special category invisible -> only regular price', async () => {
    const r = await consultarPrecio(sessionReader(FORMER), args, NOW);
    expect([r.category, r.result.status === 'ok' && r.result.total_cents]).toEqual(['regular', 60000]);
  });
  test('customer user asking for contractor category: no contractor rows visible -> sales review', async () => {
    const r = await consultarPrecio(sessionReader(CUSTOMER_USER), { zip: '94606', size_yd: 10, material_code: 'GENERAL', category: 'contractor' }, NOW);
    expect(r.result.status).toBe('needs_sales_review');
  });
  test('agent tool performs no writes (change log unchanged)', async () => {
    const before = psql('select count(*) from price_change_log').out[0];
    await consultarPrecio(sessionReader(SALES), args, NOW);
    expect(psql('select count(*) from price_change_log').out[0]).toBe(before);
  });
});
