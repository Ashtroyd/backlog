"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AuthContext, fetchAllMyItems, useSession } from "@/lib/backlog-store";
import { clearLinkAddress, getRecoveryUser, subscribeToLink } from "@/lib/supabase";
import { useOnline } from "@/lib/use-online";
import { fetchProfile } from "@/lib/social";
import { openWelcome } from "@/lib/welcome-bus";
import { NavContext } from "@/lib/nav-context";
import { useUnreadMessages } from "@/lib/use-unread-messages";
import type { Profile } from "@/lib/types";
import { clearUserCaches, peekUserCache, writeUserCache } from "@/lib/boot-cache";
import { offlineClear } from "@/lib/offline-store";

function readCachedProfile() {
  const entry = peekUserCache<Profile>("profile");
  return entry ? { userId: entry.userId, profile: entry.value } : null;
}
import { AuthScreen } from "./AuthScreen";
import { AppSkeleton } from "./AppSkeleton";
import { OfflineBanner } from "./OfflineBanner";
import { NewPasswordScreen } from "./NewPasswordScreen";
import { Onboarding } from "./Onboarding";
import { CommandPalette } from "./CommandPalette";
import { KeyboardShortcuts } from "./KeyboardShortcuts";
import { ConfirmProvider } from "./ConfirmDialog";
import { WelcomeSheet } from "./WelcomeSheet";
import { Toaster } from "./Toaster";
import Nav from "./Nav";
import { PageBarProvider } from "./ui/PageHeader";
import { BottomNav } from "./BottomNav";
import { Sidebar } from "./Sidebar";
import { AccountSheet } from "./AccountSheet";
import { SteamAutoSync, SteamSheet } from "./Steam";

/**
 * Client-side gate: login screen when signed out, an onboarding step until a
 * profile exists, then the app with session + profile in context.
 */
export default function AppShell({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { session, ready } = useSession();
  const userId = session?.user?.id ?? null;
  // Came in through a reset link: the new password comes before everything else.
  const recoveryUser = useSyncExternalStore(subscribeToLink, getRecoveryUser, () => null);
  const choosingPassword = userId !== null && recoveryUser === userId;
  const online = useOnline();
  useEffect(() => {
    if (userId && online) void fetchAllMyItems(userId).catch(() => {});
  }, [userId, online]);

  // After a tick, when Next is listening for address changes, and again once the
  // session is read.
  useEffect(() => {
    const t = setTimeout(clearLinkAddress, 0);
    return () => clearTimeout(t);
  }, [ready]);

  // Tagged with the user it was fetched for, so a sign-out or account switch
  // reads as "not loaded yet" without resetting anything by hand.
  // Seeded from last visit's copy, so a returning user's app draws at once;
  // the fetch below refreshes it.
  const [loaded, setLoaded] = useState<{ userId: string; profile: Profile | null } | null>(
    readCachedProfile,
  );
  const profileLoaded = userId !== null && loaded?.userId === userId;
  const profile = profileLoaded ? loaded.profile : null;
  const setProfile = useCallback(
    (p: Profile) => {
      if (!userId) return;
      setLoaded({ userId, profile: p });
      writeUserCache("profile", userId, p);
    },
    [userId],
  );
  const welcomeChecked = useRef(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const unread = useUnreadMessages(profile ? userId : null);

  // First-ever visit: show the welcome sheet once (edits to profile re-fire this
  // effect with a new object reference, so guard with a ref, not a flag in
  // state). It can be reopened from the account sheet.
  useEffect(() => {
    if (!profile || choosingPassword || welcomeChecked.current) return;
    welcomeChecked.current = true;
    try {
      if (localStorage.getItem("backlog:tourSeen")) return;
      localStorage.setItem("backlog:tourSeen", "true");
    } catch {
      return;
    }
    const t = setTimeout(() => openWelcome(), 600);
    return () => clearTimeout(t);
  }, [profile, choosingPassword]);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    fetchProfile(userId)
      .then((p) => {
        if (!alive) return;
        setLoaded({ userId, profile: p });
        if (p) writeUserCache("profile", userId, p);
      })
      .catch(() => {
        // Offline or flaky: keep last visit's profile if there is one. With
        // none, stay on the skeleton rather than guessing it's a new account.
      });
    return () => {
      alive = false;
    };
  }, [userId, online]);

  // Signing out drops the cached profile, shelves and library from this browser.
  useEffect(() => {
    if (ready && !session) {
      clearUserCaches();
      void offlineClear();
    }
  }, [ready, session]);

  if (!ready) {
    // Server render and the moment before the session is read: the boot
    // script already knows which of these to show.
    return (
      <>
        <div className="boot-signed-in">
          <AppSkeleton />
        </div>
        <div className="boot-signed-out">
          <AuthScreen />
        </div>
      </>
    );
  }
  if (!session) return <AuthScreen />;
  if (choosingPassword) return <NewPasswordScreen email={session.user.email ?? ""} />;
  if (!profileLoaded) return <AppSkeleton />;
  if (!profile) {
    return <Onboarding userId={session.user.id} onDone={setProfile} />;
  }

  return (
    <AuthContext.Provider value={{ session, profile, setProfile }}>
      <ConfirmProvider>
        <NavContext.Provider
          value={{ unread, openAccount: () => setAccountOpen(true) }}
        >
          <Sidebar />
          <div className="lg:pl-60">
            <PageBarProvider>
              <Nav />
              <main className="mx-auto w-full max-w-[77.5rem] px-(--gutter) pb-[calc(6.125rem+env(safe-area-inset-bottom))] lg:pb-12">
                <OfflineBanner />
                {children}
              </main>
            </PageBarProvider>
          </div>
          <BottomNav />
          <AccountSheet
            open={accountOpen}
            onClose={() => setAccountOpen(false)}
          />
          <Toaster />
          <WelcomeSheet />
          <SteamSheet />
          <SteamAutoSync />
          <CommandPalette />
          <KeyboardShortcuts />
        </NavContext.Provider>
      </ConfirmProvider>
    </AuthContext.Provider>
  );
}
