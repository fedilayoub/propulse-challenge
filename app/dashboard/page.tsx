import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "./actions";

export default function DashboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      {/* Reading the session uses cookies, so it must sit behind Suspense with Cache Components. */}
      <Suspense fallback={<p className="text-sm text-gray-500">Loading…</p>}>
        <CurrentUser />
      </Suspense>
    </main>
  );
}

async function CurrentUser() {
  const supabase = await createClient();
  // getUser() verifies the token with Supabase Auth; never trust getSession() on the server.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <div className="flex items-center justify-between gap-4 rounded border border-gray-200 p-4">
      <p className="text-sm">
        Signed in as <span className="font-medium">{user.email}</span>
      </p>
      <form action={signOut}>
        <button
          type="submit"
          className="rounded border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50"
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
