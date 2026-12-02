# Propulse challenge

A dashboard that shows a signed-in user's social accounts and how many followers each gained or lost over the last 7 days.
Each user only sees their own accounts; the UI is in French.

## Stack

- Next.js 16 (App Router)
- Supabase (Postgres, Auth, RLS)
- shadcn/ui
- shadcn/ui charts (Recharts)

## Setup

You need Node.js, pnpm and a Supabase project.

```bash
git clone https://github.com/fedilayoub/propulse-challenge.git
cd propulse-challenge
pnpm install
cp .env.example .env.local
```

Fill the 3 keys in `.env.local`:

| Variable | Where to find it |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` (the ref is in the dashboard URL) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings > API Keys: publishable key (or legacy `anon` key) |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings > API Keys: secret key (or legacy `service_role` key). Server-only. |

Then create the schema, seed demo data and start the app:

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push --remote   # CLI v3 targets the local database without --remote
pnpm seed
pnpm dev
```

Open http://localhost:3000. `pnpm seed` can be run again at any time: it deletes the demo users and recreates them.

## Demo logins

| Email | Password |
| --- | --- |
| alice@demo.dev | demo1234 |
| bob@demo.dev | demo1234 |

Alice has 8 accounts covering the edge cases below. Bob has 2 accounts with full history.

## Verify RLS

```bash
pnpm check:rls
```

Runs with the anon key only (never the service role) and needs `pnpm seed` first. It exits with code 1 if any check fails:

1. Bob can sign in.
2. Querying `accounts` for `alice%` usernames returns 0 rows.
3. `account_growth` returns only Bob's 2 accounts.
4. Inserting into `daily_stats`, even for Bob's own account, is rejected.
5. Moving one of Bob's accounts to another user (`update user_id`) is rejected.

## How growth is calculated

All of it lives in the `account_growth` view (`supabase/migrations/`).

- **Latest**: the most recent `daily_stats` row with `date <= current_date`.
- **Baseline**: the row 7 days before the latest row. If that day is missing, the closest earlier day, up to 3 days earlier (7 to 10 days back). The window is relative to the latest data, not today, so an account that stopped updating is still compared over its own last 7 days.
- **Delta**: latest followers minus baseline followers.
- **%**: delta / baseline followers * 100, rounded to 2 decimals.
- No baseline in the window: delta and % are `null`. The app shows an explanation, never a made-up number.
- Baseline of 0 followers: delta is shown, % is `null`.
- Missing days are never filled with 0. The chart shows them as gaps.

## Sorting

Accounts are sorted by:

1. % descending
2. Delta descending
3. Latest data date descending
4. Username

`null` values sort last at each step. Accounts with a % come first, then accounts with only a delta, then accounts with no baseline. Accounts with no data are always at the bottom.

## Edge cases (seeded Alice accounts)

| Account | Data | What the UI shows |
| --- | --- | --- |
| `alice.travel` | 30 days, steady growth | Followers, green delta and % |
| `alice.food` | 30 days, losing followers | Followers, red delta and % |
| `alice.gaps` | Days 7 and 8 missing | Delta against day 9, with the note "comparé au <date>" |
| `alice.stale` | Data stops 5 days ago | Amber badge "Mis à jour il y a 5 jours", delta over its own last 7 days |
| `alice.zero` | 0 followers 7 to 10 days ago | Delta, % shows "Base à 0" with a tooltip explaining it |
| `alice.biggap` | Days 0 to 3 and 20 to 29 only | Followers, then "Données manquantes autour de J-7" |
| `alice.young` | Last 4 days only | Followers, then "Historique insuffisant" |
| `alice.new` | No stats | "Aucune donnée pour le moment", last row |

## Security choices

- RLS is enabled on `accounts` and `daily_stats`. Users can read and change only their own accounts, and read only the stats of those accounts.
- Policies use `(select auth.uid())`, so the user id is evaluated once per query instead of once per row.
- Stats are read-only for users: `insert`, `update`, `delete` and `truncate` are revoked from `authenticated`, and there are no write policies. Only the service role writes stats.
- Signed-out clients (`anon`) have no grants on the tables or the view.
- `account_growth` is a `security_invoker` view, so it runs with the caller's permissions and RLS still applies. Signed-in users can only `select` from it.
- App code never filters by `user_id`; RLS decides which rows come back.
- The service role key is only used in `scripts/seed.ts`. The app and `scripts/check-rls.ts` use the anon key with the user's session.

## With one more day

- Add SQL tests (pgTAP) for the RLS policies and growth edge cases, and run them in GitHub Actions on every push
- Build a daily sync job (Supabase Cron or Edge Function) that writes `daily_stats` with the service role, using an upsert on `(account_id, date)`
- Handle user time zones so the 7-day window matches the user's day, not UTC
