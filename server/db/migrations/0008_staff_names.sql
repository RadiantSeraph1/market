-- Staff may see the names of other staff, never a list of every seller and buyer.
create function was_staff(p_user uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $$ select exists (select from platform_staff where user_id = p_user) $$;
revoke execute on function was_staff(uuid) from public;
grant execute on function was_staff(uuid) to app_staff;
alter table users enable row level security;
create policy auth on users to app_auth using (true) with check (true);
create policy platform on users to app_platform using (true) with check (true);
create policy staff on users for select to app_staff using ((select staff_me()) is not null and was_staff(id));
