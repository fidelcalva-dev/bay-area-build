# CAL 013 — Backend changes prepared, NOT deployed

The backend is shared by preview and the published site. None of these were deployed.

| Piece | Today (production) | Prepared change |
|---|---|---|
| Catalog tables, categories, approvals, change log | do not exist | `01_customer_price_catalog.sql` (additive; tested in the isolated database) |
| `customer-quote-price` (new) | does not exist | `supabase/prepared-functions/customer-quote-price/index.ts` — move into `supabase/functions/` to deploy |
| `save-quote` | stores the subtotal sent by the browser | before insert: `priceForCaller(...)` with `submitted_total_cents`; on 409 return "price changed, please review"; store `price_category`, `price_rate_id`, `price_rate_scope`, `price_catalog_version`, `server_total_cents`. Category always from `customer_price_category`, never from `user_type` |
| `create-order-from-quote` | copies the saved quote | unchanged logic; copies the quote's stored terms. Unique `orders.quote_id` and token/staff checks stay as they are |
| `calsan-agent` | 6 read-only tools | add `AGENT_PRICE_TOOL` / `consultarPrecio` (`supabase/prepared-functions/calsan-agent-price-tool.ts`) with a `SessionReader` built on the caller's own session client (RLS) — never the service key |
| Website calculator / sales "New quote" | price from `src/lib/price-list-data.ts` in the browser | call `customer-quote-price`; show "Sales will confirm your price" when the result is `needs_sales_review` |
| Customer portal | no pricing | send `x-customer-session` to `customer-quote-price` to see the authorized rate |
