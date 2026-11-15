-- Fictitious catalog (TEST amounts, not Calsan prices). Inserted as service role (no auth.uid()).
INSERT INTO public.price_catalog_versions (version_code, label, status, effective_from)
VALUES ('TEST-2026-A','TEST catalog (fictitious)','approved','2026-01-01');
INSERT INTO public.price_zone_zips (catalog_version, zip, zone_code) VALUES
 ('TEST-2026-A','94606','Z-TEST-1'), ('TEST-2026-A','94610','Z-TEST-1'), ('TEST-2026-A','95112','Z-TEST-2');
INSERT INTO public.customer_rate_cards (id, catalog_version, category, zone_code, size_yd, material_code, price_cents, included_days, included_tons, extra_day_rate_cents, overage_per_ton_cents, effective_from, approval_status, source) VALUES
 ('00000000-0000-4000-a000-00000000e001','TEST-2026-A','regular','Z-TEST-1',10,'GENERAL',60000,7,1,5000,NULL,'2026-01-01','approved','TEST'),
 ('00000000-0000-4000-a000-00000000e002','TEST-2026-A','contractor','Z-TEST-1',10,'GENERAL',55000,7,1,5000,NULL,'2026-01-01','approved','TEST'),
 ('00000000-0000-4000-a000-00000000e003','TEST-2026-A','broker','Z-TEST-1',10,'GENERAL',NULL,7,1,5000,NULL,NULL,'pending_approval','TEST'),
 ('00000000-0000-4000-a000-00000000e004','TEST-2026-A','regular','Z-TEST-2',10,'GENERAL',NULL,7,1,5000,NULL,NULL,'draft','TEST');
INSERT INTO public.account_rate_agreements (id, customer_id, agreement_ref, zone_code, size_yd, material_code, price_cents, included_days, included_tons, extra_day_rate_cents, effective_from, approval_status) VALUES
 ('00000000-0000-4000-a000-00000000f001','00000000-0000-4000-a000-000000000c02','TEST-AGR-1','Z-TEST-1',20,'GENERAL',70000,7,2,5000,'2026-01-01','approved');
INSERT INTO public.customer_promotions (code, label, discount_cents, effective_from, approval_status)
VALUES ('TESTNEW25','TEST new customer $25 off',2500,'2026-01-01','approved');
-- Fictitious contractor category, approved by the active admin
SELECT set_config('request.jwt.claims','{"sub":"00000000-0000-4000-a000-00000000ad01"}', false);
SELECT public.set_customer_price_category('00000000-0000-4000-a000-000000000c02','contractor','TEST approval');
SELECT set_config('request.jwt.claims','', false);
