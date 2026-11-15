// CAL 012 — Rental-day policy: the single shared configuration for extra rental days.
//
// Used by the quote calculator, sales screens, portal, contracts, messages and the
// Calsan agent. Pure TypeScript with no imports, so the website (Vite) and the
// backend functions (Deno) can both load this same file.
//
// STATUS: the new policy (v2, $50/day from day 8) is PREPARED, NOT ACTIVE.
// Until RENTAL_DAY_POLICY_ACTIVATION is set, every caller resolves to the legacy
// policy, which reproduces exactly the values the platform uses today
// ($15/day in the online quote calculator, $35/day in terms, contracts and
// overdue billing). See docs/CAL_012_RENTAL_DAYS.md before activating.
//
// Money is integer cents. Dates are calendar dates in America/Los_Angeles.

export type RentalChannel =
  /** Online quote calculator (/quote, sales "new quote" V3 flow). */
  | 'quote_calculator'
  /** Terms, contracts, price lists, FAQs, messages, overdue billing, agent. */
  | 'published_terms';

export interface RentalDayPolicy {
  version: string;
  status: 'in_force' | 'prepared';
  /** Calendar days included in the base price (weekends count). */
  includedDays: number;
  /** Price of each additional day, per channel, in cents. */
  extraDayRateCents: Record<RentalChannel, number>;
  /** First calendar date (America/Los_Angeles) the policy applies to NEW rentals. */
  effectiveFrom: string | null;
  countsWeekends: boolean;
  approvedBy: string | null;
  approvedOn: string | null;
  notes: string;
}

export const RENTAL_POLICY_TIME_ZONE = 'America/Los_Angeles';

/** What the platform charges today. Kept so existing quotes/orders/contracts are not changed. */
export const RENTAL_DAY_POLICY_LEGACY: RentalDayPolicy = Object.freeze({
  version: 'RDP-2026.03-legacy',
  status: 'in_force',
  includedDays: 7,
  extraDayRateCents: Object.freeze({ quote_calculator: 1500, published_terms: 3500 }),
  effectiveFrom: null,
  countsWeekends: true,
  approvedBy: null,
  approvedOn: null,
  notes: 'Inconsistent legacy values: $15/day in the online calculator, $35/day in terms, contracts and overdue billing.',
}) as RentalDayPolicy;

/** Policy confirmed by Fidel Calva on 2026-11-15 for NEW dumpster rentals. Not active yet. */
export const RENTAL_DAY_POLICY_V2: RentalDayPolicy = Object.freeze({
  version: 'RDP-2026.11-v2',
  status: 'prepared',
  includedDays: 7,
  extraDayRateCents: Object.freeze({ quote_calculator: 5000, published_terms: 5000 }),
  effectiveFrom: null,
  countsWeekends: true,
  approvedBy: 'Fidel Calva',
  approvedOn: '2026-11-15',
  notes: '7 calendar days included (Saturdays and Sundays count). $50 per additional day from day 8. extra = max(0, total_days - 7) x $50.',
}) as RentalDayPolicy;

export const RENTAL_DAY_POLICIES: readonly RentalDayPolicy[] = [RENTAL_DAY_POLICY_LEGACY, RENTAL_DAY_POLICY_V2];

export interface RentalDayPolicyActivation {
  version: string;
  /** YYYY-MM-DD in America/Los_Angeles. */
  effectiveFrom: string;
}

/**
 * ACTIVATION SWITCH. Keep null until the owner authorizes activation.
 * To activate: { version: 'RDP-2026.11-v2', effectiveFrom: 'YYYY-MM-DD' } — and follow
 * the checklist in docs/CAL_012_RENTAL_DAYS.md (backend config, snapshots, overdue billing).
 */
export const RENTAL_DAY_POLICY_ACTIVATION: RentalDayPolicyActivation | null = null;

