// Pure helpers that turn an account_growth row into display values for the dashboard.
// Dates are "YYYY-MM-DD" strings compared in UTC, like current_date on Supabase.

export type AccountGrowthRow = {
  id: string;
  username: string;
  latest_date: string | null;
  followers: number | null;
  baseline_date: string | null;
  delta_7d: number | null;
  delta_7d_pct: number | null;
};

export type Tone = "positive" | "negative" | "neutral";

/**
 * Which cells a table row shows:
 * - "no-data": one cell spanning Abonnés, Évolution and %, with `emptyText`.
 * - "no-history": followers, then one cell spanning Évolution and %, with `emptyText`.
 * - "complete": every cell.
 */
export type RowKind = "no-data" | "no-history" | "complete";

export type GrowthRowView = {
  id: string;
  username: string;
  /** "@username", for display. */
  handle: string;
  kind: RowKind;
  /** Text of the spanning cell; null when the row is complete. */
  emptyText: string | null;
  followers: string;
  change: string;
  changeTone: Tone;
  /** "comparé au 23 nov." when the baseline is not exactly 7 days before the latest row. */
  changeNote: string | null;
  /** "+8,37 %", or PCT_NOT_COMPUTABLE when the baseline is 0. */
  pct: string;
  pctTone: Tone;
  /** Tooltip explaining `pct`; only set when the baseline is 0. */
  pctHint: string | null;
  /** "Mis à jour il y a X jours" when the latest data is older than yesterday. */
  staleBadge: string | null;
};

export type DailyStat = {
  account_id: string;
  date: string;
  followers: number | null;
};

/** One day of a follower series. `followers` is null on days without a row (a gap). */
export type SeriesPoint = { date: string; followers: number | null };

export type Kpis = {
  totalFollowers: string;
  totalFollowersNote: string;
  totalChange: string;
  totalChangeTone: Tone;
  totalChangeNote: string;
  best: { username: string; pct: string; tone: Tone } | null;
  attentionCount: number;
  attentionNote: string;
};

export const EMPTY = "—";
export const NOT_ENOUGH_HISTORY = "Historique insuffisant";
export const NO_DATA_YET = "Aucune donnée pour le moment";
export const MISSING_AROUND_D7 = "Données manquantes autour de J-7";
export const PCT_NOT_COMPUTABLE = "Base à 0";
export const PCT_NOT_COMPUTABLE_HINT =
  "Variation en % non calculable : le compte partait de 0 abonné";

/** The baseline window reaches back at most this many days before latest_date (J-7 to J-10). */
const BASELINE_WINDOW_DAYS = 10;

const DAY_MS = 24 * 60 * 60 * 1000;

const integerFormat = new Intl.NumberFormat("fr-FR");
const signedFormat = new Intl.NumberFormat("fr-FR", { signDisplay: "exceptZero" });
const pctFormat = new Intl.NumberFormat("fr-FR", {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: "exceptZero",
});
const shortDateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const compactFormat = new Intl.NumberFormat("fr-FR", {
  notation: "compact",
  maximumFractionDigits: 1,
});

