import { createClient } from "@supabase/supabase-js";

const RECOVERY_KEY = "backlog:choosing-password";
const LINK_KEYS = ["access_token", "error", "error_code", "error_description"];
const listeners = new Set<() => void>();
let recoveryUser: string | null = null;
/** A reset link being checked, or one that turned out not to work. */
export type LinkState = "checking" | "failed" | null;
let linkState: LinkState = null;
let openedRecoveryLink = false;

/** What an emailed link left in the address. Read before the client below starts,
    because it takes the address over as soon as it is created. */
function readLink() {
  try {
    recoveryUser = sessionStorage.getItem(RECOVERY_KEY);
  } catch {}
  const url = new URL(window.location.href);
  const hash = new URLSearchParams(url.hash.slice(1));
  openedRecoveryLink = hash.get("type") === "recovery" && hash.has("access_token");
  if (openedRecoveryLink) linkState = "checking";
  if ((hash.get("error_code") ?? url.searchParams.get("error_code")) === "otp_expired") linkState = "failed";
}
if (typeof window !== "undefined") readLink();

/**
 * Browser Supabase client (shared with SSR, where it is inert).
 * The session persists in localStorage and is scoped to this app's data
 * by Row Level Security on the `items` table.
 */
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
);

/* ---------- password reset links ---------- */

function setRecoveryUser(id: string | null) {
  recoveryUser = id;
  // Kept for this tab, so a reload doesn't skip choosing the password.
  try {
    if (id) sessionStorage.setItem(RECOVERY_KEY, id);
    else sessionStorage.removeItem(RECOVERY_KEY);
  } catch {}
  listeners.forEach((fn) => fn());
}

function setLinkState(next: LinkState) {
  if (next === linkState) return;
  linkState = next;
  listeners.forEach((fn) => fn());
}

if (typeof window !== "undefined") {
  clearLinkAddress();
  // Registered here rather than in an effect: the event can fire before React
  // mounts. Never await a Supabase call in this callback, it can deadlock.
  supabase.auth.onAuthStateChange((event, session) => {
    if (session) setLinkState(null);
    // The link was refused, or the connection dropped while it was being checked.
    else if (event === "INITIAL_SESSION" && openedRecoveryLink) {
      openedRecoveryLink = false;
      setLinkState("failed");
    }
    // The event proves the link was real. It also reaches every other open tab,
    // so only the tab that opened the link asks for the new password.
    if (event === "PASSWORD_RECOVERY" && session && openedRecoveryLink) {
      openedRecoveryLink = false;
      setRecoveryUser(session.user.id);
    } else if (event === "SIGNED_OUT") setRecoveryUser(null);
  });
}

/**
 * Takes a link's tokens or error out of the address, so neither a reload nor Back
 * can use them again. Called twice: straight after the client is created, which is
 * when it reads the link (its own clean-up would leave the tokens one step Back),
 * and once Next is running, because Next puts its first address back as it starts.
 */
export function clearLinkAddress() {
  const url = new URL(window.location.href);
  const hash = new URLSearchParams(url.hash.slice(1));
  if (!LINK_KEYS.some((key) => hash.has(key) || url.searchParams.has(key))) return;
  if (LINK_KEYS.some((key) => hash.has(key))) url.hash = "";
  for (const key of LINK_KEYS) url.searchParams.delete(key);
  // Without a state of its own, Next takes this as the page's address too.
  window.history.replaceState(null, "", url.pathname + url.search + url.hash);
}

/* For useSyncExternalStore. */
export function subscribeToLink(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
/** Whoever came in through a reset link and hasn't chosen a new password yet. */
export const getRecoveryUser = () => recoveryUser;
export const getLinkState = () => linkState;
export const finishRecovery = () => setRecoveryUser(null);
