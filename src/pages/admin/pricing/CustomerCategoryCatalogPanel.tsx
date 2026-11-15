// CAL 013 — Preview of the customer-category price catalog. PREPARED, NOT ACTIVE.
// Nothing here reads or writes the shared backend: the catalog tables are not created yet.
// The matrix comes from the pending structure; the simulator uses fictitious TEST rates.
import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Users, ShieldCheck, FlaskConical } from 'lucide-react';
import { buildPendingRateMatrix, zoneGroups, CATALOG_CELLS, CATALOG_DRAFT_VERSION } from '@/lib/pricing/pendingRateMatrix';
import { PRICE_CATEGORIES, type RateRow, type PriceCategory, type PriceResult } from '../../../../supabase/functions/_shared/customer-pricing';
import { priceForCaller, type PricingDataSource } from '../../../../supabase/functions/_shared/customer-price-service';

const money = (cents: number) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const RULES = [
  'The public website shows regular prices only.',
  'Each account has one category: regular, contractor, broker or commercial. New accounts start as regular.',
  'Only active staff with an administrative role can approve another category (with a reason; every change is logged).',
  'Signed-in customers see and quote with their authorized rate. The server decides the category and the price.',
  'New-customer promotions are separate and never stack with special rates or account agreements.',
  'Missing or unapproved rate: the quote goes to sales review. No price is guessed.',
  '7 calendar days included; $50 per additional day from day 8.',
];

// Fictitious TEST catalog for the simulator only.
const T = { catalog_version: 'TEST', included_days: 7, included_tons: 1, extra_day_rate_cents: 5000, overage_per_ton_cents: null, effective_from: '2026-01-01', effective_to: null } as const;
const TEST_RATES: RateRow[] = [
  { ...T, id: 'test-reg', scope: 'category', category: 'regular', zone_code: 'TEST-1', size_yd: 10, material_code: 'GENERAL', price_cents: 60000, approval_status: 'approved' },
  { ...T, id: 'test-con', scope: 'category', category: 'contractor', zone_code: 'TEST-1', size_yd: 10, material_code: 'GENERAL', price_cents: 55000, approval_status: 'approved' },
  { ...T, id: 'test-bro', scope: 'category', category: 'broker', zone_code: 'TEST-1', size_yd: 10, material_code: 'GENERAL', price_cents: null, approval_status: 'pending_approval', effective_from: null },
];
const TEST_DS = (category: PriceCategory): PricingDataSource => ({
  async getCategory() { return category; },
  async isNewCustomer() { return false; },
  async loadCatalog(cat) { return { rates: TEST_RATES.filter((r) => r.category === cat), promotions: [], zones: { '00001': 'TEST-1' } }; },
});

function resultText(r?: PriceResult) {
  if (!r) return '—';
  if (r.status === 'ok') return money(r.total_cents);
  if (r.status === 'needs_sales_review') return 'Sales review';
  return `Invalid (${r.reason})`;
}

