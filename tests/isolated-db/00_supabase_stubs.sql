-- Minimal replica of the Supabase pieces the CAL 013 migration depends on.
-- Helper function bodies are copied verbatim from the shared database (read-only lookup, 2026-11-15).
-- Runs ONLY in the local isolated database (socket /tmp/pgiso, port 55432).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub', '')::uuid $$;
GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;

CREATE TYPE public.app_role AS ENUM ('admin','moderator','user','customer','dispatcher','finance','driver','sales',
  'owner_operator','system_admin','ops_admin','finance_admin','sales_admin','read_only_admin','cs','cs_agent',
  'billing_specialist','executive','owner','sales_rep','customer_service','fleet_maintenance','marketing_seo','read_only');
CREATE TABLE public.user_roles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, role public.app_role NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (user_id, role));
CREATE TABLE public.staff_users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, email text NOT NULL, full_name text NOT NULL, department text NOT NULL DEFAULT 'ops', status text NOT NULL DEFAULT 'active');
CREATE TABLE public.customers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_name text, user_id uuid, customer_type text, contractor_tier text, created_at timestamptz DEFAULT now());
CREATE TABLE public.quotes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), display_id text, status text, zip_code text, user_selected_size_yards int, material_type text, rental_days int, subtotal numeric, customer_id uuid, created_at timestamptz DEFAULT now());

CREATE OR REPLACE FUNCTION public.staff_is_deactivated(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT _user_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.staff_users s
    WHERE s.user_id = _user_id AND s.status IN ('inactive','disabled','suspended','terminated'))
$function$;
CREATE OR REPLACE FUNCTION public.has_any_role(_user_id uuid, _roles app_role[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = ANY(_roles))
     AND NOT public.staff_is_deactivated(_user_id)
$function$;
CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT _user_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.user_roles r
                WHERE r.user_id = _user_id AND r.role::text NOT IN ('customer','user'))
    AND NOT EXISTS (SELECT 1 FROM public.staff_users s
                    WHERE s.user_id = _user_id AND s.status IS DISTINCT FROM 'active')
$function$;
CREATE OR REPLACE FUNCTION public.current_user_is_office_staff() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT auth.uid() IS NOT NULL
    AND public.is_staff(auth.uid())
    AND NOT public.staff_is_deactivated(auth.uid())
    AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid()
      AND r.role::text IN ('admin','system_admin','owner','executive','ops_admin','sales','sales_admin','sales_rep',
                           'dispatcher','cs','cs_agent','customer_service','finance','finance_admin','billing_specialist'))
$function$;
