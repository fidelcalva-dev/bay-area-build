-- CAL 013 — Central price catalog by customer category.
-- PREPARED, NOT APPLIED to the shared backend. Tested only in an isolated local database
-- (tests/isolated-db). Additive only: no existing table, column or row is changed.
-- Prices are integer cents. A NULL price means "pending approval" and can never be quoted.
-- Depends on existing helpers: public.has_any_role, public.current_user_is_office_staff, public.customers.

-- 1) Catalog versions (one row per approved price list; nothing is effective until approved)
CREATE TABLE IF NOT EXISTS public.price_catalog_versions (
  version_code   text PRIMARY KEY,
  label          text NOT NULL,
  status         text NOT NULL DEFAULT 'draft'
                 CHECK (status IN ('draft','pending_approval','approved','retired')),
  effective_from date,
  effective_to   date,
  approved_by    uuid,
  approved_at    timestamptz,
  notes          text,
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- 2) ZIP -> zone per catalog version (zones can change between versions)
CREATE TABLE IF NOT EXISTS public.price_zone_zips (
  catalog_version text NOT NULL REFERENCES public.price_catalog_versions(version_code),
  zip             text NOT NULL CHECK (zip ~ '^\d{5}$'),
  zone_code       text NOT NULL,
  PRIMARY KEY (catalog_version, zip)
);

-- 3) Price category of each customer account. Default 'regular'.
CREATE TABLE IF NOT EXISTS public.customer_price_category (
  customer_id  uuid PRIMARY KEY REFERENCES public.customers(id) ON DELETE CASCADE,
  category     text NOT NULL DEFAULT 'regular'
               CHECK (category IN ('regular','contractor','broker','commercial')),
  approved_by  uuid,
  approved_at  timestamptz,
  reason       text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- 4) Category rate cards
CREATE TABLE IF NOT EXISTS public.customer_rate_cards (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  catalog_version       text NOT NULL REFERENCES public.price_catalog_versions(version_code),
  category              text NOT NULL CHECK (category IN ('regular','contractor','broker','commercial')),
  zone_code             text NOT NULL,
  size_yd               integer NOT NULL CHECK (size_yd > 0),
  material_code         text NOT NULL CHECK (material_code IN ('GENERAL','CLEAN','MIXED_SOIL')),
  price_cents           integer CHECK (price_cents IS NULL OR price_cents > 0),
  included_days         integer NOT NULL DEFAULT 7 CHECK (included_days BETWEEN 1 AND 60),
  included_tons         numeric(6,2),
  included_volume_yd    numeric(6,2),
  extra_day_rate_cents  integer NOT NULL DEFAULT 5000 CHECK (extra_day_rate_cents >= 0),
  overage_per_ton_cents integer,
  extra_charges         jsonb NOT NULL DEFAULT '{}'::jsonb,
  effective_from        date,
  effective_to          date,
  approval_status       text NOT NULL DEFAULT 'draft'
                        CHECK (approval_status IN ('draft','pending_approval','approved','rejected','retired')),
  approved_by           uuid,
  approved_at           timestamptz,
  source                text,
  notes                 text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (catalog_version, category, zone_code, size_yd, material_code)
);

