"use client";

import { useId, useState } from "react";
import { MIN_PASSWORD, passwordError } from "@/lib/password";
import { supabase } from "@/lib/supabase";
import { SpinnerIcon } from "./icons";

/** Returns what went wrong, or null once the new password is saved. */
async function changePassword(email: string, next: string, current?: string): Promise<string | null> {
  try {
    if (current !== undefined) {
      const { error } = await supabase.auth.signInWithPassword({ email, password: current });
      if (error) return passwordError(error);
    }
    const { error } = await supabase.auth.updateUser({ password: next, current_password: current });
    if (error) return passwordError(error);
  } catch (error) {
    return passwordError(error);
  }
  // The password is already changed, so a failure here isn't reported as one.
  await supabase.auth.signOut({ scope: "others" }).catch(() => {});
  return null;
}

/** Choosing a new password: after a reset link, or from the Account sheet. */
export function PasswordForm({
  email,
  askCurrent = false,
  submitLabel,
  onBusyChange,
  onDone,
}: {
  email: string;
  askCurrent?: boolean;
  submitLabel: string;
  onBusyChange?: (busy: boolean) => void;
  onDone: () => void;
}) {
  const id = useId();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    onBusyChange?.(true);
    const problem = await changePassword(email, next, askCurrent ? current : undefined);
    setPending(false);
    onBusyChange?.(false);
    if (problem) setError(problem);
    else onDone();
  }

  return (
    <form onSubmit={handleSubmit}>
      {/* Tells a password manager whose password this is. */}
      <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
      <div className="list-group">
        {askCurrent && (
          <div className="form-row" data-text="">
            <label htmlFor={`${id}-current`} className="form-label max-[374px]:w-auto">
              Current<span className="sr-only"> password</span>
            </label>
            <input
              id={`${id}-current`}
              type="password"
              autoComplete="current-password"
              required
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              className="form-value"
            />
          </div>
        )}
        <div className="form-row" data-text="">
          <label htmlFor={`${id}-new`} className="form-label max-[374px]:w-auto">
            {askCurrent ? <>New<span className="sr-only"> password</span></> : "New password"}
          </label>
          <input
            id={`${id}-new`}
            type={shown ? "text" : "password"}
            autoComplete="new-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            minLength={MIN_PASSWORD}
            aria-describedby={`${id}-rules`}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            className="form-value basis-16"
          />
          <button
            type="button"
            onClick={() => setShown(!shown)}
            aria-label={shown ? "Hide new password" : "Show new password"}
            className="btn-plain min-h-11"
          >
            {shown ? "Hide" : "Show"}
          </button>
        </div>
      </div>
      <p id={`${id}-rules`} className="form-foot">
        At least {MIN_PASSWORD} characters. Your other devices will be signed out.
      </p>
      {error && <p role="alert" className="mt-2 px-4 text-footnote text-danger">{error}</p>}
      <button type="submit" disabled={pending} className="btn btn-large btn-prominent mt-5 w-full">
        {pending && <SpinnerIcon className="h-4 w-4 animate-spin" />}
        {submitLabel}
      </button>
    </form>
  );
}
