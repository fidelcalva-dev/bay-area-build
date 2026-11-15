-- CAL 012 — PREPARED DATA, NOT APPLIED. Run through the data tool (not a migration) on activation day.
-- Replace :EFFECTIVE_FROM and :METHOD once Fidel decides (docs/CAL_012_RENTAL_DAYS.md §5).
INSERT INTO public.rental_day_policies (version, included_days, extra_day_rate_cents, status, approved_by, notes)
VALUES ('RDP-2026.03-legacy', 7, 3500, 'retired', NULL,
        'Legacy: $15/day shown by online calculator, $35/day in terms, contracts and overdue billing.')
ON CONFLICT (version) DO NOTHING;
INSERT INTO public.rental_day_policies
  (version, included_days, extra_day_rate_cents, counts_weekends, day_counting_method, effective_from, status, approved_by, approved_on, notes)
VALUES ('RDP-2026.11-v2', 7, 5000, true, :METHOD, :EFFECTIVE_FROM, 'in_force', 'Fidel Calva', '2026-11-15',
        'extra = max(0, total_days - 7) x $50. New rentals only.')
ON CONFLICT (version) DO UPDATE SET effective_from = EXCLUDED.effective_from, status = 'in_force',
  day_counting_method = EXCLUDED.day_counting_method;
-- Overdue automation reads this key. Only change it together with the per-order snapshot
-- (03_backend_changes.md) or every EXISTING order would be billed at $50.
-- UPDATE public.config_settings SET value = '50' WHERE category = 'overdue' AND key = 'daily_rate';
