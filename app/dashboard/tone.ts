import type { Tone } from "@/lib/growth";

/** Text color for a signed change. */
export const toneClass: Record<Tone, string> = {
  positive: "text-emerald-600 dark:text-emerald-400",
  negative: "text-red-600 dark:text-red-400",
  neutral: "text-muted-foreground",
};
