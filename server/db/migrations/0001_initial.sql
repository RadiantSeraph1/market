-- First migration. The migration runner wraps each file in one transaction; never edit a file after it has been released.
-- PostgreSQL 16+. Money is integer pesewas (GHS 1.00 = 100). Times are UTC.
-- Explained in docs/plan/04-data-model.md. The stock/payment functions are the design
-- described in docs/plan/03-payments-and-stock.md.

-- ---------------------------------------------------------------- enums
create type shop_status        as enum ('draft','active','suspended','closed');
create type shop_role          as enum ('owner','assistant');            -- assistant: future team permission
create type staff_role         as enum ('owner','operations','moderation','support','finance','reporting');
create type contact_kind       as enum ('email','phone');
create type psp_account_mode   as enum ('platform_subaccount','seller_account');
create type psp_account_status as enum ('not_started','pending','test_ready','live_ready','disabled');
create type product_status     as enum ('draft','published','unpublished','removed_by_platform');
create type live_status        as enum ('draft','published','live','ended','archived');
create type fulfilment_method  as enum ('pickup','arrange_later','delivery_paid');
create type order_status       as enum ('pending_payment','confirmed','completed','cancelled','expired');
create type order_pay_status   as enum ('pending','paid','partially_refunded','refunded');
create type stock_state        as enum ('none','reserved','committed','released','conflict');
create type fulfilment_status  as enum ('not_started','ready_for_pickup','collected',
                                        'awaiting_arrangement','arranged',
                                        'packed','dispatched','delivered');
create type attempt_status     as enum ('created','pending','success','failed','abandoned');
create type refund_status      as enum ('requested','approved','rejected','pending','processed','needs_attention','failed');
create type stock_reason       as enum ('initial','restock','offline_sale','correction','damage','return',
                                        'reserve','release','sale','late_sale');
create type case_kind          as enum ('paid_no_stock','paid_after_cancel','duplicate_charge',
                                        'amount_mismatch','settlement_mismatch','unknown_reference');
create type dispute_status     as enum ('open','waiting_seller','waiting_buyer','escalated','resolved','closed');

-- ---------------------------------------------------------------- people
-- Credentials, sessions, TOTP secrets and recovery codes live in tables owned
-- by the auth library; they reference users(id).
create table users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text unique,
  phone_e164 text unique check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  disabled_at timestamptz,
  created_at timestamptz not null default now(),
  check (email is not null or phone_e164 is not null)
);

-- Proves control of a contact method only. Never an identity check.
create table contact_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  kind contact_kind not null,
  value text not null,
  verified_at timestamptz not null default now(),
  unique (user_id, kind, value)
);

create table buyer_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  label text, recipient text not null, phone_e164 text not null,
  area text not null, details text not null, ghanapost_gps text,
  is_default boolean not null default false
);

-- ---------------------------------------------------------------- platform staff
create table platform_staff (
  user_id uuid not null references users(id),
  role staff_role not null,
  granted_by uuid references users(id),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (user_id, role)
);
create unique index one_active_owner on platform_staff ((role)) where role = 'owner' and revoked_at is null;

create table staff_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  roles staff_role[] not null check (cardinality(roles) > 0 and not ('owner' = any(roles))),
  token_hash bytea not null unique,
  invited_by uuid not null references users(id),
  expires_at timestamptz not null,
  accepted_at timestamptz, revoked_at timestamptz
);

