/**
 * Demo seed: two users with accounts and daily_stats that cover every
 * account_growth case (growth, decline, gaps, no stats, short history, ...).
 *
 * Run: pnpm seed  (same as: npx tsx --env-file=.env.local scripts/seed.ts)
 *
 * Idempotent: the demo users are deleted first; ON DELETE CASCADE removes their
 * accounts and stats, then everything is recreated.
 *
 * Uses the service role key, which bypasses RLS. Never import this from app code.
 */
import { createClient } from "@supabase/supabase-js";

const SEED = 42;
const PASSWORD = "demo1234";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceRoleKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local (see .env.example).",
  );
  process.exit(1);
}

const supabase = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// ---------------------------------------------------------------------------
// Deterministic randomness
// ---------------------------------------------------------------------------

// mulberry32: small seeded PRNG returning floats in [0, 1).
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// One stream per account, so changing one account never shifts another's numbers.
function rngFor(username: string) {
  let h = SEED;
  for (const ch of username) h = Math.imul(h ^ ch.charCodeAt(0), 2654435761);
  return mulberry32(h >>> 0);
}

function randInt(rand: () => number, min: number, max: number) {
  return min + Math.floor(rand() * (max - min + 1));
}

// ---------------------------------------------------------------------------
// Dates: everything is "N days ago", in UTC to match current_date on Supabase.
// ---------------------------------------------------------------------------

function daysAgo(n: number): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

// Inclusive list of "days ago": range(0, 3) -> [0, 1, 2, 3].
function range(from: number, to: number) {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

// ---------------------------------------------------------------------------
// Demo data
// ---------------------------------------------------------------------------

type AccountSpec = {
  username: string;
  scenario: string;
  /** Which "days ago" get a daily_stats row. Growth still happens on skipped days. */
  days: number[];
  /** Followers on the oldest day. */
  start: number;
  /** Random change in followers per day, [min, max]. */
  change: [number, number];
  /** Followers stay at `start` while daysAgo >= flatUntil. */
  flatUntil?: number;
};

type UserSpec = { email: string; accounts: AccountSpec[] };

const USERS: UserSpec[] = [
  {
    email: "alice@demo.dev",
    accounts: [
      { username: "alice.travel", scenario: "steady growth", days: range(0, 29), start: 1200, change: [15, 40] },
      { username: "alice.food", scenario: "losing followers", days: range(0, 29), start: 5400, change: [-45, -10] },
      {
        username: "alice.gaps",
        scenario: "days 7-8 missing, baseline = day 9",
        days: range(0, 29).filter((d) => d !== 7 && d !== 8),
        start: 800,
        change: [5, 25],
      },
      { username: "alice.new", scenario: "no stats", days: [], start: 0, change: [0, 0] },
      { username: "alice.young", scenario: "last 4 days only, no baseline", days: range(0, 3), start: 150, change: [2, 10] },
      {
        username: "alice.zero",
        scenario: "0 followers days 10-7, delta but no %",
        days: range(0, 10),
        start: 0,
        change: [10, 30],
        flatUntil: 7,
      },
      { username: "alice.stale", scenario: "data stops 5 days ago", days: range(5, 29), start: 2300, change: [5, 20] },
      {
        username: "alice.biggap",
        scenario: "days 0-3 and 20-29 only, no baseline",
        days: [...range(0, 3), ...range(20, 29)],
        start: 3100,
        change: [0, 15],
      },
    ],
  },
  {
    email: "bob@demo.dev",
    accounts: [
      { username: "bob.fitness", scenario: "steady growth", days: range(0, 29), start: 9000, change: [20, 60] },
      { username: "bob.music", scenario: "mixed growth", days: range(0, 29), start: 4200, change: [-10, 30] },
    ],
  },
];

type StatRow = { account_id: string; date: string; followers: number; posts: number };

// Simulate every day from the oldest listed day to today, keep only listed days.
function buildStats(accountId: string, spec: AccountSpec): StatRow[] {
  if (spec.days.length === 0) return [];

  const rand = rngFor(spec.username);
  const keep = new Set(spec.days);
  const oldest = Math.max(...spec.days);
  const rows: StatRow[] = [];

  let followers = spec.start;
  let posts = randInt(rand, 10, 200);

  for (let ago = oldest; ago >= 0; ago--) {
    if (ago !== oldest) {
      const flat = spec.flatUntil !== undefined && ago >= spec.flatUntil;
      if (!flat) followers = Math.max(0, followers + randInt(rand, ...spec.change));
      if (rand() < 0.4) posts += 1;
    }
    if (keep.has(ago)) {
      rows.push({ account_id: accountId, date: daysAgo(ago), followers, posts });
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

async function deleteDemoUsers(emails: string[]) {
  const wanted = new Set(emails);
  const perPage = 1000;

  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`listUsers: ${error.message}`);

    for (const user of data.users) {
      if (user.email && wanted.has(user.email)) {
        const { error: delError } = await supabase.auth.admin.deleteUser(user.id);
        if (delError) throw new Error(`deleteUser ${user.email}: ${delError.message}`);
        console.log(`Deleted existing ${user.email}`);
      }
    }
    if (data.users.length < perPage) break;
  }
}

async function seedUser(spec: UserSpec) {
  const { data, error } = await supabase.auth.admin.createUser({
    email: spec.email,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser ${spec.email}: ${error?.message}`);
  const userId = data.user.id;

  const { data: accounts, error: accError } = await supabase
    .from("accounts")
    .insert(spec.accounts.map((a) => ({ user_id: userId, username: a.username })))
    .select("id, username");
  if (accError || !accounts) throw new Error(`insert accounts ${spec.email}: ${accError?.message}`);

  const idByUsername = new Map(accounts.map((a) => [a.username as string, a.id as string]));
  const stats = spec.accounts.flatMap((a) => buildStats(idByUsername.get(a.username)!, a));

  if (stats.length > 0) {
    const { error: statsError } = await supabase.from("daily_stats").insert(stats);
    if (statsError) throw new Error(`insert daily_stats ${spec.email}: ${statsError.message}`);
  }

  console.log(`Created ${spec.email}: ${accounts.length} accounts, ${stats.length} stat rows`);
  return [...idByUsername.values()];
}

async function printSummary(accountIds: string[]) {
  const { data, error } = await supabase
    .from("account_growth")
    .select("id, username, latest_date, followers, baseline_date, delta_7d, delta_7d_pct")
    .in("id", accountIds)
    .order("username");
  if (error) throw new Error(`read account_growth: ${error.message}`);

  const scenarioByUsername = new Map(
    USERS.flatMap((u) => u.accounts.map((a) => [a.username, a.scenario] as const)),
  );

  console.log(`\nToday (UTC): ${daysAgo(0)}. Password for both users: ${PASSWORD}\n`);
  console.table(
    data.map((row) => ({
      account: row.username,
      scenario: scenarioByUsername.get(row.username),
      latest: row.latest_date ?? "-",
      followers: row.followers ?? "-",
      baseline: row.baseline_date ?? "-",
      delta_7d: row.delta_7d ?? "-",
      "pct %": row.delta_7d_pct ?? "-",
    })),
  );
}

async function main() {
  await deleteDemoUsers(USERS.map((u) => u.email));

  const accountIds: string[] = [];
  for (const user of USERS) {
    accountIds.push(...(await seedUser(user)));
  }

  await printSummary(accountIds);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
