// CAL 012 — Website entry point for the shared rental-day policy.
// The policy lives in ONE file that the backend functions can also load:
// supabase/functions/_shared/rental-policy.ts. Do not define day rates anywhere else.
export * from '../../../supabase/functions/_shared/rental-policy';

import {
  currentRentalDayPolicy, extraDayRateDollars,
} from '../../../supabase/functions/_shared/rental-policy';

/** Policy for new rentals, resolved when the page loads. */
export const CURRENT_RENTAL_POLICY = currentRentalDayPolicy();
/** $/day shown in terms, contracts, price lists, FAQs and messages. */
export const TERMS_EXTRA_DAY_RATE = extraDayRateDollars(CURRENT_RENTAL_POLICY, 'published_terms');
/** $/day charged by the online quote calculator. */
export const QUOTE_EXTRA_DAY_RATE = extraDayRateDollars(CURRENT_RENTAL_POLICY, 'quote_calculator');
