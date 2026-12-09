-- Run once in the Supabase SQL Editor for project ayush-endless-scroll.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.admin_users (
  email text primary key check (email = lower(email) and length(email) <= 254),
  created_at timestamptz not null default now()
);
revoke all on private.admin_users from public, anon, authenticated;

create or replace function public.is_current_user_admin()
returns boolean language sql stable security definer set search_path = private, pg_temp
as $$ select exists (select 1 from private.admin_users where email = lower(auth.jwt() ->> 'email')); $$;

revoke all on function public.is_current_user_admin() from public, anon;
grant execute on function public.is_current_user_admin() to authenticated;

create table if not exists public.page_views (
  id bigint generated always as identity primary key,
  visitor_id uuid not null,
  page_path text not null check (length(page_path) between 1 and 180),
  visited_at timestamptz not null default now(),
  device_type text not null check (device_type in ('mobile','desktop','tablet')),
  browser_type text not null check (browser_type in ('Chrome','Edge','Firefox','Safari','Other')),
  country text,
  city text
);
create index if not exists page_views_time_idx on public.page_views (visited_at desc);
create index if not exists page_views_visitor_idx on public.page_views (visitor_id, visited_at desc);
alter table public.page_views enable row level security;
revoke all on public.page_views from public;
grant insert (visitor_id, page_path, device_type, browser_type) on public.page_views to anon, authenticated;
grant select on public.page_views to authenticated;
drop policy if exists "public may record minimal page views" on public.page_views;
create policy "public may record minimal page views" on public.page_views for insert to anon, authenticated
  with check (visitor_id is not null and length(page_path) between 1 and 180);
drop policy if exists "admin may view page views" on public.page_views;
create policy "admin may view page views" on public.page_views for select to authenticated
  using (public.is_current_user_admin());

create table if not exists public.reader_sessions (
  id uuid primary key,
  reader_name text not null check (length(trim(reader_name)) between 1 and 80),
  book_title text not null check (length(book_title) between 1 and 160),
  started_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  duration_seconds integer not null default 0 check (duration_seconds between 0 and 86400)
);
create index if not exists reader_sessions_time_idx on public.reader_sessions (started_at desc);
create index if not exists reader_sessions_name_idx on public.reader_sessions (lower(reader_name));
alter table public.reader_sessions enable row level security;
revoke all on public.reader_sessions from public;
grant insert (id, reader_name, book_title) on public.reader_sessions to anon, authenticated;
grant update (last_activity_at, duration_seconds) on public.reader_sessions to anon, authenticated;
grant select on public.reader_sessions to authenticated;
drop policy if exists "readers may start a session" on public.reader_sessions;
create policy "readers may start a session" on public.reader_sessions for insert to anon, authenticated
  with check (length(trim(reader_name)) between 1 and 80 and length(book_title) between 1 and 160);
drop policy if exists "session holder may update activity" on public.reader_sessions;
create policy "session holder may update activity" on public.reader_sessions for update to anon, authenticated
  using (true) with check (duration_seconds between 0 and 86400 and last_activity_at <= now() + interval '1 minute');
drop policy if exists "admin may view reader sessions" on public.reader_sessions;
create policy "admin may view reader sessions" on public.reader_sessions for select to authenticated
  using (public.is_current_user_admin());

-- Paperback orders. Visitors can submit an order but cannot read or change it.
create table if not exists public.book_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique default ('ES-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))),
  customer_name text not null check (length(trim(customer_name)) between 1 and 100),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  email text check (email is null or length(email) <= 254),
  address text not null check (length(trim(address)) between 8 and 500),
  city text not null check (length(trim(city)) between 1 and 80),
  state text not null check (length(trim(state)) between 1 and 80),
  pincode text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  quantity integer not null check (quantity between 1 and 5),
  amount integer not null check (amount = quantity * 399),
  payment_method text not null check (payment_method in ('cod','upi')),
  utr text check (utr is null or utr ~ '^[A-Za-z0-9]{6,30}$'),
  payment_status text not null default 'pending' check (payment_status in ('pending','verified','rejected','not_required')),
  order_status text not null default 'new' check (order_status in ('new','confirmed','processing','shipped','delivered','cancelled')),
  created_at timestamptz not null default now(),
  check ((payment_method = 'upi' and utr is not null) or (payment_method = 'cod' and utr is null))
);
create index if not exists book_orders_created_idx on public.book_orders (created_at desc);
create index if not exists book_orders_status_idx on public.book_orders (order_status, payment_status);
alter table public.book_orders enable row level security;
revoke all on public.book_orders from public;
grant insert (customer_name, phone, email, address, city, state, pincode, quantity, amount, payment_method, utr)
  on public.book_orders to anon, authenticated;
grant select, update (payment_status, order_status) on public.book_orders to authenticated;
drop policy if exists "visitors may submit book orders" on public.book_orders;
create policy "visitors may submit book orders" on public.book_orders for insert to anon, authenticated
  with check (length(trim(customer_name)) between 1 and 100 and phone ~ '^[6-9][0-9]{9}$'
    and length(trim(address)) between 8 and 500 and pincode ~ '^[1-9][0-9]{5}$'
    and quantity between 1 and 5 and amount = quantity * 399
    and ((payment_method = 'upi' and utr ~ '^[A-Za-z0-9]{6,30}$') or (payment_method = 'cod' and utr is null)));
drop policy if exists "admins may view book orders" on public.book_orders;
create policy "admins may view book orders" on public.book_orders for select to authenticated
  using (public.is_current_user_admin());
drop policy if exists "admins may update book orders" on public.book_orders;
create policy "admins may update book orders" on public.book_orders for update to authenticated
  using (public.is_current_user_admin()) with check (public.is_current_user_admin());

create or replace function public.is_current_user_admin()
returns boolean language sql stable security definer set search_path = private, pg_temp
as $$ select exists (select 1 from private.admin_users where email = lower(auth.jwt() ->> 'email')); $$;
