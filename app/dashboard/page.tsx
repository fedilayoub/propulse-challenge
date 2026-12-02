import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { TrendingUp, TriangleAlert, Trophy, Users, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import {
  buildChartData,
  buildSeries,
  firstStatDates,
  computeKpis,
  lastDays,
  toRowView,
  topGrowth,
  utcToday,
  type AccountGrowthRow,
  type DailyStat,
  type Kpis,
} from "@/lib/growth";
import { signOut } from "./actions";
import { DashboardSkeleton } from "./dashboard-skeleton";
import { FollowersChart } from "./followers-chart";
import { GrowthTable } from "./growth-table";
import { toneClass } from "./tone";

const DAYS = 30;
const TOP_ACCOUNTS = 3;

export default function DashboardPage() {
  return (
    <div className="flex-1 bg-muted/40">
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
        {/* Reading the session uses cookies, so it must sit behind Suspense with Cache Components. */}
        <Suspense fallback={<DashboardSkeleton />}>
          <Dashboard />
        </Suspense>
      </main>
    </div>
  );
}

async function Dashboard() {
  // Defer to request time: Supabase and utcToday() read the current time,
  // which Cache Components does not allow while prerendering.
  await connection();
  const supabase = await createClient();

  const today = utcToday();
  const days = lastDays(today, DAYS);

  // All in parallel. No user_id filter: RLS on accounts and daily_stats (also
  // through the security_invoker view) returns only this user's rows.
  const [
    {
      data: { user },
    },
    growth,
    stats,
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
    supabase
      .from("daily_stats")
      .select("account_id, date, followers")
      .gte("date", days[0])
      .lte("date", today)
      .order("date")
      .overrideTypes<DailyStat[], { merge: false }>(),
  ]);

  if (!user) {
    redirect("/login");
  }

  if (growth.error) console.error("account_growth query failed:", growth.error.message);
  if (stats.error) console.error("daily_stats query failed:", stats.error.message);
  const failed = Boolean(growth.error || stats.error);

  const rows = growth.data ?? [];
  const series = buildSeries(stats.data ?? [], days);

  const kpis = computeKpis(rows, today);

  const top = topGrowth(rows, TOP_ACCOUNTS).map((row, i) => ({
    key: `s${i}`,
    label: row.username,
    points: series.get(row.id) ?? [],
  }));
  const chartData = buildChartData(days, top);

  // Earliest stat per account within the fetched 30 days, to explain a missing baseline.
  const firstDates = firstStatDates(stats.data ?? []);
  const tableRows = rows.map((row) => toRowView(row, today, firstDates.get(row.id) ?? null));

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Tableau de bord</h1>
          <p className="text-sm text-muted-foreground">
            Connecté en tant que <span className="font-medium text-foreground">{user.email}</span>
          </p>
        </div>
        <form action={signOut}>
          <Button type="submit" variant="outline">
            Se déconnecter
          </Button>
        </form>
      </header>

      {failed ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
        >
          Impossible de charger vos comptes. Veuillez réessayer plus tard.
        </p>
      ) : rows.length === 0 ? (
        <Card>
          <CardContent className="text-sm text-muted-foreground">
            Aucun compte pour le moment.
          </CardContent>
        </Card>
      ) : (
        <>
          <KpiCards kpis={kpis} />

          <Card>
            <CardHeader>
              <CardTitle>Abonnés sur {DAYS} jours</CardTitle>
              <CardDescription>
                {top.length === 1
                  ? "Le compte avec la plus forte progression sur 7 jours"
                  : `Les ${top.length} comptes avec la plus forte progression sur 7 jours`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {top.length > 0 ? (
                <FollowersChart
                  data={chartData}
                  series={top.map(({ key, label }) => ({ key, label }))}
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  Pas encore assez d’historique pour comparer vos comptes.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Vos comptes</CardTitle>
              <CardDescription>Triés par évolution en %</CardDescription>
            </CardHeader>
            <CardContent>
              <GrowthTable rows={tableRows} />
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}

type KpiCard = {
  label: string;
  icon: LucideIcon;
  value: string;
  valueClass: string;
  note: string;
};

function KpiCards({ kpis }: { kpis: Kpis }) {
  const cards: KpiCard[] = [
    {
      label: "Abonnés au total",
      icon: Users,
      value: kpis.totalFollowers,
      valueClass: "",
      note: kpis.totalFollowersNote,
    },
    {
      label: "Évolution 7 j",
      icon: TrendingUp,
      value: kpis.totalChange,
      valueClass: toneClass[kpis.totalChangeTone],
      note: kpis.totalChangeNote,
    },
    {
      label: "Meilleur compte (%)",
      icon: Trophy,
      value: kpis.best?.pct ?? "—",
      valueClass: toneClass[kpis.best?.tone ?? "neutral"],
      note: kpis.best?.username ?? "Aucune évolution mesurable",
    },
    {
      label: "Comptes à surveiller",
      icon: TriangleAlert,
      value: String(kpis.attentionCount),
      valueClass: "",
      note: kpis.attentionNote,
    },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map(({ label, icon: Icon, value, valueClass, note }) => (
        <Card key={label}>
          <CardHeader className="gap-2">
            <CardDescription className="flex items-center gap-2 text-xs font-medium">
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </CardDescription>
            <CardTitle className={`text-3xl font-semibold tracking-tight ${valueClass}`}>
              {value}
            </CardTitle>
            <p className="truncate text-xs text-muted-foreground">{note}</p>
          </CardHeader>
        </Card>
      ))}
    </div>
  );
}
