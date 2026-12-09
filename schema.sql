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

create or replace function public.is_current_user_admin()
returns boolean language sql stable security definer set search_path = private, pg_temp
as $$ select exists (select 1 from private.admin_users where email = lower(auth.jwt() ->> 'email')); $$;
