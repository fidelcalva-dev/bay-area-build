// CAL 013 — Pending rate matrix for the customer-category catalog (PREPARED, NOT ACTIVE).
// Every cell starts WITHOUT an approved price. The current website list (META 2026) is shown
// only as a REFERENCE: its scope is still unclassified and it is not assigned to any category.
import { getExactListPrice, getPriceListZips, getZipGroupCode, INCLUDED_TONS } from '@/lib/price-list-data';
import { PRICE_CATEGORIES, type PriceCategory, type MaterialCode } from '../../../supabase/functions/_shared/customer-pricing';
import { RENTAL_DAY_POLICY_V2 } from './rentalPolicy';

export const CATALOG_DRAFT_VERSION = 'CAT-2026.11-draft';

/** Sizes and materials offered in the current list (5 yd general only; clean/mixed only 8 and 10 yd). */
export const CATALOG_CELLS: { size_yd: number; material_code: MaterialCode }[] = [
  { size_yd: 5, material_code: 'GENERAL' },
  { size_yd: 8, material_code: 'GENERAL' }, { size_yd: 8, material_code: 'CLEAN' }, { size_yd: 8, material_code: 'MIXED_SOIL' },
  { size_yd: 10, material_code: 'GENERAL' }, { size_yd: 10, material_code: 'CLEAN' }, { size_yd: 10, material_code: 'MIXED_SOIL' },
  ...[15, 20, 25, 30, 40, 50].map((s) => ({ size_yd: s, material_code: 'GENERAL' as MaterialCode })),
];

const LIST_MATERIAL: Record<MaterialCode, string> = { GENERAL: 'GENERAL', CLEAN: 'CLEAN_SOIL', MIXED_SOIL: 'MIXED' };

export interface PendingRateRow {
  catalog_version: string;
  category: PriceCategory;
  zone_code: string;
  zip_count: number;
  size_yd: number;
  material_code: MaterialCode;
  reference_list_price: number | null;   // META 2026 website list — reference only
  price_to_approve: null;
  included_days: number;
  extra_day_rate: number;
  included_tons_reference: number | null;
  overage_per_ton: null;                 // pending: $165 vs $65 contradiction
  extra_charges: null;
  effective_from: null;
  approval_status: 'pending_approval';
  missing: string[];
}

export function zoneGroups(): { zone_code: string; zips: string[] }[] {
  const m = new Map<string, string[]>();
  for (const z of getPriceListZips()) {
    const g = getZipGroupCode(z);
    if (!g) continue;
    m.set(g, [...(m.get(g) ?? []), z]);
  }
  return [...m.entries()].map(([zone_code, zips]) => ({ zone_code, zips: zips.sort() })).sort((a, b) => a.zone_code.localeCompare(b.zone_code));
}

export function buildPendingRateMatrix(): PendingRateRow[] {
  const zones = zoneGroups();
  const rows: PendingRateRow[] = [];
  for (const category of PRICE_CATEGORIES) {
    for (const z of zones) {
      for (const c of CATALOG_CELLS) {
        rows.push({
          catalog_version: CATALOG_DRAFT_VERSION, category, zone_code: z.zone_code, zip_count: z.zips.length,
          size_yd: c.size_yd, material_code: c.material_code,
          reference_list_price: getExactListPrice(z.zips[0], c.size_yd, LIST_MATERIAL[c.material_code]),
          price_to_approve: null,
          included_days: RENTAL_DAY_POLICY_V2.includedDays,
          extra_day_rate: RENTAL_DAY_POLICY_V2.extraDayRateCents.published_terms / 100,
          included_tons_reference: c.material_code === 'GENERAL' ? INCLUDED_TONS[c.size_yd] ?? null : null,
          overage_per_ton: null, extra_charges: null, effective_from: null,
          approval_status: 'pending_approval',
          missing: ['precio', 'peso/volumen incluido', 'sobrepeso por tonelada', 'cargos adicionales', 'vigencia', 'aprobación'],
        });
      }
    }
  }
  return rows;
}
