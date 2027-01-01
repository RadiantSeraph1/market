-- The staff console. It has its own login (app_staff), its own sessions, and rules that live here rather than in the pages:
-- every action works out who is signed in from their session, checks their role, and writes the audit log in the same step.
do $$ begin
  if not exists (select from pg_roles where rolname = 'app_staff') then create role app_staff nologin; end if;
end $$;
grant usage on schema public to app_staff;

-- ---------------------------------------------------------------- signing in
create table staff_sessions (
  token_hash bytea primary key,
  user_id uuid not null references users(id) on delete cascade,
  passed_at timestamptz,                    -- the second step is done
  fresh_until timestamptz,                  -- sensitive actions allowed until then
  created_at timestamptz not null default now(), seen_at timestamptz not null default now()
);
create index on staff_sessions (user_id);
create table staff_second_factor (
  user_id uuid primary key references users(id) on delete cascade,
  secret text not null,                     -- encrypted by the server; useless without its key
  confirmed_at timestamptz,
  last_step bigint not null default 0,      -- a code works once
  recovery bytea[] not null                 -- hashes; each works once
);
-- The email code already proves control of the invited inbox, so an invitation needs no secret of its own.
alter table staff_invites drop constraint staff_invites_token_hash_key, drop column token_hash,
  add column created_at timestamptz not null default now();
create unique index one_open_invite on staff_invites (email) where accepted_at is null and revoked_at is null;
revoke insert, update, delete on platform_staff, staff_invites, audit_log from app_platform;

create function staff_token() returns bytea language sql stable as $$ select decode(nullif(current_setting('app.staff', true), ''), 'hex') $$;
create function staff_me() returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select s.user_id from staff_sessions s join users u on u.id = s.user_id
   where s.token_hash = staff_token() and s.passed_at is not null and u.disabled_at is null
     and s.seen_at > now() - interval '30 minutes' and s.created_at > now() - interval '12 hours'
     and exists (select from platform_staff p where p.user_id = u.id and p.revoked_at is null)
$$;
create function staff_has(variadic p_roles staff_role[]) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select from platform_staff where user_id = staff_me() and role = any(p_roles) and revoked_at is null)
$$;
-- Who is acting. Refuses anyone without the role, and asks again for a code before sensitive actions.
create function staff_need(p_fresh boolean, variadic p_roles staff_role[]) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not staff_has(variadic p_roles) then raise exception 'NOT_ALLOWED' using errcode = 'P0001'; end if;
  if p_fresh and not exists (select from staff_sessions where token_hash = staff_token() and fresh_until > now()) then
    raise exception 'CODE_NEEDED' using errcode = 'P0001'; end if;
  return staff_me();
end $$;
create function staff_log(p_action text, p_type text, p_id text, p_shop uuid, p_before jsonb, p_after jsonb, p_reason text) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into audit_log (actor_user_id, actor_role, action, target_type, target_id, shop_id, before, after, reason)
  select staff_me(), coalesce((select string_agg(role::text, ',' order by role) from platform_staff where user_id = staff_me() and revoked_at is null), 'none'),
         p_action, p_type, p_id, p_shop, p_before, p_after, p_reason
$$;
create function staff_why(p_reason text) returns void language plpgsql immutable as $$
begin if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'WHY' using errcode = 'P0001'; end if; end $$;

create function staff_known(p_email text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select from users u join platform_staff p on p.user_id = u.id where u.email = p_email and u.disabled_at is null and p.revoked_at is null)
      or exists (select from staff_invites where email = p_email and accepted_at is null and revoked_at is null and expires_at > now())
$$;
-- Called once the email code is right. The session can do nothing until the second step.
create function staff_begin(p_user uuid, p_token bytea) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare i staff_invites; mail text;
begin
  select email into mail from users where id = p_user and disabled_at is null and email_verified;
  select * into i from staff_invites where email = mail and accepted_at is null and revoked_at is null and expires_at > now() for update;
  if found then
    insert into platform_staff (user_id, role, granted_by) select p_user, r, i.invited_by from unnest(i.roles) r
      on conflict (user_id, role) do update set revoked_at = null, granted_by = excluded.granted_by, granted_at = now() where platform_staff.role <> 'owner';
    update staff_invites set accepted_at = now() where id = i.id;
    insert into audit_log (actor_user_id, actor_role, action, target_type, target_id, after)
      values (p_user, 'invited', 'staff.joined', 'staff', p_user::text, jsonb_build_object('roles', i.roles));
  end if;
  if not exists (select from platform_staff where user_id = p_user and revoked_at is null) then raise exception 'NOT_ALLOWED' using errcode = 'P0001'; end if;
  delete from staff_sessions where user_id = p_user and (created_at < now() - interval '12 hours' or seen_at < now() - interval '30 minutes');
  insert into staff_sessions (token_hash, user_id) values (p_token, p_user);
