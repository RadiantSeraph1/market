-- ---------------------------------------------------------------- finding an order without knowing its shop
-- The buyer's private link is the only key a guest has. Only its hash is stored.
create function order_by_link(p_hash bytea) returns table (id uuid, shop_id uuid, slug text)
language sql stable security definer set search_path = public, pg_temp as $$
  select o.id, o.shop_id, s.slug from orders o join shops s on s.id = o.shop_id where o.access_token_hash = p_hash
$$;
-- "Lost your link?": sends it again, and only ever to the number already on the order.
create function resend_link(p_number text, p_phone text) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into messages_outbox (shop_id, order_id, channel, recipient, template, params, dedupe_key)
  select shop_id, id, 'sms', buyer_phone_e164, 'link', '{}', 'link:' || id || ':' || date_trunc('minute', now())
    from orders where number = p_number and buyer_phone_e164 = p_phone
  on conflict do nothing
$$;

-- ---------------------------------------------------------------- payments
alter table payments add column checkout_url text;
grant insert (checkout_url), update (checkout_url) on payments to app_tenant;
alter table orders add column extended boolean not null default false,  -- the one extra 5 minutes was given
  add column next_check_at timestamptz,                                -- when the worker next asks the provider
  add column checks int not null default 0;
create index orders_expiring on orders (reserved_until) where stock = 'reserved' and payment_status = 'pending';
create index orders_recheck on orders (next_check_at) where payment_status = 'pending' and next_check_at is not null;
create index on orders (shop_id, created_at desc);
create index on orders (buyer_phone_e164, created_at desc);
create index on orders (live_sale_id) where live_sale_id is not null;
create index on order_items (order_id);
create index on order_events (order_id);
create index on payments (order_id);
create index on financial_entries (shop_id, created_at);
create index on refunds (payment_id);
create index on reconciliation_cases (order_id);

-- The inbox the worker reads. The website may add to it but never read or change it.
alter table payment_events add column attempts int not null default 0, add column try_at timestamptz not null default now();
create index payment_events_todo on payment_events (try_at) where processed_at is null;
create function note_payment(p_provider text, p_hash bytea, p_type text, p_reference text, p_payload jsonb) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into payment_events (provider, body_sha256, event_type, reference, payload)
  values (p_provider, p_hash, p_type, p_reference, p_payload) on conflict do nothing
$$;
alter table messages_outbox add column try_at timestamptz not null default now(), add column error text;
create index messages_todo on messages_outbox (try_at) where status = 'queued';

-- ---------------------------------------------------------------- what a seller may do to a paid order
revoke update (fulfilment) on orders from app_tenant;

create function fulfilment_steps(p_method fulfilment_method) returns fulfilment_status[] language sql immutable as $$
  select case p_method when 'pickup' then array['not_started','ready_for_pickup','collected']
    when 'arrange_later' then array['awaiting_arrangement','arranged','dispatched','delivered']
    else array['not_started','packed','dispatched','delivered'] end::fulfilment_status[]
$$;
-- One step forward, or one step back after a wrong tap. Nothing moves until the money is confirmed and the stock is ours.
create function move_order(p_order uuid, p_to fulfilment_status, p_actor uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare o orders; s fulfilment_status[]; a int; b int;
begin
  select * into o from orders where id = p_order for update;
  perform assert_shop(o.shop_id);
  if o.id is null or o.payment_status not in ('paid','partially_refunded') or o.stock <> 'committed' then
    raise exception 'NOT_READY' using errcode = 'P0001'; end if;
  s := fulfilment_steps(o.method); a := array_position(s, o.fulfilment); b := array_position(s, p_to);
  if a = b then return; end if;                               -- the same tap twice
  if b is null or abs(b - a) <> 1 then raise exception 'WRONG_STEP' using errcode = 'P0001'; end if;
  update orders set fulfilment = p_to,
    status = (case when b = array_length(s, 1) then 'completed' else 'confirmed' end)::order_status where id = o.id;
  insert into order_events (shop_id, order_id, event, detail, actor_user_id)
  values (o.shop_id, o.id, 'fulfilment', jsonb_build_object('from', o.fulfilment, 'to', p_to), p_actor);
  if b > a and p_to in ('ready_for_pickup','dispatched') then
    insert into messages_outbox (shop_id, order_id, channel, recipient, template, params, dedupe_key)
    values (o.shop_id, o.id, 'sms', o.buyer_phone_e164, p_to::text, '{}', p_to || ':' || o.id) on conflict do nothing;
  end if;
end $$;

-- "I have one to send": a payment that arrived after the stock had gone.
create function accept_late_payment(p_order uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare o orders;
begin
  select * into o from orders where id = p_order for update;
  perform assert_shop(o.shop_id);
  if o.id is null or o.payment_status <> 'paid' or o.stock <> 'conflict' then raise exception 'NOT_READY' using errcode = 'P0001'; end if;
  if exists (select from refunds r join payments p on p.id = r.payment_id where p.order_id = o.id and p.applied and r.status not in ('rejected','failed')) then
    raise exception 'REFUNDING' using errcode = 'P0001'; end if;
  perform move_stock(o.id, -1, 0, 'late_sale');
  update orders set stock = 'committed', status = 'confirmed',
    fulfilment = (case when method = 'arrange_later' then 'awaiting_arrangement' else 'not_started' end)::fulfilment_status where id = o.id;
  update reconciliation_cases set resolved_at = now(), resolution = 'seller_fulfils', resolved_by = p_actor
   where order_id = o.id and kind in ('paid_no_stock','paid_after_cancel') and resolved_at is null;
  insert into order_events (shop_id, order_id, event, actor_user_id) values (o.shop_id, o.id, 'late_accepted', p_actor);
  insert into messages_outbox (shop_id, order_id, channel, recipient, template, params, dedupe_key)
  values (o.shop_id, o.id, 'sms', o.buyer_phone_e164, 'late_accepted', '{}', 'late_accepted:' || o.id) on conflict do nothing;
end $$;

revoke execute on all functions in schema public from public;
grant execute on function order_by_link(bytea), resend_link(text, text), note_payment(text, bytea, text, text, jsonb),
  fulfilment_steps(fulfilment_method), move_order(uuid, fulfilment_status, uuid), accept_late_payment(uuid, uuid) to app_tenant, app_platform;
