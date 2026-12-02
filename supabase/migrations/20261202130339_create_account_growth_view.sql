-- account_growth: one row per account (accounts with no stats included, stat columns null).
--   latest       = most recent daily_stats row with date <= current_date.
--   baseline     = most recent row with date between latest.date - 10 and latest.date - 7,
--                  i.e. the day 7 days back or, if missing, the closest earlier day up to
--                  3 days earlier. Nothing in that window means no baseline (null).
--   delta_7d     = latest.followers - baseline.followers; null without a baseline.
--   delta_7d_pct = delta_7d / baseline.followers * 100, rounded to 2 decimals;
--                  null without a baseline or when baseline.followers is 0.
--
-- security_invoker = true runs the view with the caller's permissions, so RLS on
-- accounts and daily_stats still applies. Without it, the view would run as its
-- owner and bypass RLS, exposing every user's accounts and stats.
create view public.account_growth
with (security_invoker = true)
as
select
  a.id,
  a.username,
  latest.date as latest_date,
  latest.followers,
  latest.posts,
  baseline.date as baseline_date,
  baseline.followers as baseline_followers,
  latest.followers - baseline.followers as delta_7d,
  round(
    (latest.followers - baseline.followers) * 100.0 / nullif(baseline.followers, 0),
    2
  ) as delta_7d_pct
from public.accounts a
left join lateral (
  select s.date, s.followers, s.posts
  from public.daily_stats s
  where s.account_id = a.id
    and s.date <= current_date
  order by s.date desc
  limit 1
) latest on true
left join lateral (
  select s.date, s.followers
  from public.daily_stats s
  where s.account_id = a.id
    and s.date between latest.date - 10 and latest.date - 7
  order by s.date desc
  limit 1
) baseline on true;

-- Signed-in users can only read the view (RLS above limits rows to their own accounts).
-- Revoke first so default privileges do not leave extra rights behind.
revoke all on table public.account_growth from anon, authenticated;
grant select on table public.account_growth to authenticated;
