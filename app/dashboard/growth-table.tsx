"use client";

// Client component so shadcn <Badge> (Base UI, uses refs) can render here.
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { GrowthRowView } from "@/lib/growth";
import { toneClass } from "./tone";

// Explanatory text in fixed-width columns may wrap instead of overflowing.
const emptyCell = "text-right text-sm whitespace-normal text-muted-foreground";
const numberColumn = "w-32 text-right whitespace-normal text-muted-foreground";
const staleBadgeClass =
  "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300";

export function GrowthTable({ rows }: { rows: GrowthRowView[] }) {
  return (
    // Provider scoped to the table: tooltips are only used here.
    <TooltipProvider>
      {/* table-fixed: the three number columns keep w-32, the account column takes the rest.
          min-w keeps it readable on small screens (the container scrolls). */}
      <Table className="min-w-160 table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="text-muted-foreground">Compte</TableHead>
            <TableHead className={numberColumn}>Abonnés</TableHead>
            <TableHead className={numberColumn}>Évolution 7 j</TableHead>
            <TableHead className={numberColumn}>Évolution 7 j (%)</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id} className="border-border/60 hover:bg-muted/50">
              <TableCell className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 truncate font-medium">{row.handle}</span>
                  {row.staleBadge && (
                    <Badge variant="secondary" className={staleBadgeClass}>
                      {row.staleBadge}
                    </Badge>
                  )}
                </div>
              </TableCell>

              {row.kind === "no-data" ? (
                // No stats: one cell across Abonnés, Évolution and %.
                <TableCell colSpan={3} className={emptyCell}>
                  {row.emptyText}
                </TableCell>
              ) : (
                <>
                  <TableCell className="text-right tabular-nums">{row.followers}</TableCell>

                  {row.kind === "no-history" ? (
                    // No baseline: one cell across Évolution and %.
                    <TableCell colSpan={2} className={emptyCell}>
                      {row.emptyText}
                    </TableCell>
                  ) : (
                    <>
                      <TableCell className="text-right">
                        <div className="flex flex-col items-end">
                          <span className={`tabular-nums ${toneClass[row.changeTone]}`}>
                            {row.change}
                          </span>
                          {row.changeNote && (
                            <span className="text-xs text-muted-foreground">{row.changeNote}</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell
                        className={`text-right whitespace-nowrap tabular-nums ${toneClass[row.pctTone]}`}
                      >
                        {row.pctHint ? (
                          <Tooltip>
                            <TooltipTrigger className="cursor-help underline decoration-dotted underline-offset-4">
                              {row.pct}
                            </TooltipTrigger>
                            <TooltipContent>{row.pctHint}</TooltipContent>
                          </Tooltip>
                        ) : (
                          row.pct
                        )}
                      </TableCell>
                    </>
                  )}
                </>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TooltipProvider>
  );
}
