import { DashboardSkeleton } from "./dashboard-skeleton";

export default function Loading() {
  return (
    <div className="flex-1 bg-muted/40">
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
        <DashboardSkeleton />
      </main>
    </div>
  );
}
