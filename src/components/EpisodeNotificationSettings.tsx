"use client";

import { useState, useSyncExternalStore } from "react";
import { useAuth } from "@/lib/backlog-store";
import { episodeNotificationsKey } from "@/lib/use-episodes";
import { ListGroup } from "./ui/List";
import { backgroundPushConfigured, disableBackgroundPush, enableBackgroundPush } from "@/lib/push-subscription";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("episode-preference", callback);
  return () => { window.removeEventListener("storage", callback); window.removeEventListener("episode-preference", callback); };
}

export function EpisodeNotificationSettings() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const enabled = useSyncExternalStore(subscribe, () => {
    try { return !!userId && localStorage.getItem(episodeNotificationsKey(userId)) === "on"; } catch { return false; }
  }, () => false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function toggle() {
    if (!userId || busy) return;
    setBusy(true);
    try {
      if (!enabled) {
        if (!("Notification" in window) || !("serviceWorker" in navigator)) {
          setMessage("This browser doesn't support notifications. On iPhone, add Backlog to your Home Screen first."); return;
        }
        const permission = await Notification.requestPermission();
        if (permission !== "granted") { setMessage("Notifications are off. You can change permission in your browser settings."); return; }
        if (!await navigator.serviceWorker.getRegistration()) {
          setMessage("Notifications aren't ready yet. Reload Backlog and try again."); return;
        }
      }
      let note = "";
      if (enabled) await disableBackgroundPush().catch(() => {});
      else if (backgroundPushConfigured() && !await enableBackgroundPush(userId).catch(() => false)) {
        note = "Background alerts aren't available on this browser, so Backlog will check only while it's open.";
      }
      localStorage.setItem(episodeNotificationsKey(userId), enabled ? "off" : "on");
      window.dispatchEvent(new Event("episode-preference")); setMessage(note);
    } catch { setMessage("Couldn't save this preference on your device."); }
    finally { setBusy(false); }
  }
  return (
    <ListGroup
      footnote={
        <>
          <p>
            {backgroundPushConfigured()
              ? "Alerts you about new episodes of series and anime in Continue, once a day even when Backlog is closed, and while it's open. This preference applies to this device."
              : "Checks series and anime in Continue while Backlog is open. This preference applies to this device."}
          </p>
          {message && <p role="status" className="mt-2 text-body">{message}</p>}
        </>
      }
    >
      <div className="form-row">
        <span className="form-label">Episode notifications</span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Episode notifications"
          disabled={busy}
          onClick={toggle}
          className="switch"
        />
      </div>
    </ListGroup>
  );
}
