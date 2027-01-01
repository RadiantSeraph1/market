-- Tell every web server when a seller moves to the next item, so open shop pages can change at once.
create function announce_live() returns trigger language plpgsql as $$
begin perform pg_notify('live', new.shop_id::text); return null; end $$;
create trigger announce_live after update of status, spotlight_item_id on live_sales for each row execute function announce_live();
