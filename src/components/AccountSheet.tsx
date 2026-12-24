"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { exportBacklog, importBacklog, useAuth } from "@/lib/backlog-store";
import { supabase } from "@/lib/supabase";
import { openWelcome } from "@/lib/welcome-bus";
import { openShortcuts } from "@/lib/shortcut-bus";
import { openSteam } from "@/lib/steam-client";
import { toast } from "@/lib/toast-bus";
import { Avatar } from "./Avatar";
import { ChangePasswordSheet } from "./ChangePasswordSheet";
import { useConfirm } from "./ConfirmDialog";
import { Modal } from "./Modal";
import { ThemeToggle } from "./ThemeToggle";
import { EpisodeNotificationSettings } from "./EpisodeNotificationSettings";
import { disableBackgroundPush } from "@/lib/push-subscription";
import { episodeNotificationsKey } from "@/lib/use-episodes";
import { ListGroup, ListRow } from "./ui/List";
import { SheetBar } from "./ui/SheetBar";
import {
  BookIcon,
  CalendarIcon,
  ChevronRightIcon,
  ClockIcon,
  CompassIcon,
  DownloadIcon,
  GamepadIcon,
  KeyboardIcon,
  LockIcon,
  TrendingUpIcon,
  UploadIcon,
} from "./icons";

/**
 * Everything account-level in one place, like the account sheet behind the
 * avatar in the App Store and Music: profile, appearance, backups, help, and
 * Sign Out at the bottom — confirmed, never one stray click away.
 */
export function AccountSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { session, profile } = useAuth();
  const confirm = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);
  const [changingPassword, setChangingPassword] = useState(false);

  function handleChangePassword() {
    onClose();
    setTimeout(() => setChangingPassword(true), 300);
  }

  function handleShortcuts() {
    onClose();
    setTimeout(() => openShortcuts(), 300);
  }

  function handleSteam() {
    onClose();
    setTimeout(() => openSteam(), 300);
  }

  function handleWelcome() {
    onClose();
    // Let this sheet slide away before the welcome sheet rises.
    setTimeout(() => openWelcome(), 300);
  }

  async function handleExport() {
    try {
      await exportBacklog();
      toast("success", "Backup downloaded.");
    } catch {
      toast("error", "Export failed — check your connection.");
    }
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !session) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const ok = await confirm({
        title: "Import backup?",
        message:
          "Titles in the file are updated to match it and keep their watch history, diary, ratings, top picks, comments and alerts. Anything the file has that's missing here is added, and a note from the file is added below yours, so no note is lost. Hidden titles stay hidden. Titles that aren't in the file are deleted, with their notes, history, diary, ratings, top picks and comments. If anything goes wrong, nothing is changed.",
        confirmLabel: "Import",
        danger: true,
      });
      if (!ok) return;
      const result = await importBacklog(String(reader.result), session.user.id);
      if ("error" in result) {
        // Too much to read in a toast, and it needs a decision: stays until answered.
        if (result.unsure && (await confirm({ title: "Check your library", message: result.error, confirmLabel: "Reload" }))) {
          window.location.reload();
        } else if (!result.unsure) toast("error", result.error, { duration: 8000 });
      }
      else window.location.reload();
    };
    reader.readAsText(file);
  }

  async function handleSignOut() {
    const ok = await confirm({
      title: "Sign out?",
      message: "Your library stays saved to your account.",
      confirmLabel: "Sign Out",
      danger: true,
    });
    if (!ok) return;
    // Stop this account's background alerts reaching this device.
    // The toggle is switched off too, so it doesn't show "on" without a subscription.
    await disableBackgroundPush().catch(() => {});
    try { if (session) localStorage.setItem(episodeNotificationsKey(session.user.id), "off"); } catch {}
    await supabase.auth.signOut();
  }

  return (
    <>
      <Modal open={open} onClose={onClose} sheet>
        <SheetBar title="Account" onClose={onClose} closeLabel="Done" />
        <div className="space-y-6 px-4 pb-8 pt-2 lg:px-6">
          {profile && (
            <ListGroup>
              <Link href="/profile" onClick={onClose} className="list-row py-3">
                <Avatar profile={profile} size={48} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{profile.display_name}</span>
                  <span className="type-secondary block truncate">
                    @{profile.username}
                    {session?.user.email ? ` · ${session.user.email}` : ""}
                  </span>
                </span>
                <ChevronRightIcon aria-hidden className="-mr-1 h-4 w-4 shrink-0 text-muted/75" />
              </Link>
            </ListGroup>
          )}

          <ListGroup>
            <ThemeToggle variant="row" />
          </ListGroup>

          <EpisodeNotificationSettings />

          <ListGroup>
            <ListRow href="/calendar" onClick={onClose} icon={<CalendarIcon />} title="Release calendar" opens />
            <ListRow href="/diary" onClick={onClose} icon={<BookIcon />} title="Diary" opens />
            <ListRow href="/recap" onClick={onClose} icon={<ClockIcon />} title="Monthly recap" opens />
            <ListRow href="/year" onClick={onClose} icon={<TrendingUpIcon />} title="Your year in Backlog" opens />
          </ListGroup>

          <ListGroup>
            <ListRow onClick={handleExport} icon={<DownloadIcon />} title="Export Backup" />
            <ListRow onClick={() => fileRef.current?.click()} icon={<UploadIcon />} title="Import Backup" />
            <ListRow onClick={handleSteam} icon={<GamepadIcon />} title="Steam Playtime Sync" opens />
            <ListRow onClick={handleWelcome} icon={<CompassIcon />} title="What's in Backlog" />
            {/* Only where there's likely a keyboard (a mouse or trackpad). */}
            <ListRow
              onClick={handleShortcuts}
              icon={<KeyboardIcon />}
              title="Keyboard Shortcuts"
              className="hidden pointer-fine:flex"
            />
          </ListGroup>

          <ListGroup>
            <ListRow onClick={handleChangePassword} icon={<LockIcon />} title="Change Password" opens />
          </ListGroup>

          <ListGroup>
            <button type="button" onClick={handleSignOut} className="form-action btn-destructive justify-center">
              Sign Out
            </button>
          </ListGroup>

          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleImportFile}
          />
        </div>
      </Modal>
      <ChangePasswordSheet
        open={changingPassword}
        email={session?.user.email ?? ""}
        onClose={() => setChangingPassword(false)}
      />
    </>
  );
}
