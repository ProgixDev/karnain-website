-- Delivery details and notification tracking on orders.
--
-- Until now Checkout collected no delivery address and no phone, so a paid order could not be
-- shipped from what the shop recorded. Stripe now asks for both; the webhook copies them here.
-- The notification columns make a failed email visible in the back office instead of vanishing
-- into a function log, and let it be sent again.

alter table public.orders
  add column if not exists phone text,
  add column if not exists shipping_name text,
  add column if not exists shipping_line1 text,
  add column if not exists shipping_line2 text,
  add column if not exists shipping_postal_code text,
  add column if not exists shipping_city text,
  add column if not exists shipping_state text,
  add column if not exists shipping_country text,
  add column if not exists locale text not null default 'fr',
  add column if not exists merchant_notified_at timestamptz,
  add column if not exists customer_notified_at timestamptz,
  add column if not exists notify_error text;

-- The retry job looks for paid orders whose emails have not gone out yet.
create index if not exists orders_unnotified_idx
  on public.orders (created_at)
  where status = 'paid' and (merchant_notified_at is null or customer_notified_at is null);

-- Orders paid before tracking existed were already handled by hand; mark them as notified so the
-- retry job does not email those buyers weeks later.
update public.orders
set merchant_notified_at = coalesce(merchant_notified_at, now()),
    customer_notified_at = coalesce(customer_notified_at, now())
where status in ('paid', 'fulfilled') and created_at < '2026-12-10';
