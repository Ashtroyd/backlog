"use client";

import { useState } from "react";
import { finishRecovery, supabase } from "@/lib/supabase";
import { PasswordForm } from "./PasswordForm";
import { ThemeToggle } from "./ThemeToggle";

/** Shown before anything else to someone who came in through a reset link. */
export function NewPasswordScreen({ email }: { email: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut() {
    setError(null);
    // Only this device: they may still be signed in elsewhere.
    const failed = await supabase.auth.signOut({ scope: "local" }).then((r) => r.error, () => true);
    if (failed) setError("Couldn't sign out. Check your connection and try again.");
  }

  return (
    <main className="flex min-h-[100dvh] items-center justify-center px-4 pb-10 pt-[max(4rem,calc(env(safe-area-inset-top)+3.5rem))]">
      <div className="fixed right-4 top-[max(0.75rem,env(safe-area-inset-top))] z-10 [&>button]:bg-fill">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-90">
        <h1 className="type-title text-center text-ink">Choose a new password</h1>
        <p className="mb-6 mt-1.5 break-words text-center text-subhead text-muted">For {email}</p>
        <PasswordForm email={email} submitLabel="Save Password" onBusyChange={setBusy} onDone={finishRecovery} />
        {error && <p role="alert" className="mt-3 px-4 text-center text-footnote text-danger">{error}</p>}
        <button
          type="button"
          onClick={handleSignOut}
          disabled={busy}
          className="btn-plain mx-auto mt-5 flex text-muted hover:text-ink active:text-ink"
        >
          Sign out
        </button>
      </div>
    </main>
  );
}
