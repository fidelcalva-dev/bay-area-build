-- Fictitious data (no real customers). Exists BEFORE the migration to prove nothing is changed.
INSERT INTO public.customers (id, company_name, customer_type, contractor_tier) VALUES
 ('00000000-0000-4000-a000-000000000c01','TEST Regular Homeowner','homeowner',NULL),
 ('00000000-0000-4000-a000-000000000c02','TEST Contractor LLC','contractor','CONTRACTOR_TIER_1'),
 ('00000000-0000-4000-a000-000000000c03','TEST Broker Co','homeowner',NULL);
INSERT INTO public.quotes (id, display_id, status, zip_code, user_selected_size_yards, material_type, rental_days, subtotal, customer_id) VALUES
 ('00000000-0000-4000-a000-0000000000a1','TEST-1','converted','94606',40,'general',14,1175,'00000000-0000-4000-a000-000000000c02'),
 ('00000000-0000-4000-a000-0000000000a2','TEST-2','accepted','94610',20,'general',10,758,'00000000-0000-4000-a000-000000000c01');
-- Staff: admin (active), sales (active), admin deactivated
INSERT INTO public.user_roles (user_id, role) VALUES
 ('00000000-0000-4000-a000-00000000ad01','admin'),
 ('00000000-0000-4000-a000-00000000ba01','sales');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-4000-a000-00000000ad02','admin');
INSERT INTO public.staff_users (user_id, email, full_name, status) VALUES
 ('00000000-0000-4000-a000-00000000ad01','admin@calsan.test','TEST Admin','active'),
 ('00000000-0000-4000-a000-00000000ba01','sales@calsan.test','TEST Sales','active'),
 ('00000000-0000-4000-a000-00000000ad02','former@calsan.test','TEST Former Admin','disabled');