-- ---------------------------------------------------------------- shops (tenant root)
create table shops (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$'),
  name text not null,
  status shop_status not null default 'draft',
  public_phone_e164 text, public_email text, whatsapp_e164 text,
  city text not null, area text not null,
  about text, logo_key text, theme jsonb not null default '{}',
  returns_policy text, delivery_policy text,
  allow_pickup boolean not null default false,
  allow_arrange_later boolean not null default true,
  allow_paid_delivery boolean not null default false,
  buyer_pays_fee boolean not null default false,  -- each seller chooses; copied into orders.buyer_fee_minor
  suspended_reason text,
  created_at timestamptz not null default now()
);
create table shop_slug_history (          -- old links keep working after a rename
  slug text primary key, shop_id uuid not null references shops(id)
);
create table shop_members (
  shop_id uuid not null references shops(id),
  user_id uuid not null references users(id),
  role shop_role not null,
  revoked_at timestamptz,
  primary key (shop_id, user_id)
);
create table shop_social_links (
  shop_id uuid not null references shops(id), network text not null, url text not null,
  primary key (shop_id, network)
);
create table pickup_locations (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  name text not null, area text not null, instructions text not null, hours text,
  active boolean not null default true,
  unique (shop_id, id)
);
create table delivery_zones (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  name text not null, fee_minor bigint not null check (fee_minor >= 0),
  estimate text, active boolean not null default true,
  unique (shop_id, id)
);
create table shop_verifications (         -- future states; nothing enforces these yet
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  check_type text not null check (check_type in ('contact','location','manual_review','identity')),
  state text not null check (state in ('not_requested','submitted','passed','failed','expired')),
  decided_by uuid references users(id), decided_at timestamptz, note text
);
create table payment_accounts (           -- references only; no keys or full account numbers
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  provider text not null, mode psp_account_mode not null,
  environment text not null check (environment in ('test','live')),
  status psp_account_status not null default 'not_started',
  provider_ref text,                      -- e.g. subaccount code
  secret_ref text,                        -- vault pointer, seller_account mode only
  display_last4 text,
  changed_by uuid references users(id), changed_at timestamptz not null default now(),
  unique (shop_id, provider, environment)
);

-- ---------------------------------------------------------------- catalogue and stock
create table products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  title text not null, description text,
  status product_status not null default 'draft',
  price_minor bigint not null check (price_minor > 0),
  option1_label text not null default 'Size',     -- general goods may need e.g. 'Storage'
  option2_label text not null default 'Colour',
  created_at timestamptz not null default now(),
  unique (shop_id, id)
);
create table product_images (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null, product_id uuid not null,
  object_key text not null, width int not null, height int not null,
  position int not null default 0, alt text,
  foreign key (shop_id, product_id) references products(shop_id, id)
);
create table variants (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null, product_id uuid not null,
  sku text, option1 text, option2 text,           -- both null for a product without options
  price_minor bigint check (price_minor > 0),     -- null: use product price
  on_hand int not null default 0,
  reserved int not null default 0,
  active boolean not null default true,
  low_stock_at int not null default 2,
  check (reserved >= 0), check (on_hand >= reserved),   -- the database itself refuses an oversell
  unique (shop_id, id), unique (shop_id, sku),
  unique nulls not distinct (product_id, option1, option2),
  foreign key (shop_id, product_id) references products(shop_id, id)
);
create table inventory_ledger (                   -- append-only
  id bigint generated always as identity primary key,
  shop_id uuid not null, variant_id uuid not null,
  delta_on_hand int not null, delta_reserved int not null,
  reason stock_reason not null,
  order_id uuid, actor_user_id uuid references users(id), note text,
  created_at timestamptz not null default now(),
  foreign key (shop_id, variant_id) references variants(shop_id, id),
  check (delta_on_hand <> 0 or delta_reserved <> 0)
);
create index on inventory_ledger (variant_id, id);

-- ---------------------------------------------------------------- live sales
create table live_sales (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  title text not null, status live_status not null default 'draft',
  starts_at timestamptz, ended_at timestamptz,
  spotlight_item_id uuid, spotlight_version bigint not null default 0,
  created_at timestamptz not null default now(),
  unique (shop_id, id)
);
create unique index one_live_per_shop on live_sales (shop_id) where status = 'live';
create table live_sale_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null, live_sale_id uuid not null, product_id uuid not null,
  code text not null check (code ~ '^[A-Z]{1,2}[0-9]{2,3}$'),
  position int not null,
  unique (live_sale_id, code), unique (live_sale_id, product_id), unique (shop_id, live_sale_id, id),
  foreign key (shop_id, live_sale_id) references live_sales(shop_id, id),
  foreign key (shop_id, product_id) references products(shop_id, id)
);
alter table live_sales add foreign key (shop_id, id, spotlight_item_id)
  references live_sale_items(shop_id, live_sale_id, id);

