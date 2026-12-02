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

export type GrowthRowView = {
  id: string;
  username: string;
  hasStats: boolean;
  followers: string;
  change: string;
  changeTone: Tone;
  /** "Historique insuffisant" or "vs 23 nov.", shown under the change. */
  changeNote: string | null;
  pct: string;
  pctTone: Tone;
  /** "Mis à jour il y a X jours" when the latest data is older than yesterday. */
  staleBadge: string | null;
};

export const EMPTY = "—";
export const NO_DATA = "Aucune donnée";
export const NOT_ENOUGH_HISTORY = "Historique insuffisant";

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

export function toneOf(value: number | null): Tone {
  if (value === null || value === 0) return "neutral";
  return value > 0 ? "positive" : "negative";
}

/** "vs 23 nov." when the baseline is not exactly 7 days before the latest row. */
export function baselineNote(latestDate: string | null, baselineDate: string | null): string | null {
  if (!latestDate || !baselineDate) return null;
  if (daysBetween(baselineDate, latestDate) === 7) return null;
  return `vs ${shortDateFormat.format(parseDate(baselineDate))}`;
}

/** "Mis à jour il y a X jours" when the latest row is more than 1 day old. */
export function staleBadge(latestDate: string | null, today: string): string | null {
  if (!latestDate) return null;
  const days = daysBetween(latestDate, today);
  return days > 1 ? `Mis à jour il y a ${days} jours` : null;
}

export function toRowView(row: AccountGrowthRow, today: string): GrowthRowView {
  const base = { id: row.id, username: row.username };

  // No stats at all: "Aucune donnée" for followers, "—" everywhere else.
  if (row.latest_date === null) {
    return {
      ...base,
      hasStats: false,
      followers: NO_DATA,
      change: EMPTY,
      changeTone: "neutral",
      changeNote: null,
      pct: EMPTY,
      pctTone: "neutral",
      staleBadge: null,
    };
  }

  return {
    ...base,
    hasStats: true,
    followers: formatFollowers(row.followers),
    change: formatChange(row.delta_7d),
    changeTone: toneOf(row.delta_7d),
    changeNote:
      row.delta_7d === null
        ? NOT_ENOUGH_HISTORY
        : baselineNote(row.latest_date, row.baseline_date),
    pct: formatPct(row.delta_7d_pct),
    pctTone: toneOf(row.delta_7d_pct),
    staleBadge: staleBadge(row.latest_date, today),
  };
}
