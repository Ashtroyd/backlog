/** Shared rules and wording for passwords. Never shows the provider's own text. */

export const MIN_PASSWORD = 8;

type Failure = { name?: string; code?: string; status?: number };

const rateLimited = (e: Failure) => e.status === 429 || /rate_limit/.test(e.code ?? "");

export function resetEmailError(error: unknown): string {
  return rateLimited(error as Failure)
    ? "Too many tries. Wait a while and try again."
    : "Couldn't send the email. Check your connection, or try again later.";
}

/** The session behind this page has ended, so nothing more can be saved with it. */
export function sessionEnded(error: unknown): boolean {
  const { name, code, status } = error as Failure;
  return (
    name === "AuthSessionMissingError" ||
    code === "session_expired" ||
    code === "refresh_token_not_found" ||
    code === "bad_jwt" ||
    status === 401 ||
    status === 403
  );
}

export function passwordError(error: unknown): string {
  const e = error as Failure;
  if (e.code === "invalid_credentials") return "That isn't your current password.";
  if (e.code === "same_password") return "That's already your password. Choose a different one.";
  if (e.code === "weak_password" || e.name === "AuthWeakPasswordError")
    return "That password is too easy to guess. Try a longer one, or mix in numbers and symbols.";
  if (rateLimited(e)) return "Too many tries. Wait a while and try again.";
  if (sessionEnded(e)) return "You've been signed out, so your password wasn't changed. Sign out and start again.";
  return "Couldn't change your password. Check your connection and try again.";
}