-- ---------------------------------------------------------------- orders
create table orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  number text not null unique,                    -- short, random, not sequential
  checkout_key uuid not null unique,              -- double tap returns the same order
  access_token_hash bytea not null unique,        -- guest tracking link
  buyer_user_id uuid references users(id),        -- null for a guest
  buyer_name text not null, buyer_phone_e164 text not null, buyer_email text,
  live_sale_id uuid,                              -- attribution
  status order_status not null default 'pending_payment',
  payment_status order_pay_status not null default 'pending',
  stock stock_state not null default 'none',
  method fulfilment_method not null,
  fulfilment fulfilment_status not null default 'not_started',
  pickup_location_id uuid, delivery_zone_id uuid,
  delivery_snapshot jsonb,                        -- address or pickup text as shown at checkout
  contact_share_consent boolean not null default false,
  currency text not null default 'GHS' check (currency = 'GHS'),
  items_minor bigint not null check (items_minor > 0),
  delivery_minor bigint not null default 0 check (delivery_minor >= 0),
  buyer_fee_minor bigint not null default 0 check (buyer_fee_minor >= 0),
  total_minor bigint not null,
  reserved_until timestamptz,
  created_at timestamptz not null default now(), paid_at timestamptz,
  unique (shop_id, id),
  check (total_minor = items_minor + delivery_minor + buyer_fee_minor),
  check (method = 'delivery_paid' or delivery_minor = 0),   -- pickup/arrange later can never carry a fee
  check (method <> 'delivery_paid' or delivery_zone_id is not null),
  check (method <> 'pickup' or pickup_location_id is not null),
  check (method <> 'arrange_later' or contact_share_consent),
  foreign key (shop_id, live_sale_id) references live_sales(shop_id, id),
  foreign key (shop_id, pickup_location_id) references pickup_locations(shop_id, id),
  foreign key (shop_id, delivery_zone_id) references delivery_zones(shop_id, id)
);
create index on orders (shop_id, created_at desc);
create index on orders (reserved_until) where stock = 'reserved';
create index on orders (buyer_user_id) where buyer_user_id is not null;

create table order_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null, order_id uuid not null, variant_id uuid not null,
  title text not null, option1 text, option2 text, live_code text,   -- snapshots
  unit_price_minor bigint not null check (unit_price_minor > 0),
  qty int not null check (qty between 1 and 100),
  unique (order_id, variant_id),
  foreign key (shop_id, order_id) references orders(shop_id, id),
  foreign key (shop_id, variant_id) references variants(shop_id, id)
);
create table order_events (                       -- append-only timeline
  id bigint generated always as identity primary key,
  shop_id uuid not null, order_id uuid not null,
  event text not null, detail jsonb not null default '{}',
  actor_user_id uuid references users(id),        -- null: system or buyer
  created_at timestamptz not null default now(),
  foreign key (shop_id, order_id) references orders(shop_id, id)
);

-- ---------------------------------------------------------------- payments
create table payments (                           -- one row per attempt
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null, order_id uuid not null,
  provider text not null, environment text not null check (environment in ('test','live')),
  reference text not null unique,                 -- ours, sent to the PSP
  provider_txn_id text,
  provider_account_ref text not null,             -- must match on verify
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null default 'GHS',
  platform_fee_minor bigint not null default 0,   -- 0 until a pricing decision
  provider_fee_minor bigint,                      -- as reported by the PSP
  channel text,
  status attempt_status not null default 'created',
  applied boolean not null default false,         -- this attempt is the one that paid the order
  created_at timestamptz not null default now(), verified_at timestamptz,
  unique (provider, provider_txn_id), unique (shop_id, id),
  foreign key (shop_id, order_id) references orders(shop_id, id)
);
create unique index one_applied_payment on payments (order_id) where applied;

