/**
 * RLS smoke test: signs in as Bob with the ANON key (never the service role) and
 * checks that he can only see and change what the policies allow.
 *
 * Run: pnpm check:rls  (same as: npx tsx --env-file=.env.local scripts/check-rls.ts)
 * Needs the demo data from `pnpm seed`. Exits with code 1 if any check fails.
 */
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const BOB = { email: "bob@demo.dev", password: "demo1234" };
const BOB_ACCOUNTS = ["bob.fitness", "bob.music"];
// Postgres "insufficient_privilege": raised for both a revoked grant and an RLS violation.
const PERMISSION_DENIED = "42501";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local.");
  process.exit(1);
}

const supabase = createClient(url, anonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

let failures = 0;

function report(name: string, pass: boolean, detail: string) {
  if (!pass) failures++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}: ${detail}`);
}

async function main() {
  // 1. Sign in as Bob. Without a session the later checks would "pass" for the wrong reason.
  const { data: auth, error: authError } = await supabase.auth.signInWithPassword(BOB);
  const signedIn = !authError && auth.user?.email === BOB.email;
  report(
    "1. sign in as bob",
    signedIn,
    signedIn ? `user ${auth.user!.id}` : `${authError?.message ?? "no user"} (run pnpm seed?)`,
  );
  if (!signedIn) {
    console.log("\nStopping: the remaining checks need Bob's session.");
    process.exitCode = 1;
    return;
  }

  // 2. Alice's accounts must be invisible to Bob.
  {
    const { data, error } = await supabase.from("accounts").select("id, username").like("username", "alice%");
    report(
      "2. accounts like 'alice%' returns 0 rows",
      !error && data.length === 0,
      error ? `query error: ${error.message}` : `${data.length} row(s)`,
    );
  }

  // 3. The view only shows Bob's own accounts.
  const { data: growth, error: growthError } = await supabase.from("account_growth").select("id, username");
  {
    const names = (growth ?? []).map((r) => r.username as string).sort();
    const pass = !growthError && JSON.stringify(names) === JSON.stringify(BOB_ACCOUNTS);
    report(
      "3. account_growth returns only Bob's 2 accounts",
      pass,
      growthError ? `query error: ${growthError.message}` : `got [${names.join(", ")}]`,
    );
  }

  const bobAccount = growth?.find((r) => r.username === BOB_ACCOUNTS[0]);
  if (!bobAccount) {
    report("4. insert into daily_stats is rejected", false, `${BOB_ACCOUNTS[0]} not found`);
    report("5. moving an account to another user is rejected", false, `${BOB_ACCOUNTS[0]} not found`);
    process.exitCode = 1;
    return;
  }

  // 4. Stats are read-only for users, even for their own accounts.
  // The date has no seeded row, so a duplicate key cannot be mistaken for protection.
  {
    const { error } = await supabase
      .from("daily_stats")
      .insert({ account_id: bobAccount.id, date: "2000-01-01", followers: 1, posts: 1 });
    report(
      "4. insert into daily_stats is rejected",
      error?.code === PERMISSION_DENIED,
      error ? `${error.code}: ${error.message}` : "insert succeeded (run pnpm seed to reset)",
    );
  }

  // 5. WITH CHECK must stop Bob from handing an account to someone else.
  // RLS runs before the foreign key, so a 23503 here would mean RLS let it through.
  {
    const { data, error } = await supabase
      .from("accounts")
      .update({ user_id: randomUUID() })
      .eq("id", bobAccount.id)
      .select("id");
    report(
      "5. moving an account to another user is rejected",
      error?.code === PERMISSION_DENIED,
      error ? `${error.code}: ${error.message}` : `update succeeded on ${data?.length ?? 0} row(s)`,
    );
  }

  await supabase.auth.signOut();

  console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
