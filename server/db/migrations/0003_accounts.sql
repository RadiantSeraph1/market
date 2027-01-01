-- Sign-in, shop creation and limits on repeated tries.
-- app_auth is a third login: it can read accounts and sessions but no shop's data. The storefront and seller
-- login (app_tenant) can read shops but no accounts or sessions.
do $$ begin
  if not exists (select from pg_roles where rolname = 'app_auth') then create role app_auth nologin; end if;
end $$;
grant usage on schema public to app_auth;

alter table users
  add column email_verified boolean not null default false,
  add column phone_verified boolean not null default false,   -- controls the number; never proof of identity
  add column image text,
  add column updated_at timestamptz not null default now();

create table auth_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token text not null unique,
  expires_at timestamptz not null,
  ip_address text, user_agent text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on auth_sessions (user_id);
create table auth_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  account_id text not null, provider_id text not null,
  access_token text, refresh_token text, id_token text,
  access_token_expires_at timestamptz, refresh_token_expires_at timestamptz,
  scope text, password text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on auth_accounts (user_id);
create table auth_verifications (
  id uuid primary key default gen_random_uuid(),
  identifier text not null, value text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on auth_verifications (identifier);

grant select, insert, update on users to app_auth;
grant select, insert, update, delete on auth_sessions, auth_accounts, auth_verifications to app_auth;
grant select, insert on contact_verifications to app_auth;
grant select, delete on auth_sessions to app_platform;

-- ---------------------------------------------------------------- limits
create table rate_limits (key text primary key, hits int not null, resets_at timestamptz not null);
create index on rate_limits (resets_at);
create function allow_hit(p_key text, p_max int, p_window interval) returns boolean
language sql security definer set search_path = public, pg_temp as $$
  insert into rate_limits as r values (p_key, 1, now() + p_window)
  on conflict (key) do update set
    hits      = case when r.resets_at <= now() then 1 else r.hits + 1 end,
    resets_at = case when r.resets_at <= now() then now() + p_window else r.resets_at end
  returning hits <= p_max
$$;

-- ---------------------------------------------------------------- shops
create function shop_name_problem(p_slug text) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when p_slug !~ '^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$' or p_slug ~ '--' then 'invalid'
    when p_slug in ('admin','api','seller','sellers','shop','shops','staff','support','help','dwalive','www','mail','login','sign-in','account','orders','paystack','tiktok','live','media','static','about','terms','privacy') then 'reserved'
    when exists (select from shops where slug = p_slug) or exists (select from shop_slug_history where slug = p_slug) then 'taken'
  end
$$;

create function my_shop(p_user uuid) returns table (id uuid, slug text, name text, status shop_status, role shop_role)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.id, s.slug, s.name, s.status, m.role from shop_members m join shops s on s.id = m.shop_id
  where m.user_id = p_user and m.revoked_at is null order by s.created_at limit 1
$$;

-- One shop per seller for the pilot. Always a draft: only platform staff can open it.
create function create_shop(p_user uuid, p_slug text, p_name text, p_city text, p_area text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare u users; s uuid; problem text;
begin
  select * into u from users where id = p_user and disabled_at is null for update;
  if not found or not u.email_verified then raise exception 'NOT_ALLOWED' using errcode = 'P0001'; end if;
  if exists (select from shop_members where user_id = p_user and revoked_at is null) then
    raise exception 'HAS_SHOP' using errcode = 'P0001'; end if;
  problem := shop_name_problem(p_slug);
  if problem is not null then raise exception '%', 'SLUG_' || upper(problem) using errcode = 'P0001'; end if;
  insert into shops (slug, name, city, area, public_email) values (p_slug, p_name, p_city, p_area, null) returning id into s;
  insert into shop_members (shop_id, user_id, role) values (s, p_user, 'owner');
  return s;
exception when unique_violation then raise exception 'SLUG_TAKEN' using errcode = 'P0001';
end $$;

create function rename_shop(p_slug text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare problem text; old text;
begin
  select slug into old from shops where id = current_shop() for update;
  if not found then raise exception 'wrong shop'; end if;
  if old = p_slug then return; end if;
  -- a shop may take back a name it used before
  delete from shop_slug_history where slug = p_slug and shop_id = current_shop();
  problem := shop_name_problem(p_slug);
  if problem is not null then raise exception '%', 'SLUG_' || upper(problem) using errcode = 'P0001'; end if;
  update shops set slug = p_slug where id = current_shop();
  insert into shop_slug_history (slug, shop_id) values (old, current_shop());
exception when unique_violation then raise exception 'SLUG_TAKEN' using errcode = 'P0001';
end $$;

-- What still stops this shop from opening. Empty means it can be sent for review.
create function opening_gaps() returns text[]
language sql stable security definer set search_path = public, pg_temp as $$
  select array_remove(array[
    case when s.public_phone_e164 is null then 'phone' end,
    case when not (s.allow_pickup or s.allow_arrange_later or s.allow_paid_delivery) then 'delivery' end,
    case when s.allow_pickup and not exists (select from pickup_locations where shop_id = s.id and active) then 'pickup' end,
    case when s.allow_paid_delivery and not exists (select from delivery_zones where shop_id = s.id and active) then 'zones' end,
    case when s.returns_policy is null then 'policies' end,
    case when not exists (select from products where shop_id = s.id and status = 'published') then 'product' end
  ], null) from shops s where s.id = current_shop()
$$;

create function request_opening() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform 1 from shops where id = current_shop() and status = 'draft' for update;
  if not found or cardinality(opening_gaps()) > 0 then raise exception 'NOT_READY' using errcode = 'P0001'; end if;
  if exists (select from shop_verifications where shop_id = current_shop() and check_type = 'manual_review' and state = 'submitted') then return; end if;
  insert into shop_verifications (shop_id, check_type, state) values (current_shop(), 'manual_review', 'submitted');
end $$;

alter table shop_verifications add column created_at timestamptz not null default now();
create function opening_review() returns table (state text, note text)
language sql stable security definer set search_path = public, pg_temp as $$
  select state, note from shop_verifications where shop_id = current_shop() and check_type = 'manual_review' order by created_at desc limit 1
$$;

-- The number shown to buyers must be one the owner has confirmed.
create function use_confirmed_phone(p_user uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare n text;
begin
  select u.phone_e164 into n from users u join shop_members m on m.user_id = u.id
   where u.id = p_user and u.phone_verified and m.role = 'owner' and m.revoked_at is null;
  if n is null then raise exception 'NOT_ALLOWED' using errcode = 'P0001'; end if;
  update shops set public_phone_e164 = n, whatsapp_e164 = coalesce(whatsapp_e164, n)
   where id in (select shop_id from shop_members where user_id = p_user and role = 'owner' and revoked_at is null);
  insert into contact_verifications (user_id, kind, value) values (p_user, 'phone', n) on conflict do nothing;
  return n;
end $$;
revoke update (public_phone_e164) on shops from app_tenant;

revoke execute on all functions in schema public from public;
grant execute on function allow_hit(text, int, interval) to app_auth, app_tenant, app_platform;
grant execute on function my_shop(uuid), create_shop(uuid, text, text, text, text), use_confirmed_phone(uuid) to app_auth;
grant execute on function shop_name_problem(text) to app_auth, app_tenant;
grant execute on function rename_shop(text), opening_gaps(), request_opening(), opening_review() to app_tenant;