create table payment_events (                     -- raw webhook inbox
  id bigint generated always as identity primary key,
  provider text not null, body_sha256 bytea not null, event_type text not null, reference text,
  payload jsonb not null, received_at timestamptz not null default now(),
  processed_at timestamptz, error text,
  unique (provider, body_sha256)
);
create table refunds (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null, payment_id uuid not null,
  amount_minor bigint not null check (amount_minor > 0),
  reason text not null, status refund_status not null default 'requested',
  request_key uuid not null unique, provider_refund_id text unique,
  requested_by uuid references users(id), approved_by uuid references users(id),
  created_at timestamptz not null default now(), processed_at timestamptz,
  foreign key (shop_id, payment_id) references payments(shop_id, id)
);
create table financial_entries (                  -- append-only; corrections are new rows
  id bigint generated always as identity primary key,
  shop_id uuid not null references shops(id), order_id uuid, payment_id uuid, refund_id uuid references refunds(id),
  kind text not null check (kind in ('goods','delivery','buyer_fee','provider_fee','platform_fee','refund','adjustment','settlement')),
  amount_minor bigint not null,                   -- signed, from the seller's point of view
  note text, actor_user_id uuid references users(id),
  created_at timestamptz not null default now(),
  check (kind <> 'adjustment' or (note is not null and actor_user_id is not null))
);
create table settlements (                        -- imported from the PSP, never authored by us
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id), provider text not null, provider_ref text not null,
  gross_minor bigint, fees_minor bigint, net_minor bigint not null,
  status text not null, settled_on date,
  unique (provider, provider_ref, shop_id)
);
create table reconciliation_cases (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id), order_id uuid references orders(id), payment_id uuid references payments(id),
  kind case_kind not null, detail jsonb not null default '{}',
  opened_at timestamptz not null default now(),
  resolved_at timestamptz, resolution text, resolved_by uuid references users(id),
  unique (payment_id, kind)
);

-- ---------------------------------------------------------------- support, moderation, platform
create table disputes (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null, order_id uuid not null,
  status dispute_status not null default 'open', reason text not null,
  opened_by text not null check (opened_by in ('buyer','seller','platform','psp_chargeback')),
  assigned_to uuid references users(id), respond_by timestamptz,
  opened_at timestamptz not null default now(), closed_at timestamptz, outcome text,
  foreign key (shop_id, order_id) references orders(shop_id, id)
);
create table dispute_messages (
  id bigint generated always as identity primary key,
  shop_id uuid not null references shops(id),
  dispute_id uuid not null references disputes(id),
  author_kind text not null check (author_kind in ('buyer','seller','staff')),
  author_user_id uuid references users(id), body text not null, internal boolean not null default false,
  created_at timestamptz not null default now()
);
create table reports (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id), product_id uuid references products(id),
  reason text not null, detail text, reporter_contact text,
  state text not null default 'open' check (state in ('open','actioned','dismissed')),
  created_at timestamptz not null default now()
);
create table audit_log (                          -- append-only
  id bigint generated always as identity primary key,
  actor_user_id uuid references users(id), actor_role text not null,
  action text not null, target_type text not null, target_id text not null, shop_id uuid,
  before jsonb, after jsonb, reason text, ip inet, request_id text,
  created_at timestamptz not null default now()
);
create index on audit_log (target_type, target_id);
create index on audit_log (created_at desc);
create table platform_settings (key text primary key, value jsonb not null, updated_by uuid references users(id), updated_at timestamptz not null default now());
create table feature_flags (key text primary key, enabled boolean not null default false, shop_ids uuid[] not null default '{}', updated_by uuid references users(id), updated_at timestamptz not null default now());
create table messages_outbox (                    -- SMS/email, written in the same transaction as the event
  id bigint generated always as identity primary key,
  shop_id uuid references shops(id), order_id uuid references orders(id),
  channel text not null check (channel in ('sms','email')), recipient text not null,
  template text not null, params jsonb not null, dedupe_key text not null unique,
  status text not null default 'queued', attempts int not null default 0,
  created_at timestamptz not null default now(), sent_at timestamptz
);

-- ================================================================ rules
create function forbid_change() returns trigger language plpgsql as $$
begin raise exception '% is append-only', tg_table_name; end $$;
create trigger append_only before update or delete on inventory_ledger  for each row execute function forbid_change();
create trigger append_only before update or delete on financial_entries for each row execute function forbid_change();
create trigger append_only before update or delete on order_events      for each row execute function forbid_change();
create trigger append_only before update or delete on audit_log         for each row execute function forbid_change();