/** Calendar date (YYYY-MM-DD) of an instant in America/Los_Angeles. */
export function laDateString(at: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: RENTAL_POLICY_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function isIsoDate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

export function findRentalDayPolicy(version: string | null | undefined): RentalDayPolicy | null {
  if (!version) return null;
  return RENTAL_DAY_POLICIES.find((p) => p.version === version) ?? null;
}

/** Policy that applies to a NEW rental created at `at`. */
export function resolveRentalDayPolicy(
  at: Date = new Date(),
  activation: RentalDayPolicyActivation | null = RENTAL_DAY_POLICY_ACTIVATION,
): RentalDayPolicy {
  if (!activation) return RENTAL_DAY_POLICY_LEGACY;
  const target = findRentalDayPolicy(activation.version);
  if (!target || !isIsoDate(activation.effectiveFrom)) return RENTAL_DAY_POLICY_LEGACY;
  if (laDateString(at) < activation.effectiveFrom) return RENTAL_DAY_POLICY_LEGACY;
  return { ...target, status: 'in_force', effectiveFrom: activation.effectiveFrom };
}

/** Policy in force right now for new rentals. */
export function currentRentalDayPolicy(): RentalDayPolicy {
  return resolveRentalDayPolicy(new Date());
}

function assertTotalDays(totalDays: number): void {
  if (!Number.isInteger(totalDays) || totalDays < 1 || totalDays > 365) {
    throw new RangeError(`totalDays must be an integer between 1 and 365 (got ${totalDays})`);
  }
}

/** max(0, total_days - included_days) */
export function extraRentalDays(totalDays: number, policy: RentalDayPolicy): number {
  assertTotalDays(totalDays);
  return Math.max(0, totalDays - policy.includedDays);
}

export function extraDayRateCents(policy: RentalDayPolicy, channel: RentalChannel = 'published_terms'): number {
  return policy.extraDayRateCents[channel];
}

/** Rate in whole dollars for display (all configured rates are whole dollars). */
export function extraDayRateDollars(policy: RentalDayPolicy, channel: RentalChannel = 'published_terms'): number {
  return extraDayRateCents(policy, channel) / 100;
}

/** max(0, total_days - 7) x rate, in cents. */
export function extraDayChargeCents(
  totalDays: number, policy: RentalDayPolicy, channel: RentalChannel = 'published_terms',
): number {
  return extraRentalDays(totalDays, policy) * extraDayRateCents(policy, channel);
}

export function extraDayChargeDollars(
  totalDays: number, policy: RentalDayPolicy, channel: RentalChannel = 'published_terms',
): number {
  return extraDayChargeCents(totalDays, policy, channel) / 100;
}

/** Terms to store on a NEW quote/order/contract so later changes never alter it. */
export interface RentalTermsSnapshot {
  rental_policy_version: string;
  included_days: number;
  extra_day_rate_cents: number;
}

export function rentalTermsSnapshot(
  policy: RentalDayPolicy, channel: RentalChannel = 'published_terms',
): RentalTermsSnapshot {
  return {
    rental_policy_version: policy.version,
    included_days: policy.includedDays,
    extra_day_rate_cents: extraDayRateCents(policy, channel),
  };
}

/**
 * Extra-day charge for an EXISTING record. Uses the terms stored on the record;
 * records created before activation (no snapshot) keep the legacy terms.
 */
export function extraDayChargeForRecordCents(
  record: Partial<RentalTermsSnapshot> | null | undefined,
  totalDays: number,
  legacyChannel: RentalChannel = 'published_terms',
): number {
  assertTotalDays(totalDays);
  if (record && Number.isInteger(record.extra_day_rate_cents) && Number.isInteger(record.included_days)) {
    return Math.max(0, totalDays - (record.included_days as number)) * (record.extra_day_rate_cents as number);
  }
  const stored = findRentalDayPolicy(record?.rental_policy_version);
  return extraDayChargeCents(totalDays, stored ?? RENTAL_DAY_POLICY_LEGACY, legacyChannel);
}

/**
 * Counts rental days between delivery and pickup calendar dates (YYYY-MM-DD, LA time).
 * The method is a PENDING DECISION (docs/CAL_012_RENTAL_DAYS.md §2), so it must be passed explicitly:
 *  - 'inclusive': delivery day is day 1 and pickup day counts (Mon -> next Mon = 8 days).
 *  - 'nights':    delivery day is day 0, pickup day counts (Mon -> next Mon = 7 days).
 */
export type DayCountingMethod = 'inclusive' | 'nights';

export function countRentalDays(deliveryDate: string, pickupDate: string, method: DayCountingMethod): number {
  if (!isIsoDate(deliveryDate) || !isIsoDate(pickupDate)) throw new RangeError('dates must be YYYY-MM-DD');
  const diff = Math.round((Date.parse(`${pickupDate}T00:00:00Z`) - Date.parse(`${deliveryDate}T00:00:00Z`)) / 86_400_000);
  if (diff < 0) throw new RangeError('pickup date is before delivery date');
  return method === 'inclusive' ? diff + 1 : Math.max(1, diff);
}

/** One-line customer-facing summary, EN/ES. */
export function extraDayPolicyText(policy: RentalDayPolicy, channel: RentalChannel = 'published_terms') {
  const rate = extraDayRateDollars(policy, channel);
  return {
    en: `${policy.includedDays}-day rental included. Extra days are $${rate}/day.`,
    es: `Incluye ${policy.includedDays} días de renta. Cada día adicional cuesta $${rate}.`,
  };
}
