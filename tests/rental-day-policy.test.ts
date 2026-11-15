// CAL 012 — Rental-day policy confirmed by Fidel (2026-11-15): 7 calendar days included,
// $50 per additional day from day 8. Prepared, not active.
// Run: bun test ./tests/rental-day-policy.test.ts
import { describe, expect, test } from 'bun:test';
import {
  RENTAL_DAY_POLICY_V2, RENTAL_DAY_POLICY_LEGACY, RENTAL_DAY_POLICY_ACTIVATION,
  resolveRentalDayPolicy, currentRentalDayPolicy, extraDayChargeCents, extraRentalDays,
  extraDayChargeForRecordCents, rentalTermsSnapshot, countRentalDays, laDateString,
} from '../src/lib/pricing/rentalPolicy';

const v2 = RENTAL_DAY_POLICY_V2;

describe('new policy v2: max(0, days - 7) x $50', () => {
  test('7 days: $0 extra', () => expect(extraDayChargeCents(7, v2)).toBe(0));
  test('8 days: $50 extra', () => expect(extraDayChargeCents(8, v2)).toBe(5000));
  test('10 days: $150 extra', () => expect(extraDayChargeCents(10, v2)).toBe(15000));
  test('14 days: $350 extra', () => expect(extraDayChargeCents(14, v2)).toBe(35000));
  test('short rental (3 days): $0, never negative', () => expect(extraDayChargeCents(3, v2)).toBe(0));
  test('same rate in calculator and terms', () => {
    expect(extraDayChargeCents(10, v2, 'quote_calculator')).toBe(15000);
    expect(extraDayChargeCents(10, v2, 'published_terms')).toBe(15000);
  });
  test('7 included days, weekends count', () => {
    expect(v2.includedDays).toBe(7);
    expect(v2.countsWeekends).toBe(true);
    expect(extraRentalDays(8, v2)).toBe(1);
  });
  test('invalid day counts are rejected, not guessed', () => {
    expect(() => extraDayChargeCents(0, v2)).toThrow();
    expect(() => extraDayChargeCents(7.5, v2)).toThrow();
  });
});

describe('not active yet', () => {
  test('activation switch is off', () => expect(RENTAL_DAY_POLICY_ACTIVATION).toBeNull());
  test('today every caller still gets the legacy values ($15 calculator / $35 terms)', () => {
    const p = currentRentalDayPolicy();
    expect(p.version).toBe(RENTAL_DAY_POLICY_LEGACY.version);
    expect(extraDayChargeCents(10, p, 'quote_calculator')).toBe(4500);
    expect(extraDayChargeCents(10, p, 'published_terms')).toBe(10500);
  });
});

describe('activation by effective date (America/Los_Angeles)', () => {
  const activation = { version: 'RDP-2026.11-v2', effectiveFrom: '2026-12-01' };
  test('day before effective date (LA) -> legacy', () => {
    // 2026-12-01 07:59 UTC = 2026-11-30 23:59 in Los Angeles
    expect(resolveRentalDayPolicy(new Date('2026-12-01T07:59:00Z'), activation).version).toBe('RDP-2026.03-legacy');
  });
  test('first minute of effective date (LA) -> v2 with version and date recorded', () => {
    const p = resolveRentalDayPolicy(new Date('2026-12-01T08:00:00Z'), activation);
    expect(p.version).toBe('RDP-2026.11-v2');
    expect(p.status).toBe('in_force');
    expect(p.effectiveFrom).toBe('2026-12-01');
  });
  test('unknown version or bad date never activates', () => {
    expect(resolveRentalDayPolicy(new Date('2027-01-01T12:00:00Z'), { version: 'X', effectiveFrom: '2026-12-01' }).version).toBe('RDP-2026.03-legacy');
    expect(resolveRentalDayPolicy(new Date('2027-01-01T12:00:00Z'), { version: 'RDP-2026.11-v2', effectiveFrom: 'soon' }).version).toBe('RDP-2026.03-legacy');
  });
  test('LA calendar date', () => expect(laDateString(new Date('2026-11-16T05:00:00Z'))).toBe('2026-11-15'));
});

describe('existing quotes, orders and contracts keep their terms', () => {
  test('record without stored terms (created before activation) keeps legacy $35/day', () => {
    expect(extraDayChargeForRecordCents(null, 10)).toBe(10500);
    expect(extraDayChargeForRecordCents({}, 10)).toBe(10500);
  });
  test('record with stored legacy terms is not repriced to $50', () => {
    expect(extraDayChargeForRecordCents({ included_days: 7, extra_day_rate_cents: 1500 }, 10)).toBe(4500);
  });
  test('new record snapshot stores v2 terms and is charged $50/day', () => {
    const snap = rentalTermsSnapshot(v2);
    expect(snap).toEqual({ rental_policy_version: 'RDP-2026.11-v2', included_days: 7, extra_day_rate_cents: 5000 });
    expect(extraDayChargeForRecordCents(snap, 14)).toBe(35000);
  });
});

describe('day counting options (pending decision)', () => {
  test('inclusive: Mon delivery -> Sun pickup = 7 days; next Mon = 8', () => {
    expect(countRentalDays('2026-11-16', '2026-11-22', 'inclusive')).toBe(7);
    expect(countRentalDays('2026-11-16', '2026-11-23', 'inclusive')).toBe(8);
  });
  test('nights: Mon delivery -> next Mon pickup = 7 days; Tue = 8', () => {
    expect(countRentalDays('2026-11-16', '2026-11-23', 'nights')).toBe(7);
    expect(countRentalDays('2026-11-16', '2026-11-24', 'nights')).toBe(8);
  });
  test('pickup before delivery is rejected', () => {
    expect(() => countRentalDays('2026-11-16', '2026-11-15', 'inclusive')).toThrow();
  });
});