-- 5) Account-specific agreements (override the category card for one customer)
CREATE TABLE IF NOT EXISTS public.account_rate_agreements (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id           uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  agreement_ref         text,
  zone_code             text NOT NULL,
  size_yd               integer NOT NULL CHECK (size_yd > 0),
  material_code         text NOT NULL CHECK (material_code IN ('GENERAL','CLEAN','MIXED_SOIL')),
  price_cents           integer CHECK (price_cents IS NULL OR price_cents > 0),
  included_days         integer NOT NULL DEFAULT 7 CHECK (included_days BETWEEN 1 AND 60),
  included_tons         numeric(6,2),
  included_volume_yd    numeric(6,2),
  extra_day_rate_cents  integer NOT NULL DEFAULT 5000 CHECK (extra_day_rate_cents >= 0),
  overage_per_ton_cents integer,
  extra_charges         jsonb NOT NULL DEFAULT '{}'::jsonb,
  effective_from        date,
  effective_to          date,
  approval_status       text NOT NULL DEFAULT 'draft'
                        CHECK (approval_status IN ('draft','pending_approval','approved','rejected','retired')),
  approved_by           uuid,
  approved_at           timestamptz,
  notes                 text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS account_rate_agreements_one_approved
  ON public.account_rate_agreements (customer_id, zone_code, size_yd, material_code, effective_from)
  WHERE approval_status = 'approved';

-- 6) New-customer promotions: managed separately, never stacked with special rates.
CREATE TABLE IF NOT EXISTS public.customer_promotions (
  code             text PRIMARY KEY,
  label            text NOT NULL,
  audience         text NOT NULL DEFAULT 'new_customer' CHECK (audience IN ('new_customer')),
  discount_cents   integer CHECK (discount_cents IS NULL OR discount_cents > 0),
  discount_percent numeric(5,2) CHECK (discount_percent IS NULL OR (discount_percent > 0 AND discount_percent <= 50)),
  stacks_with_special_rates boolean NOT NULL DEFAULT false CHECK (stacks_with_special_rates = false),
  effective_from   date,
  effective_to     date,
  approval_status  text NOT NULL DEFAULT 'draft'
                   CHECK (approval_status IN ('draft','pending_approval','approved','rejected','retired')),
  approved_by      uuid,
  approved_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK ((discount_cents IS NULL) <> (discount_percent IS NULL))
);

-- 7) Change log for rates, agreements, promotions and account categories
CREATE TABLE IF NOT EXISTS public.price_change_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  table_name  text NOT NULL,
  row_key     text NOT NULL,
  action      text NOT NULL,
  old_row     jsonb,
  new_row     jsonb,
  changed_by  uuid,
  changed_at  timestamptz NOT NULL DEFAULT now()
);

