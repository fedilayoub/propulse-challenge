import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  toRowView,
  utcToday,
  type AccountGrowthRow,
  type GrowthRowView,
  type Tone,
} from "@/lib/growth";
import { signOut } from "./actions";

const toneClass: Record<Tone, string> = {
  positive: "text-green-600",
  negative: "text-red-600",
  neutral: "text-gray-500",
};

export default function DashboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">Tableau de bord</h1>
      {/* Reading the session uses cookies, so it must sit behind Suspense with Cache Components. */}
      <Suspense fallback={<p className="text-sm text-gray-500">Chargement…</p>}>
        <Dashboard />
      </Suspense>
    </main>
  );
}

async function Dashboard() {
  // Defer to request time: Supabase and utcToday() read the current time,
  // which Cache Components does not allow while prerendering.
  await connection();
  const supabase = await createClient();

  // Run both in parallel. The query has no user_id filter: RLS on accounts and
  // daily_stats (through the security_invoker view) returns only this user's rows.
  const [
    {
      data: { user },
    },
    { data: rows, error },
  ] = await Promise.all([
    // getUser() verifies the token with Supabase Auth; never trust getSession() on the server.
    supabase.auth.getUser(),
    supabase
      .from("account_growth")
      .select("id, username, latest_date, followers, baseline_date, delta_7d, delta_7d_pct")
      .order("delta_7d_pct", { ascending: false, nullsFirst: false })
      .order("delta_7d", { ascending: false, nullsFirst: false })
      // Accounts with no stats have a null latest_date, so they always end up last.
      .order("latest_date", { ascending: false, nullsFirst: false })
      .order("username")
      .overrideTypes<AccountGrowthRow[], { merge: false }>(),
  ]);

  if (!user) {
    redirect("/login");
  }

  if (error) {
    console.error("account_growth query failed:", error.message);
  }

  const today = utcToday();
  const views = (rows ?? []).map((row) => toRowView(row, today));

  return (
    <>
      <div className="flex items-center justify-between gap-4 rounded border border-gray-200 p-4">
        <p className="text-sm">
          Connecté en tant que <span className="font-medium">{user.email}</span>
        </p>
        <form action={signOut}>
          <button
            type="submit"
            className="rounded border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50"
          >
            Se déconnecter
          </button>
        </form>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Vos comptes</h2>
        {error ? (
          <p role="alert" className="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            Impossible de charger vos comptes. Veuillez réessayer plus tard.
          </p>
        ) : views.length === 0 ? (
          <p className="text-sm text-gray-500">Aucun compte pour le moment.</p>
        ) : (
          <GrowthTable rows={views} />
        )}
      </section>
    </>
  );
}

function GrowthTable({ rows }: { rows: GrowthRowView[] }) {
  return (
    <div className="overflow-x-auto rounded border border-gray-200">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-gray-600">
          <tr>
            <th className="px-4 py-2 text-left font-medium">Compte</th>
            <th className="px-4 py-2 text-right font-medium">Abonnés</th>
            <th className="px-4 py-2 text-right font-medium">Évolution 7 j</th>
            <th className="px-4 py-2 text-right font-medium">Évolution 7 j (%)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((row) => (
            <tr key={row.id} className="align-top">
              <td className="px-4 py-3">
                <div className="font-medium">{row.username}</div>
                {row.staleBadge && (
                  <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
                    {row.staleBadge}
                  </span>
                )}
              </td>
              <td
                className={`px-4 py-3 text-right tabular-nums ${row.hasStats ? "" : "text-gray-500"}`}
              >
                {row.followers}
              </td>
              <td className="px-4 py-3 text-right tabular-nums">
                <div className={toneClass[row.changeTone]}>{row.change}</div>
                {row.changeNote && <div className="text-xs text-gray-500">{row.changeNote}</div>}
              </td>
              <td className={`px-4 py-3 text-right tabular-nums ${toneClass[row.pctTone]}`}>
                {row.pct}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