-- Price, items and delivery choice are fixed once the order exists.
create function lock_order_terms() returns trigger language plpgsql as $$
begin
  if (new.items_minor, new.delivery_minor, new.buyer_fee_minor, new.total_minor, new.method, new.shop_id, new.number)
     is distinct from
     (old.items_minor, old.delivery_minor, old.buyer_fee_minor, old.total_minor, old.method, old.shop_id, old.number)
  then raise exception 'order terms are locked'; end if;
  return new;
end $$;
create trigger lock_terms before update on orders for each row execute function lock_order_terms();
create trigger lock_items before update or delete on order_items for each row execute function forbid_change();

-- The owner cannot be demoted or revoked through the application.
create function protect_owner() returns trigger language plpgsql as $$
begin
  if old.role = 'owner' and old.revoked_at is null then raise exception 'owner role is protected'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger protect_owner before update or delete on platform_staff for each row execute function protect_owner();

-- Refunds in flight can never add up to more than was paid.
create function check_refund_total() returns trigger language plpgsql as $$
declare paid bigint; used bigint;
begin
  select amount_minor into paid from payments where id = new.payment_id and status = 'success' for update;
  if paid is null then raise exception 'payment is not refundable'; end if;
  select coalesce(sum(amount_minor),0) into used from refunds
   where payment_id = new.payment_id and id <> new.id and status not in ('rejected','failed');
  if new.status not in ('rejected','failed') and used + new.amount_minor > paid then
    raise exception 'refund exceeds payment'; end if;
  return new;
end $$;
create trigger check_refund_total before insert or update on refunds for each row execute function check_refund_total();

-- ================================================================ stock and payment transitions
-- Lock order everywhere: order row first, then variants in id order. This avoids deadlocks.

create function current_shop() returns uuid language sql stable as $$ select nullif(current_setting('app.shop_id', true), '')::uuid $$;
create function current_buyer() returns uuid language sql stable as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;

-- The functions below run with the schema owner's rights so that the tenant role never needs
-- direct write access to stock or payment columns. Each therefore checks the shop itself.
create function assert_shop(p_shop uuid) returns void language plpgsql as $$
begin
  if pg_has_role(session_user, 'app_platform', 'member') and current_shop() is null then return; end if;
  if current_shop() is distinct from p_shop then raise exception 'wrong shop'; end if;
end $$;

-- Move every line of an order, all or nothing. Raises OUT_OF_STOCK if any line cannot move.
create function move_stock(p_order uuid, p_on_hand int, p_reserved int, p_reason stock_reason)
returns void language plpgsql as $$
declare l record;
begin
  for l in select shop_id, variant_id, qty from order_items where order_id = p_order order by variant_id loop
    update variants set on_hand = on_hand + p_on_hand * l.qty, reserved = reserved + p_reserved * l.qty
     where id = l.variant_id
       and on_hand + p_on_hand * l.qty >= reserved + p_reserved * l.qty
       and (p_reason <> 'reserve' or active);
    if not found then
      raise exception 'OUT_OF_STOCK' using errcode = 'P0001', detail = l.variant_id::text; end if;
    insert into inventory_ledger (shop_id, variant_id, delta_on_hand, delta_reserved, reason, order_id)
    values (l.shop_id, l.variant_id, p_on_hand * l.qty, p_reserved * l.qty, p_reason, p_order);
  end loop;
end $$;

create function reserve_order(p_order uuid, p_ttl interval) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform assert_shop((select shop_id from orders where id = p_order));
  perform 1 from orders where id = p_order and stock = 'none' and status = 'pending_payment' for update;
  if not found then raise exception 'order cannot be reserved'; end if;
  perform move_stock(p_order, 0, 1, 'reserve');
  update orders set stock = 'reserved', reserved_until = now() + p_ttl where id = p_order;
end $$;

-- Called by the expiry worker (after it has asked the PSP) or on cancellation. Safe to repeat.
create function release_order(p_order uuid, p_status order_status) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform assert_shop((select shop_id from orders where id = p_order));
  if p_status not in ('expired','cancelled') then raise exception 'bad release status'; end if;
  perform 1 from orders where id = p_order and stock = 'reserved' and payment_status = 'pending' for update;
  if not found then return false; end if;
  perform move_stock(p_order, 0, -1, 'release');
  update orders set stock = 'released', status = p_status, reserved_until = null where id = p_order;
  return true;
