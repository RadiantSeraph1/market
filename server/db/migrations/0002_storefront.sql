-- A storefront request knows only the shop's web name, and the tenant role can see no shop until one is set.
-- This is the single way in: it answers for open shops only, and returns the current name for an old link.
create function resolve_shop(p_slug text) returns table (id uuid, slug text)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.id, s.slug from shops s
  where s.status = 'active'
    and (s.slug = p_slug or s.id = (select h.shop_id from shop_slug_history h where h.slug = p_slug))
  order by (s.slug = p_slug) desc
  limit 1
$$;
revoke execute on function resolve_shop(text) from public;
grant execute on function resolve_shop(text) to app_tenant, app_platform;

create index on live_sale_items (shop_id, code);
create index on live_sales (shop_id, created_at desc);
create index on products (shop_id, status);
create index on product_images (product_id, position);

-- Sizes must show as S, M, L in the seller's order, not alphabetically.
alter table variants add column position int not null default 0;
grant insert (position), update (position) on variants to app_tenant;