function parseDate(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

/** Today as "YYYY-MM-DD" in UTC. */
export function utcToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function daysBetween(from: string, to: string): number {
  return Math.round((parseDate(to) - parseDate(from)) / DAY_MS);
}

/** "1 234", or "—" when null. */
export function formatFollowers(value: number | null): string {
  return value === null ? EMPTY : integerFormat.format(value);
}

/** "+147", "-193", "0", or "—" when null. */
export function formatChange(delta: number | null): string {
  return delta === null ? EMPTY : signedFormat.format(delta);
}

/** "+8,37 %", "-3,97 %", or "—" when null. The view returns 8.37 for 8.37 %. */
export function formatPct(pct: number | null): string {
  return pct === null ? EMPTY : pctFormat.format(pct / 100);
}

/** "23 nov." */
export function formatShortDate(date: string): string {
  return shortDateFormat.format(parseDate(date));
}

/** "1,9 k" for chart axes. */
export function formatCompact(value: number): string {
  return compactFormat.format(value);
}

export function toneOf(value: number | null): Tone {
  if (value === null || value === 0) return "neutral";
  return value > 0 ? "positive" : "negative";
}

/** "comparé au 23 nov." when the baseline is not exactly 7 days before the latest row. */
export function baselineNote(latestDate: string | null, baselineDate: string | null): string | null {
  if (!latestDate || !baselineDate) return null;
  if (daysBetween(baselineDate, latestDate) === 7) return null;
  return `comparé au ${formatShortDate(baselineDate)}`;
}

/** "@username" (no double "@" if it already has one). */
export function formatHandle(username: string): string {
  return username.startsWith("@") ? username : `@${username}`;
}

/**
 * Why an account with stats has no 7-day change:
 * - it has data older than the baseline window, so the days around J-7 are missing;
 * - otherwise its history is simply too short.
 */
export function missingBaselineText(latestDate: string, firstStatDate: string | null): string {
  return firstStatDate !== null && daysBetween(firstStatDate, latestDate) > BASELINE_WINDOW_DAYS
    ? MISSING_AROUND_D7
    : NOT_ENOUGH_HISTORY;
}

/** Earliest stat date per account, from the daily_stats rows already fetched. */
export function firstStatDates(stats: DailyStat[]): Map<string, string> {
  const first = new Map<string, string>();
  for (const stat of stats) {
    const current = first.get(stat.account_id);
    if (current === undefined || stat.date < current) first.set(stat.account_id, stat.date);
  }
  return first;
}

/** "Mis à jour il y a X jours" when the latest row is more than 1 day old. */
export function staleBadge(latestDate: string | null, today: string): string | null {
  if (!latestDate) return null;
  const days = daysBetween(latestDate, today);
  return days > 1 ? `Mis à jour il y a ${days} jours` : null;
}

/**
 * `firstStatDate` is the account's earliest stat date known to the caller
 * (see firstStatDates); it only picks the text shown when there is no baseline.
 */
export function toRowView(
  row: AccountGrowthRow,
  today: string,
  firstStatDate: string | null = null,
): GrowthRowView {
  const identity = { id: row.id, username: row.username, handle: formatHandle(row.username) };
  const empty = {
    ...identity,
    change: "",
    changeTone: "neutral" as const,
    changeNote: null,
    pct: "",
    pctTone: "neutral" as const,
    pctHint: null,
  };

  // No stats at all: one cell spanning Abonnés, Évolution and %.
  if (row.latest_date === null) {
    return { ...empty, kind: "no-data", emptyText: NO_DATA_YET, followers: "", staleBadge: null };
  }

  const followers = formatFollowers(row.followers);
  const stale = staleBadge(row.latest_date, today);

  // Stats but no baseline: followers, then one cell spanning Évolution and %.
  if (row.delta_7d === null) {
    return {
      ...empty,
      kind: "no-history",
      emptyText: missingBaselineText(row.latest_date, firstStatDate),
      followers,
      staleBadge: stale,
    };
  }

  // A delta with no % means the baseline was 0.
  const zeroBaseline = row.delta_7d_pct === null;

  return {
    ...identity,
    kind: "complete",
    emptyText: null,
    followers,
    change: formatChange(row.delta_7d),
    changeTone: toneOf(row.delta_7d),
    changeNote: baselineNote(row.latest_date, row.baseline_date),
    pct: zeroBaseline ? PCT_NOT_COMPUTABLE : formatPct(row.delta_7d_pct),
    pctTone: toneOf(row.delta_7d_pct),
    pctHint: zeroBaseline ? PCT_NOT_COMPUTABLE_HINT : null,
    staleBadge: stale,
  };
}

// ---------------------------------------------------------------------------
// 30-day series and charts
// ---------------------------------------------------------------------------

/** `date` shifted by `days` (negative goes back), as "YYYY-MM-DD". */
export function addDays(date: string, days: number): string {
  return new Date(parseDate(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The last `count` days ending at `today`, oldest first. */
export function lastDays(today: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDays(today, i - count + 1));
}

/**
 * One point per day in `days` for every account found in `stats`.
 * Days without a row stay null (a gap in the chart), never 0.
 */
export function buildSeries(stats: DailyStat[], days: string[]): Map<string, SeriesPoint[]> {
  const byAccount = new Map<string, Map<string, number | null>>();
  for (const stat of stats) {
    let byDate = byAccount.get(stat.account_id);
    if (!byDate) {
      byDate = new Map();
      byAccount.set(stat.account_id, byDate);
    }
    byDate.set(stat.date, stat.followers);
  }

  const series = new Map<string, SeriesPoint[]>();
  for (const [accountId, byDate] of byAccount) {
    series.set(
      accountId,
      days.map((date) => ({ date, followers: byDate.get(date) ?? null })),
    );
  }
  return series;
}

/**
 * The first `count` accounts that have a 7-day change. `rows` must already be
 * sorted by growth (the dashboard query sorts by % then delta, both desc).
 */
export function topGrowth(rows: AccountGrowthRow[], count: number): AccountGrowthRow[] {
  return rows.filter((row) => row.delta_7d !== null).slice(0, count);
}

/** Rows for a multi-series chart: { date, [key]: followers | null }. */
export function buildChartData(
  days: string[],
  series: { key: string; points: SeriesPoint[] }[],
): Record<string, string | number | null>[] {
  return days.map((date, i) => {
    const row: Record<string, string | number | null> = { date };
    for (const s of series) row[s.key] = s.points[i]?.followers ?? null;
    return row;
  });
}

// ---------------------------------------------------------------------------
// KPIs
// ---------------------------------------------------------------------------

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count > 1 ? pluralForm : singular}`;
}

export function computeKpis(rows: AccountGrowthRow[], today: string): Kpis {
  const withStats = rows.filter((row) => row.latest_date !== null);
  const comparable = rows.filter((row) => row.delta_7d !== null);
  const withPct = rows.filter((row) => row.delta_7d_pct !== null);

  const totalFollowers = withStats.reduce((sum, row) => sum + (row.followers ?? 0), 0);
  const totalChange = comparable.reduce((sum, row) => sum + (row.delta_7d ?? 0), 0);

  const best = withPct.reduce<AccountGrowthRow | null>(
    (top, row) => (top === null || row.delta_7d_pct! > top.delta_7d_pct! ? row : top),
    null,
  );

  const noData = rows.length - withStats.length;
  const stale = withStats.filter((row) => staleBadge(row.latest_date, today) !== null).length;
  const attentionParts = [
    noData > 0 ? `${noData} sans données` : null,
    stale > 0 ? `${stale} non à jour` : null,
  ].filter(Boolean);

  return {
    totalFollowers: formatFollowers(totalFollowers),
    totalFollowersNote: plural(withStats.length, "compte avec données", "comptes avec données"),
    totalChange: comparable.length > 0 ? formatChange(totalChange) : EMPTY,
    totalChangeTone: comparable.length > 0 ? toneOf(totalChange) : "neutral",
    totalChangeNote:
      comparable.length > 0
        ? plural(comparable.length, "compte comparable", "comptes comparables")
        : NOT_ENOUGH_HISTORY,
    best: best
      ? { username: best.username, pct: formatPct(best.delta_7d_pct), tone: toneOf(best.delta_7d_pct) }
      : null,
    attentionCount: noData + stale,
    attentionNote: attentionParts.length > 0 ? attentionParts.join(" · ") : "Tout est à jour",
  };
}