-- Who may approve prices and categories (active staff with an administrative role)
CREATE OR REPLACE FUNCTION public.can_approve_pricing(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _user_id IS NOT NULL
     AND public.has_any_role(_user_id, ARRAY['admin','system_admin','owner']::public.app_role[])
$$;

-- Approval rules (trigger, not CHECK, because they depend on the caller)
CREATE OR REPLACE FUNCTION public.enforce_price_approval()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.approval_status = 'approved' THEN
    IF TG_TABLE_NAME <> 'customer_promotions' THEN
      IF NEW.price_cents IS NULL THEN
        RAISE EXCEPTION 'A rate without price cannot be approved' USING ERRCODE = '23514';
      END IF;
    END IF;
    IF NEW.effective_from IS NULL THEN
      RAISE EXCEPTION 'An approved rate needs an effective date' USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'INSERT' OR OLD.approval_status IS DISTINCT FROM 'approved' THEN
      IF auth.uid() IS NOT NULL AND NOT public.can_approve_pricing(auth.uid()) THEN
        RAISE EXCEPTION 'Only active administrative staff can approve prices' USING ERRCODE = '42501';
      END IF;
      NEW.approved_by := COALESCE(auth.uid(), NEW.approved_by);
      NEW.approved_at := now();
    ELSIF auth.uid() IS NOT NULL AND NOT public.can_approve_pricing(auth.uid()) THEN
      RAISE EXCEPTION 'Approved rates can only be changed by administrative staff' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_TABLE_NAME <> 'customer_promotions' THEN NEW.updated_at := now(); END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.log_price_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE k text;
BEGIN
  k := COALESCE(
    to_jsonb(COALESCE(NEW, OLD))->>'id',
    to_jsonb(COALESCE(NEW, OLD))->>'customer_id',
    to_jsonb(COALESCE(NEW, OLD))->>'code');
  INSERT INTO public.price_change_log (table_name, row_key, action, old_row, new_row, changed_by)
  VALUES (TG_TABLE_NAME, k, TG_OP,
          CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
          CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END,
          auth.uid());
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE TRIGGER trg_rate_cards_approval BEFORE INSERT OR UPDATE ON public.customer_rate_cards
  FOR EACH ROW EXECUTE FUNCTION public.enforce_price_approval();
CREATE TRIGGER trg_agreements_approval BEFORE INSERT OR UPDATE ON public.account_rate_agreements
  FOR EACH ROW EXECUTE FUNCTION public.enforce_price_approval();
CREATE TRIGGER trg_promotions_approval BEFORE INSERT OR UPDATE ON public.customer_promotions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_price_approval();
CREATE TRIGGER trg_rate_cards_log AFTER INSERT OR UPDATE OR DELETE ON public.customer_rate_cards
  FOR EACH ROW EXECUTE FUNCTION public.log_price_change();
CREATE TRIGGER trg_agreements_log AFTER INSERT OR UPDATE OR DELETE ON public.account_rate_agreements
  FOR EACH ROW EXECUTE FUNCTION public.log_price_change();
CREATE TRIGGER trg_promotions_log AFTER INSERT OR UPDATE OR DELETE ON public.customer_promotions
  FOR EACH ROW EXECUTE FUNCTION public.log_price_change();
CREATE TRIGGER trg_category_log AFTER INSERT OR UPDATE OR DELETE ON public.customer_price_category
  FOR EACH ROW EXECUTE FUNCTION public.log_price_change();

-- New accounts start as 'regular'
CREATE OR REPLACE FUNCTION public.assign_regular_price_category()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.customer_price_category (customer_id, category, reason)
  VALUES (NEW.id, 'regular', 'default on account creation')
  ON CONFLICT (customer_id) DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_customers_regular_category AFTER INSERT ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.assign_regular_price_category();

-- Backfill: every existing account starts as 'regular' (no special rate is assigned automatically)
INSERT INTO public.customer_price_category (customer_id, category, reason)
SELECT id, 'regular', 'backfill CAL 013 (default)' FROM public.customers
ON CONFLICT (customer_id) DO NOTHING;

-- The ONLY way to change a category: active administrative staff, with a reason.
CREATE OR REPLACE FUNCTION public.set_customer_price_category(_customer_id uuid, _category text, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_approve_pricing(auth.uid()) THEN
    RAISE EXCEPTION 'Only active administrative staff can change a price category' USING ERRCODE = '42501';
  END IF;
  IF _category NOT IN ('regular','contractor','broker','commercial') THEN
    RAISE EXCEPTION 'Unknown category %', _category USING ERRCODE = '22023';
  END IF;
  IF coalesce(btrim(_reason), '') = '' THEN
    RAISE EXCEPTION 'A reason is required' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.customer_price_category (customer_id, category, approved_by, approved_at, reason, updated_at)
  VALUES (_customer_id, _category, auth.uid(), now(), _reason, now())
  ON CONFLICT (customer_id) DO UPDATE
    SET category = EXCLUDED.category, approved_by = EXCLUDED.approved_by,
        approved_at = EXCLUDED.approved_at, reason = EXCLUDED.reason, updated_at = now();
END $$;
REVOKE ALL ON FUNCTION public.set_customer_price_category(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_customer_price_category(uuid, text, text) TO authenticated;

-- Grants (table privileges; RLS below narrows rows)
GRANT SELECT ON public.price_catalog_versions, public.price_zone_zips TO anon, authenticated;
GRANT SELECT ON public.customer_rate_cards, public.customer_promotions TO anon, authenticated;
GRANT INSERT, UPDATE ON public.price_catalog_versions, public.price_zone_zips,
                        public.customer_rate_cards, public.customer_promotions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.account_rate_agreements TO authenticated;
GRANT SELECT ON public.customer_price_category, public.price_change_log TO authenticated;
GRANT ALL ON public.price_catalog_versions, public.price_zone_zips, public.customer_price_category,
             public.customer_rate_cards, public.account_rate_agreements, public.customer_promotions,
             public.price_change_log TO service_role;

ALTER TABLE public.price_catalog_versions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_zone_zips         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_price_category ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_rate_cards     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_rate_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_promotions     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_change_log        ENABLE ROW LEVEL SECURITY;

-- Versions and zones: public read only once approved; staff read all; admins write.
CREATE POLICY "Approved catalog versions are public" ON public.price_catalog_versions
  FOR SELECT TO anon, authenticated USING (status = 'approved' OR public.current_user_is_office_staff());
CREATE POLICY "Admins manage catalog versions" ON public.price_catalog_versions
  FOR ALL TO authenticated USING (public.can_approve_pricing(auth.uid())) WITH CHECK (public.can_approve_pricing(auth.uid()));
CREATE POLICY "Zones of approved versions are public" ON public.price_zone_zips
  FOR SELECT TO anon, authenticated USING (
    public.current_user_is_office_staff() OR EXISTS (
      SELECT 1 FROM public.price_catalog_versions v WHERE v.version_code = catalog_version AND v.status = 'approved'));
CREATE POLICY "Admins manage zones" ON public.price_zone_zips
  FOR ALL TO authenticated USING (public.can_approve_pricing(auth.uid())) WITH CHECK (public.can_approve_pricing(auth.uid()));

-- Rate cards: the public sees ONLY approved, effective REGULAR prices. Special prices: office staff only.
CREATE POLICY "Public sees approved regular rates" ON public.customer_rate_cards
  FOR SELECT TO anon, authenticated USING (
    category = 'regular' AND approval_status = 'approved'
    AND effective_from <= (now() AT TIME ZONE 'America/Los_Angeles')::date
    AND (effective_to IS NULL OR effective_to >= (now() AT TIME ZONE 'America/Los_Angeles')::date));
CREATE POLICY "Office staff see all rates" ON public.customer_rate_cards
  FOR SELECT TO authenticated USING (public.current_user_is_office_staff());
CREATE POLICY "Admins manage rates" ON public.customer_rate_cards
  FOR INSERT TO authenticated WITH CHECK (public.can_approve_pricing(auth.uid()));
CREATE POLICY "Admins update rates" ON public.customer_rate_cards
  FOR UPDATE TO authenticated USING (public.can_approve_pricing(auth.uid())) WITH CHECK (public.can_approve_pricing(auth.uid()));

-- Account agreements: office staff read; admins write. Never public.
CREATE POLICY "Office staff see agreements" ON public.account_rate_agreements
  FOR SELECT TO authenticated USING (public.current_user_is_office_staff());
CREATE POLICY "Admins create agreements" ON public.account_rate_agreements
  FOR INSERT TO authenticated WITH CHECK (public.can_approve_pricing(auth.uid()));
CREATE POLICY "Admins update agreements" ON public.account_rate_agreements
  FOR UPDATE TO authenticated USING (public.can_approve_pricing(auth.uid())) WITH CHECK (public.can_approve_pricing(auth.uid()));

-- Promotions: public sees approved effective ones; admins write.
CREATE POLICY "Public sees approved promotions" ON public.customer_promotions
  FOR SELECT TO anon, authenticated USING (
    approval_status = 'approved'
    AND effective_from <= (now() AT TIME ZONE 'America/Los_Angeles')::date
    AND (effective_to IS NULL OR effective_to >= (now() AT TIME ZONE 'America/Los_Angeles')::date)
    OR public.current_user_is_office_staff());
CREATE POLICY "Admins manage promotions" ON public.customer_promotions
  FOR INSERT TO authenticated WITH CHECK (public.can_approve_pricing(auth.uid()));
CREATE POLICY "Admins update promotions" ON public.customer_promotions
  FOR UPDATE TO authenticated USING (public.can_approve_pricing(auth.uid())) WITH CHECK (public.can_approve_pricing(auth.uid()));

-- Categories and change log: office staff read; writes only through the function / triggers.
CREATE POLICY "Office staff see categories" ON public.customer_price_category
  FOR SELECT TO authenticated USING (public.current_user_is_office_staff());
CREATE POLICY "Office staff see price change log" ON public.price_change_log
  FOR SELECT TO authenticated USING (public.current_user_is_office_staff());

-- Quote snapshot (terms frozen when a NEW quote is saved; existing quotes keep NULL = their stored totals)
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS price_category text,
                          ADD COLUMN IF NOT EXISTS price_rate_id uuid,
                          ADD COLUMN IF NOT EXISTS price_rate_scope text,
                          ADD COLUMN IF NOT EXISTS price_catalog_version text,
                          ADD COLUMN IF NOT EXISTS server_total_cents integer;