end $$;
-- The half-signed-in person and their second factor. Nothing here is visible to anyone else.
create function staff_state() returns table (user_id uuid, name text, email text, passed boolean, fresh boolean, secret text, confirmed boolean, roles text[])
language sql stable security definer set search_path = public, pg_temp as $$
  select u.id, u.name, u.email, s.passed_at is not null, coalesce(s.fresh_until > now(), false), f.secret, f.confirmed_at is not null,
         (select array_agg(role::text order by role) from platform_staff where user_id = u.id and revoked_at is null)
    from staff_sessions s join users u on u.id = s.user_id left join staff_second_factor f on f.user_id = u.id
   where s.token_hash = staff_token() and u.disabled_at is null
     and s.seen_at > now() - interval '30 minutes' and s.created_at > now() - interval '12 hours'
     and exists (select from platform_staff p where p.user_id = u.id and p.revoked_at is null)
$$;
create function staff_seen() returns void language sql security definer set search_path = public, pg_temp as $$
  update staff_sessions set seen_at = now() where token_hash = staff_token() and seen_at < now() - interval '1 minute' and seen_at > now() - interval '30 minutes'
$$;
create function staff_new_secret(p_secret text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into staff_second_factor (user_id, secret, recovery) select user_id, p_secret, '{}' from staff_state() where not confirmed
    on conflict (user_id) do nothing;
end $$;
-- The server has checked the code; this makes sure the same code cannot be used twice.
create function staff_pass(p_step bigint, p_recovery bytea[]) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid; ok boolean;
begin
  select user_id into me from staff_state();
  update staff_second_factor set last_step = p_step, recovery = case when confirmed_at is null then p_recovery else recovery end, confirmed_at = coalesce(confirmed_at, now())
   where user_id = me and last_step < p_step returning true into ok;
  if ok then update staff_sessions set passed_at = coalesce(passed_at, now()), fresh_until = now() + interval '5 minutes', seen_at = now() where token_hash = staff_token(); end if;
  return coalesce(ok, false);
end $$;
create function staff_recover(p_code bytea) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid; ok boolean;
begin
  select user_id into me from staff_state();
  update staff_second_factor set recovery = array_remove(recovery, p_code) where user_id = me and confirmed_at is not null and p_code = any(recovery) returning true into ok;
  if ok then
    update staff_sessions set passed_at = coalesce(passed_at, now()), fresh_until = now() + interval '5 minutes', seen_at = now() where token_hash = staff_token();
    perform staff_log('staff.used_recovery_code', 'staff', me::text, null, null, null, null);
  end if;
  return coalesce(ok, false);
end $$;
create function staff_leave() returns void language sql security definer set search_path = public, pg_temp as $$ delete from staff_sessions where token_hash = staff_token() $$;

-- ---------------------------------------------------------------- what each role may read
grant select on shops, shop_social_links, pickup_locations, delivery_zones, shop_verifications, products, product_images, variants, order_items, order_events,
  payments, refunds, reconciliation_cases, disputes, dispute_messages, reports, financial_entries, settlements, payment_accounts,
  platform_staff, staff_invites, audit_log, platform_settings, feature_flags to app_staff;
revoke select on payment_accounts from app_staff;
grant select (id, shop_id, provider, mode, environment, status, provider_ref, display_last4, changed_at) on payment_accounts to app_staff;
grant select (id, shop_id, number, live_sale_id, method, status, payment_status, stock, fulfilment, items_minor, delivery_minor, buyer_fee_minor, total_minor, created_at, paid_at, reserved_until) on orders to app_staff;
grant select (id, name, email) on users to app_staff;
alter table reports enable row level security; alter table audit_log enable row level security;
alter table platform_staff enable row level security; alter table staff_invites enable row level security; alter table shop_verifications enable row level security;
create policy platform on reports to app_platform using (true) with check (true);
create policy platform on audit_log to app_platform using (true) with check (true);
create policy platform on platform_staff to app_platform using (true) with check (true);
create policy platform on staff_invites to app_platform using (true) with check (true);
create policy platform on shop_verifications to app_platform using (true) with check (true);
do $$ declare t text; begin
  foreach t in array array['shops','payment_accounts'] loop
    execute format('create policy staff on %I for select to app_staff using ((select staff_me()) is not null)', t); end loop;
  foreach t in array array['shop_social_links','pickup_locations','delivery_zones','shop_verifications','products','product_images','variants','reports'] loop
    execute format('create policy staff on %I for select to app_staff using ((select staff_has(''owner'',''operations'',''moderation'',''support'')))', t); end loop;
  foreach t in array array['orders','order_items','order_events','payments','refunds','disputes','dispute_messages','reconciliation_cases'] loop
    execute format('create policy staff on %I for select to app_staff using ((select staff_has(''owner'',''operations'',''support'',''finance'')))', t); end loop;
  foreach t in array array['financial_entries','settlements'] loop
    execute format('create policy staff on %I for select to app_staff using ((select staff_has(''owner'',''finance'')))', t); end loop;
  foreach t in array array['platform_staff','staff_invites'] loop
    execute format('create policy staff on %I for select to app_staff using ((select staff_has(''owner'')))', t); end loop;
end $$;
create policy staff on audit_log for select to app_staff using ((select staff_has('owner')) or actor_user_id = (select staff_me()));

-- Totals without any person's details, so more roles may see them.
create function staff_totals(p_from timestamptz, p_to timestamptz) returns table (shop_id uuid, shop text, orders bigint, goods bigint, delivery bigint, buyer_fees bigint, provider_fees bigint, platform_fees bigint, refunds bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform staff_need(false, 'owner','operations','moderation','finance','reporting');
  return query select s.id, s.name, count(distinct e.order_id) filter (where e.kind = 'goods'),
    coalesce(sum(e.amount_minor) filter (where e.kind = 'goods'), 0)::bigint, coalesce(sum(e.amount_minor) filter (where e.kind = 'delivery'), 0)::bigint,
    coalesce(sum(e.amount_minor) filter (where e.kind = 'buyer_fee'), 0)::bigint, coalesce(-sum(e.amount_minor) filter (where e.kind = 'provider_fee'), 0)::bigint,
    coalesce(-sum(e.amount_minor) filter (where e.kind = 'platform_fee'), 0)::bigint, coalesce(-sum(e.amount_minor) filter (where e.kind = 'refund'), 0)::bigint
  from financial_entries e join shops s on s.id = e.shop_id where e.created_at >= p_from and e.created_at < p_to group by s.id, s.name order by 4 desc;
end $$;
-- A buyer's name, phone and address are shown only when asked for, and each look is recorded.
create function staff_contact(p_order uuid) returns table (name text, phone text, email text, place jsonb) language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform staff_need(false, 'owner','operations','support');
  perform staff_log('order.saw_contact', 'order', p_order::text, (select shop_id from orders where id = p_order), null, null, null);
  return query select o.buyer_name, o.buyer_phone_e164, o.buyer_email, o.delivery_snapshot from orders o where o.id = p_order;
end $$;
create function staff_find_orders(p_find text) returns table (id uuid) language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform staff_need(false, 'owner','operations','support','finance');
  return query select o.id from orders o where o.number = upper(p_find)
    or (p_find ~ '^\+[0-9]{9,15}$' and o.buyer_phone_e164 = p_find and staff_has('owner','operations','support')) or exists (select from payments p where p.order_id = o.id and p.reference = p_find) limit 50;
end $$;

-- ---------------------------------------------------------------- shops and listings
create function tell_seller(p_shop uuid, p_template text, p_params jsonb, p_key text) returns void language sql security definer set search_path = public, pg_temp as $$
  insert into messages_outbox (shop_id, channel, recipient, template, params, dedupe_key)
  select id, 'sms', public_phone_e164, p_template, p_params, p_key from shops where id = p_shop and public_phone_e164 is not null on conflict do nothing
$$;
create function staff_review_shop(p_shop uuid, p_open boolean, p_note text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := staff_need(true, 'owner','operations'); v uuid;
begin
  if not p_open then perform staff_why(p_note); end if;
  if exists (select from shop_members where shop_id = p_shop and user_id = me and revoked_at is null) then raise exception 'OWN' using errcode = 'P0001'; end if;
  select id into v from shop_verifications where shop_id = p_shop and check_type = 'manual_review' and state = 'submitted' for update;
  if v is null then raise exception 'GONE' using errcode = 'P0001'; end if;
  update shop_verifications set state = case when p_open then 'passed' else 'failed' end, decided_by = me, decided_at = now(), note = nullif(p_note, '') where id = v;
  if p_open then update shops set status = 'active' where id = p_shop and status = 'draft'; end if;
  perform staff_log(case when p_open then 'shop.opened' else 'shop.asked_for_changes' end, 'shop', p_shop::text, p_shop, null, null, p_note);
  perform tell_seller(p_shop, case when p_open then 'shop_open' else 'shop_fix' end, '{}', 'review:' || v);
end $$;
create function staff_set_shop(p_shop uuid, p_suspend boolean, p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform staff_need(true, 'owner','operations','moderation'); perform staff_why(p_reason);
  update shops set status = case when p_suspend then 'suspended' else 'active' end::shop_status, suspended_reason = case when p_suspend then p_reason end
   where id = p_shop and status = case when p_suspend then 'active' else 'suspended' end::shop_status;
  if not found then raise exception 'GONE' using errcode = 'P0001'; end if;
  perform staff_log(case when p_suspend then 'shop.suspended' else 'shop.restored' end, 'shop', p_shop::text, p_shop, null, null, p_reason);
  perform tell_seller(p_shop, case when p_suspend then 'shop_paused' else 'shop_open' end, '{}', 'status:' || p_shop || ':' || clock_timestamp());
end $$;
create function staff_set_product(p_product uuid, p_remove boolean, p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare p products;
begin
  perform staff_need(true, 'owner','moderation'); perform staff_why(p_reason);
  update products set status = case when p_remove then 'removed_by_platform' else 'unpublished' end::product_status
   where id = p_product and (status = 'removed_by_platform') <> p_remove returning * into p;
  if not found then raise exception 'GONE' using errcode = 'P0001'; end if;
  perform staff_log(case when p_remove then 'product.removed' else 'product.restored' end, 'product', p.id::text, p.shop_id, null, jsonb_build_object('title', p.title), p_reason);
  if p_remove then
    update reports set state = 'actioned' where product_id = p.id and state = 'open';
    perform tell_seller(p.shop_id, 'item_removed', jsonb_build_object('title', p.title), 'removed:' || p.id || ':' || clock_timestamp());
  end if;
end $$;
-- Only the platform may put back an item it took down.
create function protect_removed() returns trigger language plpgsql as $$
begin
  if old.status = 'removed_by_platform' and new.status <> old.status and pg_has_role(session_user, 'app_tenant', 'member') and not pg_has_role(session_user, 'app_staff', 'member') then
    raise exception 'REMOVED' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger protect_removed before update of status on products for each row execute function protect_removed();
create function staff_close_report(p_report uuid, p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare s uuid;
begin
  perform staff_need(false, 'owner','moderation'); perform staff_why(p_reason);
  update reports set state = 'dismissed' where id = p_report and state = 'open' returning shop_id into s;
  if not found then raise exception 'GONE' using errcode = 'P0001'; end if;
  perform staff_log('report.dismissed', 'report', p_report::text, s, null, null, p_reason);
end $$;
create function report_item(p_product uuid, p_reason text, p_detail text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into reports (shop_id, product_id, reason, detail) select shop_id, id, p_reason, nullif(p_detail, '') from products where id = p_product and shop_id = current_shop() and status = 'published';
end $$;

-- ---------------------------------------------------------------- refunds and payment problems
alter table refunds add column error text, add column try_at timestamptz not null default now();
create index refunds_todo on refunds (try_at) where status in ('approved','pending','needs_attention');
create function staff_decide_refund(p_refund uuid, p_yes boolean, p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := staff_need(true, 'owner','finance'); r refunds; o uuid;
begin
  perform staff_why(p_reason);
  select * into r from refunds where id = p_refund for update;
  if r.status is distinct from 'requested' then raise exception 'GONE' using errcode = 'P0001'; end if;
  if r.requested_by = me or exists (select from shop_members where shop_id = r.shop_id and user_id = me and revoked_at is null) then raise exception 'OWN' using errcode = 'P0001'; end if;
  update refunds set status = case when p_yes then 'approved' else 'rejected' end::refund_status, approved_by = me, try_at = now() where id = r.id;
  select order_id into o from payments where id = r.payment_id;
  if not p_yes then insert into order_events (shop_id, order_id, event, detail, actor_user_id) values (r.shop_id, o, 'refund_rejected', '{}', me); end if;
  perform staff_log(case when p_yes then 'refund.approved' else 'refund.rejected' end, 'refund', r.id::text, r.shop_id, null, jsonb_build_object('amount_minor', r.amount_minor, 'order', o), p_reason);
end $$;
-- Only when Paystack never confirmed receiving the request, and a person has looked in Paystack first.
create function staff_resend_refund(p_refund uuid, p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r refunds;
begin
  perform staff_need(true, 'owner','finance'); perform staff_why(p_reason);
  update refunds set status = 'approved', error = null, try_at = now() where id = p_refund and status = 'needs_attention' and provider_refund_id is null returning * into r;
  if not found then raise exception 'GONE' using errcode = 'P0001'; end if;
  perform staff_log('refund.sent_again', 'refund', r.id::text, r.shop_id, null, null, p_reason);
end $$;
create function staff_ask_refund(p_order uuid, p_amount bigint, p_key uuid, p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := staff_need(true, 'owner','support'); p payments; used bigint;
begin
  perform staff_why(p_reason);
  if exists (select from refunds where request_key = p_key) then return; end if;
  select * into p from payments where order_id = p_order and applied and status = 'success' for update;
  if not found then raise exception 'NOT_READY' using errcode = 'P0001'; end if;
  select coalesce(sum(amount_minor), 0) into used from refunds where payment_id = p.id and status not in ('rejected','failed');
  if p_amount <= 0 or p_amount > p.amount_minor - used then raise exception 'TOO_MUCH' using errcode = 'P0001'; end if;
  insert into refunds (shop_id, payment_id, amount_minor, reason, request_key, requested_by) values (p.shop_id, p.id, p_amount, p_reason, p_key, me);
  insert into order_events (shop_id, order_id, event, detail) values (p.shop_id, p.order_id, 'refund_asked', jsonb_build_object('amount', p_amount, 'by', 'dwalive'));
  perform staff_log('refund.asked', 'order', p_order::text, p.shop_id, null, jsonb_build_object('amount_minor', p_amount), p_reason);
end $$;
create function staff_resolve_case(p_case uuid, p_note text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := staff_need(true, 'owner','finance'); s uuid;
begin
  perform staff_why(p_note);
  update reconciliation_cases set resolved_at = now(), resolution = p_note, resolved_by = me where id = p_case and resolved_at is null returning shop_id into s;
  if not found then raise exception 'GONE' using errcode = 'P0001'; end if;
  perform staff_log('case.resolved', 'case', p_case::text, s, null, null, p_note);
end $$;

-- Money due back that nobody has to ask for: a second payment, or a late payment the seller did not settle in 24 hours.
-- A person still approves each one.
create function ask_due_refunds() returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  with due as (
    select c.payment_id, p.shop_id, p.order_id, p.amount_minor, c.kind from reconciliation_cases c join payments p on p.id = c.payment_id
     where c.resolved_at is null and p.status = 'success' and (c.kind = 'duplicate_charge' or (c.kind in ('paid_no_stock','paid_after_cancel') and c.opened_at < now() - interval '24 hours'))
       and not exists (select from refunds r where r.payment_id = p.id) limit 50),
  made as (insert into refunds (shop_id, payment_id, amount_minor, reason, request_key)
    select shop_id, payment_id, amount_minor, case kind when 'duplicate_charge' then 'The buyer paid twice' else 'Paid late, and not settled in 24 hours' end, payment_id from due
    on conflict (request_key) do nothing returning payment_id, amount_minor)
  insert into order_events (shop_id, order_id, event, detail) select d.shop_id, d.order_id, 'refund_asked', jsonb_build_object('amount', m.amount_minor, 'by', 'dwalive') from made m join due d using (payment_id);
  get diagnostics n = row_count; return n;
end $$;
-- The provider says the money has gone back. Books, order and case change together, once.
create function finish_refund(p_refund uuid) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare r refunds; p payments; back bigint;
begin
  select p2.* into p from refunds r2 join payments p2 on p2.id = r2.payment_id where r2.id = p_refund;
  perform 1 from orders where id = p.order_id for update;
  update refunds set status = 'processed', processed_at = now(), error = null where id = p_refund and status in ('pending','needs_attention') returning * into r;
  if not found then return false; end if;
  if p.applied then
    insert into financial_entries (shop_id, order_id, payment_id, refund_id, kind, amount_minor) values (r.shop_id, p.order_id, p.id, r.id, 'refund', -r.amount_minor);
    select sum(amount_minor) into back from refunds where payment_id = p.id and status = 'processed';
    update orders set payment_status = case when back >= p.amount_minor then 'refunded' else 'partially_refunded' end::order_pay_status where id = p.order_id;
  end if;
  update reconciliation_cases set resolved_at = now(), resolution = 'refunded' where payment_id = p.id and resolved_at is null and kind in ('duplicate_charge','paid_no_stock','paid_after_cancel');
  insert into order_events (shop_id, order_id, event, detail) values (r.shop_id, p.order_id, 'refund_done', jsonb_build_object('amount', r.amount_minor));
  return true;
end $$;

-- ---------------------------------------------------------------- where a shop is paid
-- We keep only Paystack's own code for the shop's account and its last four digits, never the account number.
create table payment_account_requests (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id), provider text not null, environment text not null check (environment in ('test','live')),
  provider_ref text not null check (provider_ref ~ '^ACCT_[A-Za-z0-9]{6,40}$'), last4 text not null check (last4 ~ '^[0-9]{4}$'),
  reason text not null, requested_by uuid not null references users(id), created_at timestamptz not null default now(),
  state text not null default 'open' check (state in ('open','approved','rejected')), decided_by uuid references users(id), decided_at timestamptz
);
create unique index one_open_account_request on payment_account_requests (shop_id) where state = 'open';
alter table payment_account_requests enable row level security;
create policy staff on payment_account_requests for select to app_staff using ((select staff_has('owner','finance')));
grant select on payment_account_requests to app_staff;
create function staff_ask_account(p_shop uuid, p_ref text, p_last4 text, p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := staff_need(true, 'owner','finance');
begin
  perform staff_why(p_reason);
  if p_ref !~ '^ACCT_[A-Za-z0-9]{6,40}$' or p_last4 !~ '^[0-9]{4}$' then raise exception 'BAD_ACCOUNT' using errcode = 'P0001'; end if;
  insert into payment_account_requests (shop_id, provider, environment, provider_ref, last4, reason, requested_by) values (p_shop, 'paystack', 'test', p_ref, p_last4, p_reason, me);
  perform staff_log('account.asked', 'shop', p_shop::text, p_shop, null, jsonb_build_object('last4', p_last4), p_reason);
exception when unique_violation then raise exception 'WAITING' using errcode = 'P0001';
end $$;
-- The owner may set up a shop's first account alone. Changing where money goes always takes a second person.
create function staff_decide_account(p_request uuid, p_yes boolean, p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := staff_need(true, 'owner'); r payment_account_requests; old payment_accounts;
begin
  perform staff_why(p_reason);
  select * into r from payment_account_requests where id = p_request and state = 'open' for update;
  if not found then raise exception 'GONE' using errcode = 'P0001'; end if;
  select * into old from payment_accounts where shop_id = r.shop_id and provider = r.provider and environment = r.environment;
  if p_yes and r.requested_by = me and old.provider_ref is not null then raise exception 'OWN' using errcode = 'P0001'; end if;
  update payment_account_requests set state = case when p_yes then 'approved' else 'rejected' end, decided_by = me, decided_at = now() where id = r.id;
  if p_yes then
    insert into payment_accounts (shop_id, provider, mode, environment, status, provider_ref, display_last4, changed_by)
    values (r.shop_id, r.provider, 'platform_subaccount', r.environment, 'test_ready', r.provider_ref, r.last4, me)
    on conflict (shop_id, provider, environment) do update set status = excluded.status, provider_ref = excluded.provider_ref, display_last4 = excluded.display_last4, changed_by = me, changed_at = now();
    perform tell_seller(r.shop_id, 'account_changed', jsonb_build_object('last4', r.last4), 'account:' || r.id);
  end if;
  perform staff_log(case when p_yes then 'account.approved' else 'account.rejected' end, 'shop', r.shop_id::text, r.shop_id, jsonb_build_object('last4', old.display_last4), jsonb_build_object('last4', r.last4), p_reason);
end $$;

create function staff_todo() returns table (openings int, reports int, refunds int, cases int, disputes int, accounts int, stuck_messages int, stuck_payments int)
language sql stable security definer set search_path = public, pg_temp as $$
  select (select count(*) from shop_verifications where check_type = 'manual_review' and state = 'submitted')::int, (select count(*) from reports where state = 'open')::int,
    (select count(*) from refunds where status in ('requested','needs_attention'))::int, (select count(*) from reconciliation_cases where resolved_at is null)::int,
    (select count(*) from disputes where closed_at is null)::int, (select count(*) from payment_account_requests where state = 'open')::int,
    (select count(*) from messages_outbox where status = 'failed' and created_at > now() - interval '7 days')::int,
    (select count(*) from payment_events where processed_at is null and attempts >= 3)::int
  where staff_me() is not null
$$;
-- ---------------------------------------------------------------- "Something is wrong"
create unique index one_open_dispute on disputes (order_id) where closed_at is null;
create index on dispute_messages (dispute_id);
create function open_dispute(p_order uuid, p_reason text, p_body text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare o orders; d uuid;
begin
  select * into o from orders where id = p_order; perform assert_shop(o.shop_id);
  if o.payment_status = 'pending' then raise exception 'NOT_READY' using errcode = 'P0001'; end if;
  if (select count(*) from disputes where order_id = o.id) >= 5 then raise exception 'TOO_MANY' using errcode = 'P0001'; end if;
  insert into disputes (shop_id, order_id, reason, opened_by, status, respond_by) values (o.shop_id, o.id, p_reason, 'buyer', 'waiting_seller', now() + interval '48 hours') returning id into d;
  insert into dispute_messages (shop_id, dispute_id, author_kind, body) values (o.shop_id, d, 'buyer', p_body);
  insert into order_events (shop_id, order_id, event) values (o.shop_id, o.id, 'problem');
  perform tell_seller(o.shop_id, 'problem', jsonb_build_object('number', o.number, 'order', o.id), 'problem:' || d);
exception when unique_violation then raise exception 'GONE' using errcode = 'P0001';
end $$;
create function say_dispute(p_order uuid, p_who text, p_user uuid, p_body text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare d disputes;
begin
  if p_who not in ('buyer','seller') then raise exception 'bad author'; end if;
  select * into d from disputes where order_id = p_order and closed_at is null for update;
  if not found then raise exception 'GONE' using errcode = 'P0001'; end if;
  perform assert_shop(d.shop_id);
  if (select count(*) from dispute_messages where dispute_id = d.id) >= 60 then raise exception 'TOO_MANY' using errcode = 'P0001'; end if;
  insert into dispute_messages (shop_id, dispute_id, author_kind, author_user_id, body) values (d.shop_id, d.id, p_who, p_user, p_body);
  if d.status <> 'escalated' then update disputes set status = case p_who when 'buyer' then 'waiting_seller' else 'waiting_buyer' end::dispute_status where id = d.id; end if;
end $$;
revoke insert on dispute_messages from app_tenant;
create function staff_answer_dispute(p_dispute uuid, p_body text, p_internal boolean, p_close text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := staff_need(false, 'owner','operations','support'); d disputes;
begin
  select * into d from disputes where id = p_dispute and closed_at is null for update;
  if not found then raise exception 'GONE' using errcode = 'P0001'; end if;
  if length(p_body) > 1 then insert into dispute_messages (shop_id, dispute_id, author_kind, author_user_id, body, internal) values (d.shop_id, d.id, 'staff', me, p_body, p_internal); end if;
  if p_close is not null then
    perform staff_why(p_close);
    update disputes set status = 'resolved', closed_at = now(), outcome = p_close where id = d.id;
  elsif not p_internal then update disputes set status = 'escalated', assigned_to = coalesce(assigned_to, me) where id = d.id; end if;
  perform staff_log(case when p_close is not null then 'problem.closed' else 'problem.answered' end, 'dispute', d.id::text, d.shop_id, null, null, p_close);
end $$;

-- ---------------------------------------------------------------- staff and settings: the owner only
create function staff_invite(p_email text, p_roles staff_role[]) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := staff_need(true, 'owner');
begin
  if cardinality(p_roles) = 0 or 'owner' = any(p_roles) then raise exception 'NOT_ALLOWED' using errcode = 'P0001'; end if;
  if exists (select from users u join platform_staff p on p.user_id = u.id where u.email = p_email and p.revoked_at is null) then raise exception 'ALREADY' using errcode = 'P0001'; end if;
  update staff_invites set revoked_at = now() where email = p_email and accepted_at is null and revoked_at is null;
  insert into staff_invites (email, roles, invited_by, expires_at) values (p_email, p_roles, me, now() + interval '3 days');
  perform staff_log('staff.invited', 'staff', p_email, null, null, jsonb_build_object('roles', p_roles), null);
end $$;
create function staff_uninvite(p_invite uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare mail text;
begin
  perform staff_need(false, 'owner');
  update staff_invites set revoked_at = now() where id = p_invite and accepted_at is null and revoked_at is null returning email into mail;
  if not found then raise exception 'GONE' using errcode = 'P0001'; end if;
  perform staff_log('staff.invite_cancelled', 'staff', mail, null, null, null, null);
end $$;
-- An empty list of roles removes the person and signs them out everywhere, at once.
create function staff_set_roles(p_user uuid, p_roles staff_role[], p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := staff_need(true, 'owner'); had staff_role[];
begin
  perform staff_why(p_reason);
  select array_agg(role) into had from platform_staff where user_id = p_user and revoked_at is null;
  if had is null then raise exception 'GONE' using errcode = 'P0001'; end if;
  if 'owner' = any(p_roles) or 'owner' = any(had) then raise exception 'NOT_ALLOWED' using errcode = 'P0001'; end if;
  update platform_staff set revoked_at = now() where user_id = p_user and revoked_at is null and not (role = any(p_roles));
  insert into platform_staff (user_id, role, granted_by) select p_user, r, me from unnest(p_roles) r
    on conflict (user_id, role) do update set revoked_at = null, granted_by = me, granted_at = now() where platform_staff.revoked_at is not null;
  if cardinality(p_roles) = 0 then delete from staff_second_factor where user_id = p_user; end if;
  delete from staff_sessions where user_id = p_user;
  perform staff_log(case when cardinality(p_roles) = 0 then 'staff.removed' else 'staff.roles_changed' end, 'staff', p_user::text, null, jsonb_build_object('roles', had), jsonb_build_object('roles', p_roles), p_reason);
end $$;
create function staff_reset_second_factor(p_user uuid, p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform staff_need(true, 'owner'); perform staff_why(p_reason);
  if exists (select from platform_staff where user_id = p_user and role = 'owner' and revoked_at is null) then raise exception 'NOT_ALLOWED' using errcode = 'P0001'; end if;
  delete from staff_second_factor where user_id = p_user; delete from staff_sessions where user_id = p_user;
  perform staff_log('staff.second_step_reset', 'staff', p_user::text, null, null, null, p_reason);
end $$;
-- Switches are on unless the owner has turned them off.
create function switch_on(p_key text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select enabled from feature_flags where key = p_key), true)
$$;
create function staff_switch(p_key text, p_on boolean, p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := staff_need(true, 'owner'); was boolean := switch_on(p_key);
begin
  perform staff_why(p_reason);
  if p_key not in ('checkout','new_shops') then raise exception 'GONE' using errcode = 'P0001'; end if;
  insert into feature_flags (key, enabled, updated_by) values (p_key, p_on, me) on conflict (key) do update set enabled = p_on, updated_by = me, updated_at = now();
  perform staff_log('setting.changed', 'setting', p_key, null, to_jsonb(was), to_jsonb(p_on), p_reason);
end $$;
create function shops_paused() returns trigger language plpgsql as $$
begin
  if pg_has_role(session_user, 'app_auth', 'member') and not pg_has_role(session_user, 'app_tenant', 'member') and not switch_on('new_shops') then raise exception 'PAUSED' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger shops_paused before insert on shops for each row execute function shops_paused();

-- ---------------------------------------------------------------- who may call what
revoke execute on all functions in schema public from public;
grant execute on function switch_on(text) to app_tenant, app_auth, app_staff, app_platform;
grant execute on function report_item(uuid, text, text), open_dispute(uuid, text, text), say_dispute(uuid, text, uuid, text) to app_tenant;
grant execute on function ask_due_refunds(), finish_refund(uuid) to app_platform;
grant execute on function allow_hit(text, int, interval), staff_token(), staff_me(), staff_has(staff_role[]), staff_known(text), staff_begin(uuid, bytea), staff_state(), staff_seen(),
  staff_new_secret(text), staff_pass(bigint, bytea[]), staff_recover(bytea), staff_leave(), staff_totals(timestamptz, timestamptz), staff_todo(), staff_contact(uuid), staff_find_orders(text),
  staff_review_shop(uuid, boolean, text), staff_set_shop(uuid, boolean, text), staff_set_product(uuid, boolean, text), staff_close_report(uuid, text),
  staff_decide_refund(uuid, boolean, text), staff_resend_refund(uuid, text), staff_ask_refund(uuid, bigint, uuid, text), staff_resolve_case(uuid, text),
  staff_ask_account(uuid, text, text, text), staff_decide_account(uuid, boolean, text), staff_answer_dispute(uuid, text, boolean, text),
  staff_invite(text, staff_role[]), staff_uninvite(uuid), staff_set_roles(uuid, staff_role[], text), staff_reset_second_factor(uuid, text), staff_switch(text, boolean, text) to app_staff;