export default function CustomerCategoryCatalogPanel() {
  const matrix = useMemo(() => buildPendingRateMatrix(), []);
  const zones = useMemo(() => zoneGroups(), []);
  const [zone, setZone] = useState(zones[0]?.zone_code ?? '');
  const [cell, setCell] = useState('10-GENERAL');
  const [simCategory, setSimCategory] = useState<PriceCategory>('contractor');
  const [simDays, setSimDays] = useState('10');
  const [sim, setSim] = useState<{ web?: PriceResult; sales?: PriceResult }>({});

  const [size, material] = cell.split('-');
  const cellRows = matrix.filter((r) => r.zone_code === zone && r.size_yd === Number(size) && r.material_code === material);

  useEffect(() => {
    const body = { zip: '00001', size_yd: 10, material_code: 'GENERAL', rental_days: Number(simDays) };
    const ds = TEST_DS(simCategory);
    Promise.all([
      priceForCaller(ds, { kind: 'customer', customerId: 'TEST-CUSTOMER' }, body),
      priceForCaller(ds, { kind: 'staff', userId: 'TEST-SALES', officeStaff: true }, { ...body, customer_id: 'TEST-CUSTOMER' }),
    ]).then(([w, s]) => setSim({ web: w.body.result, sales: s.body.result }));
  }, [simCategory, simDays]);

  return (
    <div className="p-6 space-y-6">
      <div>
        <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
          <Users className="w-5 h-5 text-primary" />
          Customer Category Catalog
          <Badge variant="outline">Prepared — not active</Badge>
        </h2>
        <p className="text-sm text-muted-foreground mt-1">Draft version {CATALOG_DRAFT_VERSION}. Prices by category, zone, size and material.</p>
      </div>

      <Alert>
        <ShieldCheck className="h-4 w-4" />
        <AlertTitle>Not connected yet</AlertTitle>
        <AlertDescription>
          The catalog tables are not created in the live backend. Website and sales keep using today's price list.
          No cell below has an approved price.
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Approved rules</CardTitle></CardHeader>
        <CardContent>
          <ul className="list-disc pl-5 space-y-1 text-sm text-muted-foreground">
            {RULES.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Pending rate matrix</CardTitle>
          <CardDescription>{matrix.length} cells · {zones.length} zones (current ZIP groups) · {CATALOG_CELLS.length} size/material combinations · 4 categories</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Category</TableHead><TableHead className="text-right">Cells</TableHead><TableHead className="text-right">Approved</TableHead><TableHead className="text-right">Pending</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {PRICE_CATEGORIES.map((c) => {
                const n = matrix.filter((r) => r.category === c).length;
                return <TableRow key={c}><TableCell className="capitalize">{c}</TableCell><TableCell className="text-right">{n}</TableCell><TableCell className="text-right">0</TableCell><TableCell className="text-right"><Badge variant="secondary">{n}</Badge></TableCell></TableRow>;
              })}
            </TableBody>
          </Table>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Zone</Label>
              <Select value={zone} onValueChange={setZone}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{zones.map((z) => <SelectItem key={z.zone_code} value={z.zone_code}>{z.zone_code} ({z.zips.length} ZIP)</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Size / material</Label>
              <Select value={cell} onValueChange={setCell}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{CATALOG_CELLS.map((c) => <SelectItem key={`${c.size_yd}-${c.material_code}`} value={`${c.size_yd}-${c.material_code}`}>{c.size_yd} yd · {c.material_code}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow><TableHead>Category</TableHead><TableHead>Price</TableHead><TableHead>List reference*</TableHead><TableHead>Days incl.</TableHead><TableHead>Extra day</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {cellRows.map((r) => (
                  <TableRow key={r.category}>
                    <TableCell className="capitalize">{r.category}</TableCell>
                    <TableCell><Badge variant="outline">Pending approval</Badge></TableCell>
                    <TableCell className="text-muted-foreground">{r.reference_list_price === null ? '—' : money(Math.round(r.reference_list_price * 100))}</TableCell>
                    <TableCell>{r.included_days}</TableCell>
                    <TableCell>${r.extra_day_rate}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="text-xs text-muted-foreground">
            * Today's website list (META 2026), shown for reference only. Its scope is not classified yet, so it is not assigned to any category.
            Missing in every cell: price, included weight/volume, overage per ton, extra charges, effective dates and approval.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2"><FlaskConical className="w-4 h-4 text-primary" />Simulator — fictitious TEST rates</CardTitle>
          <CardDescription>Same server calculation for the customer portal and the sales portal. TEST amounts, not Calsan prices.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Authorized category (from the account)</Label>
              <Select value={simCategory} onValueChange={(v) => setSimCategory(v as PriceCategory)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{PRICE_CATEGORIES.map((c) => <SelectItem key={c} value={c} className="capitalize">{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Rental days</Label>
              <Select value={simDays} onValueChange={setSimDays}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{['7', '8', '10', '14'].map((d) => <SelectItem key={d} value={d}>{d} days</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <Table>
            <TableHeader><TableRow><TableHead>Channel</TableHead><TableHead>Total</TableHead><TableHead>Extra days</TableHead></TableRow></TableHeader>
            <TableBody>
              {([['Customer portal', sim.web], ['Sales portal', sim.sales]] as const).map(([label, r]) => (
                <TableRow key={label}>
                  <TableCell>{label}</TableCell>
                  <TableCell className="font-medium">{resultText(r)}</TableCell>
                  <TableCell>{r?.status === 'ok' ? `${r.extra_days} × $50 = ${money(r.extra_day_cents)}` : '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
