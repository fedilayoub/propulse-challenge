"use client";

import { useId } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { EMPTY, formatCompact, formatFollowers, formatShortDate } from "@/lib/growth";

// First three categorical slots, validated for CVD and contrast in light and dark.
const SERIES_COLORS = [
  { light: "#257de0", dark: "#338ced" },
  { light: "#f47230", dark: "#e76624" },
  { light: "#00b894", dark: "#00a888" },
];

type Props = {
  /** One row per day: { date, [series key]: followers | null }. Null = no data that day. */
  data: Record<string, string | number | null>[];
  series: { key: string; label: string }[];
};

export function FollowersChart({ data, series }: Props) {
  // Gradient ids must be unique on the page.
  const gradientPrefix = `followers-fill-${useId().replace(/:/g, "")}`;
  const config: ChartConfig = Object.fromEntries(
    series.map((s, i) => [s.key, { label: s.label, theme: SERIES_COLORS[i % SERIES_COLORS.length] }]),
  );

  return (
    <ChartContainer config={config} className="aspect-auto h-72 w-full">
      <AreaChart data={data} margin={{ left: 4, right: 12, top: 8 }} accessibilityLayer>
        {/* Light fill that fades to transparent, so overlapping areas don't mix into mud. */}
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`${gradientPrefix}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={`var(--color-${s.key})`} stopOpacity={0.18} />
              <stop offset="95%" stopColor={`var(--color-${s.key})`} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={32}
          tickFormatter={(value: string) => formatShortDate(value)}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={44}
          tickFormatter={(value: number) => formatCompact(value)}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              indicator="line"
              labelFormatter={(value) => formatShortDate(String(value))}
              formatter={(value, name, item) => (
                <div className="flex w-full items-center gap-2">
                  <span className="h-2.5 w-1 shrink-0 rounded-xs" style={{ backgroundColor: item.color }} />
                  <span className="text-muted-foreground">{config[String(name)]?.label ?? name}</span>
                  <span className="ml-auto font-mono font-medium text-foreground tabular-nums">
                    {typeof value === "number" ? formatFollowers(value) : EMPTY}
                  </span>
                </div>
              )}
            />
          }
        />
        {series.map((s) => (
          <Area
            key={s.key}
            dataKey={s.key}
            type="monotone"
            stroke={`var(--color-${s.key})`}
            fill={`url(#${gradientPrefix}-${s.key})`}
            strokeWidth={2}
            dot={false}
            // Missing days are null: leave a gap instead of drawing through them.
            connectNulls={false}
          />
        ))}
        <ChartLegend content={<ChartLegendContent />} />
      </AreaChart>
    </ChartContainer>
  );
}
