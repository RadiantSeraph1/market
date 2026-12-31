-- Optional buyer accounts: past orders and saved addresses.
alter table buyer_addresses add column created_at timestamptz not null default now();
grant select, insert, delete on buyer_addresses to app_auth;

create function my_orders(p_user uuid) returns table (number text, checkout_key text, shop text, slug text, items text, total_minor bigint, payment text, status text, fulfilment text, stock text, at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select o.number, o.checkout_key::text, s.name, s.slug::text, (select string_agg(i.title, ', ' order by i.id) from order_items i where i.order_id = o.id),
         o.total_minor, o.payment_status::text, o.status::text, o.fulfilment::text, o.stock::text, o.created_at
    from orders o join shops s on s.id = o.shop_id where o.buyer_user_id = p_user order by o.created_at desc limit 100
$$;
-- Guest orders join an account only when the account has proved it holds the phone they were made with.
-- 90 days, because phone companies give old numbers to new people.
create function claim_orders(p_user uuid) returns int language sql security definer set search_path = public, pg_temp as $$
  with done as (update orders o set buyer_user_id = p_user from users u
    where u.id = p_user and u.phone_verified and o.buyer_phone_e164 = u.phone_e164 and o.buyer_user_id is null and o.created_at > now() - interval '90 days' returning 1)
  select count(*)::int from done
$$;
revoke execute on function my_orders(uuid), claim_orders(uuid) from public;
grant execute on function my_orders(uuid), claim_orders(uuid) to app_auth;
