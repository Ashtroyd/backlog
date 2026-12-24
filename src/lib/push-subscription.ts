"use client";

import { supabase } from "./supabase";

/** Background (server-sent) episode alerts. Without a VAPID public key the app
 *  falls back to checking only while Backlog is open. */
const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
export const backgroundPushConfigured = () => !!vapidKey;

function keyBytes(base64url: string) {
  const raw = atob(base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "="));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

/** Subscribes this device and saves it to the account. Returns false if the
 *  browser can't do background push (in-app checks still work). */
export async function enableBackgroundPush(userId: string) {
  if (!vapidKey || !("PushManager" in window)) return false;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription()
    ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) });
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return false;
  const { error } = await supabase.from("push_subscriptions").upsert(
    { user_id: userId, endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth }, { onConflict: "endpoint" });
  // Most likely another account saved this browser earlier; start over with a new endpoint.
  if (error) {
    await subscription.unsubscribe();
    const fresh = (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) })).toJSON();
    const retry = await supabase.from("push_subscriptions").insert(
      { user_id: userId, endpoint: fresh.endpoint, p256dh: fresh.keys?.p256dh, auth: fresh.keys?.auth });
    if (retry.error) return false;
  }
  return true;
}

/** Removes this device's subscription. Call before signing out so the next
 *  account on this device doesn't receive the previous one's alerts. */
export async function disableBackgroundPush() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  await supabase.from("push_subscriptions").delete().eq("endpoint", subscription.endpoint);
  await subscription.unsubscribe();
}