end $$;

-- Called only with values returned by the PSP's verify API, never from the browser or raw webhook.
create function apply_payment(p_reference text, p_txn text, p_account text, p_env text,
                              p_amount bigint, p_currency text, p_fee bigint)
returns text language plpgsql as $$
declare p payments; o orders; k case_kind; ok boolean;
begin
  select * into p from payments where reference = p_reference;
  if not found then
    insert into reconciliation_cases (kind, detail) values ('unknown_reference', jsonb_build_object('reference', p_reference, 'txn', p_txn));
    return 'unknown_reference';
  end if;
  select * into o from orders where id = p.order_id for update;       -- serialises everything for this order
  select * into p from payments where id = p.id for update;
  if p.status = 'success' then return 'already_processed'; end if;

  if p.amount_minor <> p_amount or p.currency <> p_currency
     or p.provider_account_ref <> p_account or p.environment <> p_env then
    insert into reconciliation_cases (shop_id, order_id, payment_id, kind, detail)
    values (p.shop_id, p.order_id, p.id, 'amount_mismatch',
            jsonb_build_object('amount', p_amount, 'currency', p_currency, 'account', p_account, 'env', p_env))
    on conflict do nothing;
    return 'mismatch';
  end if;

  update payments set status = 'success', provider_txn_id = p_txn, provider_fee_minor = p_fee,
         verified_at = now(), applied = (o.payment_status = 'pending') where id = p.id;

  if o.payment_status <> 'pending' then
    insert into reconciliation_cases (shop_id, order_id, payment_id, kind) values (p.shop_id, o.id, p.id, 'duplicate_charge');
    return 'duplicate_charge';
  end if;

  insert into financial_entries (shop_id, order_id, payment_id, kind, amount_minor)
  select p.shop_id, o.id, p.id, v.kind, v.amt from (values
    ('goods', o.items_minor), ('delivery', o.delivery_minor), ('buyer_fee', o.buyer_fee_minor),
    ('provider_fee', -p_fee), ('platform_fee', -p.platform_fee_minor)) v(kind, amt) where v.amt <> 0;

  if o.stock = 'reserved' then
    perform move_stock(o.id, -1, -1, 'sale');
  elsif o.status = 'cancelled' then
    k := 'paid_after_cancel';
  else                                                                -- expired: try to take the stock again
    begin perform move_stock(o.id, -1, 0, 'late_sale');
    exception when sqlstate 'P0001' then k := 'paid_no_stock'; end;
  end if;

  ok := k is null;
  update orders set payment_status = 'paid', paid_at = now(), reserved_until = null,
         status = case when ok then 'confirmed'::order_status else status end,
         stock  = case when ok then 'committed'::stock_state else 'conflict'::stock_state end,
         fulfilment = case when ok and method = 'arrange_later' then 'awaiting_arrangement'::fulfilment_status else fulfilment end
   where id = o.id;
  if not ok then
    insert into reconciliation_cases (shop_id, order_id, payment_id, kind) values (p.shop_id, o.id, p.id, k);
    return k::text;
  end if;
  return 'confirmed';
end $$;

-- Restock, offline sale, correction. Cannot take stock that a buyer is currently paying for.
create function adjust_stock(p_variant uuid, p_delta int, p_reason stock_reason, p_actor uuid, p_note text)
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare v variants;
begin
  perform assert_shop((select shop_id from variants where id = p_variant));
  if p_reason not in ('initial','restock','offline_sale','correction','damage','return') then raise exception 'bad reason'; end if;
  update variants set on_hand = on_hand + p_delta where id = p_variant and on_hand + p_delta >= reserved returning * into v;
  if not found then raise exception 'OUT_OF_STOCK' using errcode = 'P0001'; end if;
  insert into inventory_ledger (shop_id, variant_id, delta_on_hand, delta_reserved, reason, actor_user_id, note)
  values (v.shop_id, v.id, p_delta, 0, p_reason, p_actor, p_note);
  return v.on_hand - v.reserved;
