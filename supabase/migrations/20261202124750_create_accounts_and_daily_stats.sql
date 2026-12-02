-- ============================================================
-- Tables
-- ============================================================

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  username text not null,
  created_at timestamptz default now(),
  unique (user_id, username)
);

create index accounts_user_id_idx on public.accounts (user_id);

create table public.daily_stats (
  account_id uuid references public.accounts (id) on delete cascade,
  date date,
  followers integer check (followers >= 0),
  posts integer check (posts >= 0),
  primary key (account_id, date)
);

-- ============================================================
-- Row Level Security
-- ============================================================

alter table public.accounts enable row level security;
alter table public.daily_stats enable row level security;

-- accounts ---------------------------------------------------
-- (select auth.uid()) is evaluated once per query instead of once per row.

-- Users may only read their own accounts.
create policy "accounts_select_own"
  on public.accounts
  for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Users may only create accounts owned by themselves (blocks forging another user's user_id).
create policy "accounts_insert_own"
  on public.accounts
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

-- USING limits which rows can be updated; WITH CHECK stops moving a row to another user.
create policy "accounts_update_own"
  on public.accounts
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Users may only delete their own accounts (their daily_stats cascade).
create policy "accounts_delete_own"
  on public.accounts
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- daily_stats ------------------------------------------------
-- No insert/update/delete policies: users cannot write stats.
-- The backend job writes them with the service role, which bypasses RLS.

-- Users may only read stats for accounts they own.
create policy "daily_stats_select_own"
  on public.daily_stats
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.accounts a
      where a.id = daily_stats.account_id
        and a.user_id = (select auth.uid())
    )
  );

-- ============================================================
-- Privileges
-- ============================================================

-- Signed-out (anon) clients get no access at all, even before RLS is checked.
revoke all on table public.accounts from anon;
revoke all on table public.daily_stats from anon;

-- Stats are read-only for signed-in users; writes come only from the service role.
revoke insert, update, delete, truncate on table public.daily_stats from authenticated;
