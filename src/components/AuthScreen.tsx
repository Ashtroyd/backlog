"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { motion } from "motion/react";
import { resetEmailError } from "@/lib/password";
import { getLinkState, subscribeToLink, supabase } from "@/lib/supabase";
import { ThemeToggle } from "./ThemeToggle";
import {
  ChatIcon,
  SearchIcon,
  SpinnerIcon,
  StarIcon,
  UsersIcon,
} from "./icons";
import { Notice } from "./ui/Feedback";

const FEATURES = [
  {
    icon: SearchIcon,
    text: "Search any game, movie, series or anime — covers and details fill themselves in.",
  },
  {
    icon: StarIcon,
    text: "Track what's next, what you're playing or watching, and rate what you finish.",
  },
  {
    icon: UsersIcon,
    text: "Add friends to browse their shelves, compare taste, and comment on reviews.",
  },
  {
    icon: ChatIcon,
    text: "Send recommendations straight to a friend as a tap-to-add card.",
  },
];

type Mode = "login" | "signup" | "forgot";

const WORDS = {
  login: { title: "Welcome back", intro: "Log in — your library syncs across devices.", submit: "Log in" },
  signup: { title: "Create your account", intro: "One account, four backlogs — free.", submit: "Sign up" },
  forgot: { title: "Reset your password", intro: "We'll email you a link to choose a new one.", submit: "Send reset link" },
};

/** Landing for signed-out visitors: what Backlog is, plus the login card. */
export function AuthScreen() {
  const link = useSyncExternalStore(subscribeToLink, getLinkState, () => null);
  const [picked, setMode] = useState<Mode | null>(null);
  const mode = picked ?? (link === "failed" ? "forgot" : "login");
  const emailRef = useRef<HTMLInputElement>(null);
  // Goes up when the form changes, so a late answer to the old one is dropped.
  const form = useRef(0);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const sentFrom = form.current;
    const current = () => form.current === sentFrom;
    try {
      if (mode === "login") {
        const { error: err } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (err && current()) setError(err.message);
        // Success: the auth listener swaps in the app.
      } else if (mode === "forgot") {
        const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin,
        });
        if (!current()) return;
        if (err) setError(resetEmailError(err));
        // The same words whether or not there is an account.
        else setMessage("If there's an account for that email, a reset link is on its way. Check spam too.");
      } else {
        const { data, error: err } = await supabase.auth.signUp({
          email,
          password,
        });
        if (!current()) return;
        if (err) setError(err.message);
        else if (!data.session) {
          setMessage("Check your inbox to confirm your email, then log in.");
        }
      }
    } finally {
      if (current()) setPending(false);
    }
  }

  function switchMode(next: Mode) {
    form.current += 1;
    setPending(false);
    setMode(next);
    setError(null);
    setMessage(null);
  }

  return (
    <main className="flex min-h-[100dvh] items-center justify-center px-4 pb-10 pt-[max(4rem,calc(env(safe-area-inset-top)+3.5rem))] lg:px-8">
      <div className="fixed right-4 top-[max(0.75rem,env(safe-area-inset-top))] z-10 [&>button]:bg-fill">
        <ThemeToggle />
      </div>

      <div className="grid w-full max-w-[27.5rem] items-center gap-8 lg:max-w-[55rem] lg:grid-cols-[1fr_22.5rem] lg:gap-20">
        {/* What Backlog is */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="text-center lg:text-left"
        >
          <p className="text-[1.0625rem] font-bold tracking-[-0.015em] text-ink">Backlog</p>
          <h1 className="type-title mt-3 text-ink lg:text-[2.125rem] lg:leading-[2.5625rem]">
            Every game, film and show you mean to get to.
          </h1>
          <p className="mx-auto mt-3 max-w-md text-pretty text-subhead leading-5 text-muted lg:mx-0">
            One clean place for your backlog across Games, Movies, Series and
            Anime — synced to your account, shared with your friends.
          </p>

          <ul className="mt-8 hidden space-y-4 text-left lg:block">
            {FEATURES.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3.5">
                <Icon aria-hidden className="h-5.5 w-5.5 shrink-0 text-ink" />
                <span className="text-subhead leading-5 text-body">{text}</span>
              </li>
            ))}
          </ul>
        </motion.div>

        {/* The form */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto w-full max-w-90"
        >
          {link === "checking" ? (
            <p role="status" className="flex items-center justify-center gap-2.5 py-10 text-subhead text-muted">
              <SpinnerIcon className="h-4 w-4 animate-spin" />
              Checking your link…
            </p>
          ) : (
            <>
              <h2 className="text-[1.375rem] font-bold leading-7 tracking-[-0.018em] text-ink max-lg:text-center">
                {WORDS[mode].title}
              </h2>
              <p className="mt-1 text-subhead leading-5 text-muted max-lg:text-center">
                {WORDS[mode].intro}
              </p>

              {message ? (
                <div role="status" className="mt-5">
                  <Notice>{message}</Notice>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="mt-5">
                  {picked === null && link === "failed" && (
                    <Notice kind="error" className="mb-5">
                      That link didn&apos;t work. It may have expired or been used already. Send a new one.
                    </Notice>
                  )}
                  <div className="list-group">
                    <div className="form-row" data-text="">
                      <label htmlFor="email" className="form-label">Email</label>
                      <input
                        ref={emailRef}
                        id="email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="form-value"
                        placeholder="you@example.com"
                      />
                    </div>
                    {mode !== "forgot" && (
                      <div className="form-row" data-text="">
                        <label htmlFor="password" className="form-label">Password</label>
                        <input
                          id="password"
                          type="password"
                          autoComplete={mode === "login" ? "current-password" : "new-password"}
                          required
                          minLength={mode === "signup" ? 8 : undefined}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="form-value"
                          placeholder={mode === "signup" ? "At least 8 characters" : "••••••••"}
                        />
                      </div>
                    )}
                  </div>
                  {error && <p role="alert" className="mt-2 px-4 text-footnote text-danger">{error}</p>}
                  {mode === "login" && (
                    <div className="mt-3 flex justify-end px-4">
                      <button
                        type="button"
                        onClick={() => {
                          switchMode("forgot");
                          emailRef.current?.focus();
                        }}
                        className="btn-plain lg:text-subhead"
                      >
                        Forgot password?
                      </button>
                    </div>
                  )}

                  <button type="submit" disabled={pending} className="btn btn-large btn-prominent mt-5 w-full">
                    {pending && <SpinnerIcon className="h-4 w-4 animate-spin" />}
                    {WORDS[mode].submit}
                  </button>
                </form>
              )}

              <p className="mt-5 text-center text-subhead text-muted">
                {mode === "login" ? "First time here?" : mode === "signup" ? "Already have an account?" : "Know your password?"}{" "}
                <button
                  type="button"
                  onClick={() => switchMode(mode === "login" ? "signup" : "login")}
                  className="btn-plain font-semibold lg:text-subhead"
                >
                  {mode === "login" ? "Create an account" : "Log in"}
                </button>
              </p>
            </>
          )}
        </motion.div>
      </div>
    </main>
  );
}
