"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { createProfile, normalizeUsername } from "@/lib/social";
import type { Profile } from "@/lib/types";
import { supabase } from "@/lib/supabase";
import { ThemeToggle } from "./ThemeToggle";
import { Avatar } from "./Avatar";
import { SpinnerIcon } from "./icons";

/** Shown once, right after signup: claim a handle + display name. */
export function Onboarding({
  userId,
  onDone,
}: {
  userId: string;
  onDone: (p: Profile) => void;
}) {
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handle = normalizeUsername(username);
  const preview = {
    username: handle || "you",
    display_name: displayName.trim() || handle || "you",
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const { error: err, profile } = await createProfile(
      userId,
      username,
      displayName,
    );
    setPending(false);
    if (err) setError(err);
    else if (profile) onDone(profile);
  }

  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center px-4 pb-16 pt-[max(4rem,calc(env(safe-area-inset-top)+1rem))]">
      <div className="fixed right-4 top-[max(0.75rem,env(safe-area-inset-top))] [&>button]:bg-fill">
        <ThemeToggle />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-90"
      >
        <div className="flex flex-col items-center text-center">
          <Avatar profile={preview} size={64} />
          <p className="mt-2.5 w-full truncate text-[1.0625rem] font-semibold leading-snug text-ink">
            {preview.display_name}
          </p>
          <p className="w-full truncate text-subhead text-muted">@{preview.username}</p>
        </div>

        <h1 className="type-title mt-6 text-center text-ink">Set up your profile</h1>
        <p className="mt-1.5 text-center text-subhead text-muted">
          This is how friends find and recognise you.
        </p>

        <form onSubmit={handleSubmit} className="mt-6">
          <div className="list-group">
            <div className="form-row" data-text="">
              <label htmlFor="displayName" className="form-label">Display name</label>
              <input
                id="displayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={40}
                required
                className="form-value"
                placeholder="Your name"
              />
            </div>
            <div className="form-row" data-text="">
              <label htmlFor="username" className="form-label">Handle</label>
              <span className="flex min-w-0 flex-1 items-center">
                <span aria-hidden className="text-muted">@</span>
                <input
                  id="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  aria-describedby="username-rules"
                  autoCapitalize="none"
                  autoCorrect="off"
                  className="form-value"
                  placeholder="handle"
                />
              </span>
            </div>
          </div>
          <p id="username-rules" className="type-footnote mt-2 px-4">
            3–20 characters: lowercase letters, numbers or underscores.
          </p>
          {error && <p role="alert" className="mt-2 px-4 text-footnote text-danger">{error}</p>}

          <button type="submit" disabled={pending} className="btn btn-large btn-prominent mt-5 w-full">
            {pending && <SpinnerIcon className="h-4 w-4 animate-spin" />}
            Continue
          </button>
        </form>

        <button
          type="button"
          onClick={() => supabase.auth.signOut()}
          className="btn-plain mx-auto mt-5 flex text-muted hover:text-ink active:text-ink"
        >
          Sign out
        </button>
      </motion.div>
    </main>
  );
}
