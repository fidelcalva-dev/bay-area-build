-- CAL 012 — PREPARED, NOT APPLIED. Do not run until Fidel authorizes activation.
-- Additive only: no existing column is changed, no existing row is repriced.
-- NULL in the new columns = record created before activation = legacy terms (kept as agreed).

CREATE TABLE IF NOT EXISTS public.rental_day_policies (
  version              text PRIMARY KEY,
  included_days        integer NOT NULL CHECK (included_days BETWEEN 1 AND 60),
  extra_day_rate_cents integer NOT NULL CHECK (extra_day_rate_cents >= 0),
  counts_weekends      boolean NOT NULL DEFAULT true,
  day_counting_method  text CHECK (day_counting_method IN ('inclusive','nights')),
  calsan_delay_rule    text,
  effective_from       date,              -- America/Los_Angeles calendar date
  status               text NOT NULL DEFAULT 'prepared' CHECK (status IN ('prepared','in_force','retired')),
  approved_by          text,
  approved_on          date,
  notes                text,
  created_at           timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.rental_day_policies TO authenticated;
GRANT ALL ON public.rental_day_policies TO service_role;
ALTER TABLE public.rental_day_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Office staff can read rental day policies"
  ON public.rental_day_policies FOR SELECT TO authenticated
  USING (public.current_user_is_office_staff());

-- Terms snapshot on each NEW quote / order / contract.
ALTER TABLE public.quotes          ADD COLUMN IF NOT EXISTS rental_policy_version text,
                                   ADD COLUMN IF NOT EXISTS rental_included_days integer,
                                   ADD COLUMN IF NOT EXISTS extra_day_rate_cents integer;
ALTER TABLE public.orders          ADD COLUMN IF NOT EXISTS rental_policy_version text,
                                   ADD COLUMN IF NOT EXISTS extra_day_rate_cents integer;
ALTER TABLE public.quote_contracts ADD COLUMN IF NOT EXISTS rental_policy_version text,
                                   ADD COLUMN IF NOT EXISTS extra_day_rate_cents integer;

-- Record when Calsan received the customer's pickup request (needed for the Calsan-delay rule).
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS pickup_requested_at timestamptz,
                          ADD COLUMN IF NOT EXISTS pickup_delay_cause text
                            CHECK (pickup_delay_cause IN ('calsan','customer','none'));