end $$;

-- ================================================================ tenant isolation
-- app_tenant serves every storefront and seller request and is bound to one shop per transaction:
--   set local app.shop_id = '<uuid>'
-- app_platform serves the admin console and background jobs, on a separate connection string.
-- No setting means no rows. Buyer order history uses app.user_id.
do $$ begin
  if not exists (select from pg_roles where rolname = 'app_tenant')   then create role app_tenant   nologin; end if;
  if not exists (select from pg_roles where rolname = 'app_platform') then create role app_platform nologin; end if;
end $$;

grant usage on schema public to app_tenant, app_platform;
grant select, insert, update, delete on all tables in schema public to app_platform;

do $$ declare t text; begin
  foreach t in array array['shop_members','shop_social_links','pickup_locations','delivery_zones','payment_accounts',
    'products','product_images','variants','inventory_ledger','live_sales','live_sale_items','orders','order_items',
    'order_events','payments','refunds','financial_entries','settlements','reconciliation_cases','disputes',
    'dispute_messages','messages_outbox'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant on %I to app_tenant using (shop_id = current_shop()) with check (shop_id = current_shop())', t);
    execute format('create policy platform on %I to app_platform using (true) with check (true)', t);
  end loop;
  -- what a seller or storefront request may do directly
  foreach t in array array['shop_social_links','pickup_locations','delivery_zones','products','product_images','live_sales','live_sale_items'] loop
    execute format('grant select, insert, update on %I to app_tenant', t);
  end loop;
  foreach t in array array['shop_members','variants','inventory_ledger','orders','order_items','order_events','payments','refunds',
    'financial_entries','settlements','reconciliation_cases','disputes','dispute_messages'] loop
    execute format('grant select on %I to app_tenant', t);
  end loop;
  foreach t in array array['shop_social_links','product_images','live_sale_items','pickup_locations','delivery_zones'] loop
    execute format('grant delete on %I to app_tenant', t);
  end loop;
end $$;
alter table shops enable row level security;
create policy tenant   on shops to app_tenant   using (id = current_shop()) with check (id = current_shop());
create policy platform on shops to app_platform using (true) with check (true);
grant select on shops to app_tenant;
grant update (name, public_phone_e164, public_email, whatsapp_e164, city, area, about, logo_key, theme,
              returns_policy, delivery_policy, allow_pickup, allow_arrange_later, allow_paid_delivery, buyer_pays_fee) on shops to app_tenant;
grant select (id, shop_id, provider, mode, environment, status, provider_ref, display_last4, changed_at) on payment_accounts to app_tenant;
-- Column lists: a tenant request cannot set stock, payment status, approval or fees, even through a bug.
grant insert (id, shop_id, product_id, sku, option1, option2, price_minor, active, low_stock_at) on variants to app_tenant;
grant update (sku, option1, option2, price_minor, active, low_stock_at) on variants to app_tenant;
grant insert (id, shop_id, number, checkout_key, access_token_hash, buyer_user_id, buyer_name, buyer_phone_e164, buyer_email,
              live_sale_id, method, pickup_location_id, delivery_zone_id, delivery_snapshot, contact_share_consent,
              items_minor, delivery_minor, buyer_fee_minor, total_minor) on orders to app_tenant;
grant update (fulfilment) on orders to app_tenant;
grant insert on order_items, order_events, messages_outbox, dispute_messages to app_tenant;
grant insert (id, shop_id, order_id, provider, environment, reference, provider_account_ref, amount_minor) on payments to app_tenant;
grant insert (id, shop_id, payment_id, amount_minor, reason, request_key, requested_by) on refunds to app_tenant;
create policy hide_internal on dispute_messages as restrictive for select to app_tenant using (not internal);
revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to app_platform;
grant execute on function current_shop(), current_buyer(), reserve_order(uuid, interval), release_order(uuid, order_status),
  adjust_stock(uuid, int, stock_reason, uuid, text) to app_tenant;
create policy own_orders on orders for select to app_tenant using (buyer_user_id = current_buyer());
create policy own_items  on order_items for select to app_tenant
  using (order_id in (select id from orders where buyer_user_id = current_buyer()));
