// CAL 013 — PREPARED backend function (NOT deployed: lives outside supabase/functions).
// To activate: move to supabase/functions/customer-quote-price/ after the catalog migration
// (docs/CAL_013_prepared/01_customer_price_catalog.sql) is applied and rates are approved.
//
// Callers:
//  - visitor: no auth -> regular prices only
//  - customer: x-customer-session header (portal OTP session) -> their authorized category
//  - staff: Authorization Bearer JWT -> must be active office staff; may pass customer_id
import { createClient } from "npm:@supabase/supabase-js@2";
import { priceForCaller, type Caller, type PricingDataSource } from "../../functions/_shared/customer-price-service.ts";
import type { PriceCategory, RateRow } from "../../functions/_shared/customer-pricing.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-customer-session",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const body = await req.json().catch(() => ({}));

  // Identify the caller from server-verified credentials only.
  let caller: Caller = { kind: "visitor" };
  const auth = req.headers.get("Authorization") ?? "";
  const sessionToken = req.headers.get("x-customer-session");
  if (auth.startsWith("Bearer ") && auth.length > 60) {
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await userClient.auth.getUser();
    if (u?.user) {
      const { data: staff } = await userClient.rpc("current_user_is_office_staff");
      caller = { kind: "staff", userId: u.user.id, officeStaff: staff === true };
    }
  } else if (sessionToken) {
    const { data: s } = await admin.from("customer_sessions").select("customer_id, expires_at")
      .eq("session_token", sessionToken).maybeSingle();
    if (!s?.customer_id || new Date(s.expires_at) < new Date()) return json({ error: "session_expired" }, 401);
    caller = { kind: "customer", customerId: s.customer_id };
  }

  const ds: PricingDataSource = {
    async getCategory(customerId) {
      const { data } = await admin.from("customer_price_category").select("category").eq("customer_id", customerId).maybeSingle();
      return (data?.category ?? null) as PriceCategory | null;
    },
    async isNewCustomer(customerId) {
      const { count } = await admin.from("orders").select("id", { count: "exact", head: true }).eq("customer_id", customerId);
      return (count ?? 0) === 0;
    },
    async loadCatalog(category, customerId, today) {
      const { data: v } = await admin.from("price_catalog_versions").select("version_code")
        .eq("status", "approved").lte("effective_from", today).order("effective_from", { ascending: false }).limit(1).maybeSingle();
      if (!v) return { rates: [], promotions: [], zones: {} };
      const [{ data: cards }, { data: agr }, { data: promos }, { data: zones }] = await Promise.all([
        admin.from("customer_rate_cards").select("*").eq("catalog_version", v.version_code).eq("category", category),
        customerId ? admin.from("account_rate_agreements").select("*").eq("customer_id", customerId) : Promise.resolve({ data: [] }),
        admin.from("customer_promotions").select("*").eq("approval_status", "approved"),
        admin.from("price_zone_zips").select("zip, zone_code").eq("catalog_version", v.version_code),
      ]);
      const rates: RateRow[] = [
        ...(cards ?? []).map((r: any) => ({ ...r, scope: "category" })),
        ...(agr ?? []).map((r: any) => ({ ...r, scope: "account", catalog_version: v.version_code })),
      ];
      return { rates, promotions: (promos ?? []) as any, zones: Object.fromEntries((zones ?? []).map((z: any) => [z.zip, z.zone_code])) };
    },
  };

  const r = await priceForCaller(ds, caller, body);
  return json(r.body, r.status);
});
