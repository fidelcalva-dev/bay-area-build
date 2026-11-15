# CAL 012 — Backend changes prepared, NOT deployed

These functions run on the shared backend (preview and published site). Editing them deploys them,
so they were left untouched. Apply on activation day, after 01_rental_policy_schema.sql.

All of them import the same file: `supabase/functions/_shared/rental-policy.ts`.

| Function | Today | Change on activation |
|---|---|---|
| `calsan-dumpster-ai` (public website chat) | "$35/day" written 3 times in the prompt (lines ~219, 303, 389) | `import { currentRentalDayPolicy, extraDayPolicyText } from "../_shared/rental-policy.ts"` and insert `extraDayPolicyText(currentRentalDayPolicy()).en` instead of the fixed text |
| `generate-internal-pdf` | "OVERDUE RATE: $35/day" | same import; `OVERDUE RATE: $${extraDayRateDollars(currentRentalDayPolicy())}/day for new rentals; older orders keep their stored rate` |
| `calsan-agent` (staff, read-only) | does not know the policy | add policy summary (version, effective date, formula) to its fixed context; read `rental_policy_version` / `extra_day_rate_cents` from quotes and orders |
| `save-quote` | stores `rental_days` and browser subtotal | store `rentalTermsSnapshot(resolveRentalDayPolicy(new Date()), 'quote_calculator')` in the new quote columns; recompute the extra-day amount on the server |
| `create-order-from-quote` | copies `rental_days` | copy the quote snapshot to the order (never re-resolve: a quote sent before the effective date keeps its terms — see pending decision 4) |
| `overdue-billing-daily` (cron 06:00 UTC daily, `overdue.auto_bill_enabled = true`) | one global rate `overdue.daily_rate` = 35 for every order | per order: `extraDayChargeForRecordCents(order, days)`; orders without snapshot keep the legacy $35. Billable days must follow the counting method and exclude Calsan-delay days |
| `send-outbound-quote` / contract templates | text comes from the website (`EXTRA_DAY_NOTICE`) | none beyond bumping `TERMS_VERSION` / `CONTRACT_VERSION` in `src/lib/policyLanguage.ts` |

Database rows that still say $35 (left as is; they are not read by the calculator):
`rental_term_catalog` (4 rows), `pricing_rules` (1), `market_size_pricing.overdue_daily_rate` (33),
`dumpster_pricing.extra_day_fee` (30), `market_templates.default_overdue_daily_rate`.
Update them to 50 on activation day only if Finance confirms they are still used.
