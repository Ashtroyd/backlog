"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import { supabase } from "@/lib/supabase";

type Prefs = { year_recap: boolean };

/**
 * Account → Email: the year-in-review email switch and a "send me a preview"
 * button. Hidden until the server has email configured.
 */
export function EmailSettings() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [configured, setConfigured] = useState(false);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!userId) return;
    let live = true;
    (async () => {
      const status = await fetch("/api/email/status").then((r) => r.json()).catch(() => null);
      if (!live || !status?.configured) return;
      setConfigured(true);
      const { data } = await supabase.from("email_prefs").select("year_recap").eq("user_id", userId).maybeSingle();
      if (live) setPrefs({ year_recap: data?.year_recap ?? true });
    })();
    return () => { live = false; };
  }, [userId]);

  if (!configured || !prefs || !userId) return null;

  async function toggle() {
    if (busy || !prefs || !userId) return;
    const next = !prefs.year_recap;
    setBusy(true); setPrefs({ year_recap: next }); setMessage("");
    const { error } = await supabase.from("email_prefs")
      .upsert({ user_id: userId, year_recap: next, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) { setPrefs({ year_recap: !next }); setMessage("Couldn't save that. Check your connection and try again."); }
    setBusy(false);
  }

  async function sendTest() {
    if (busy || !session) return;
    setBusy(true); setMessage("Sending…");
    const res = await fetch("/api/email/test", { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` } }).catch(() => null);
    const body = await res?.json().catch(() => null);
    setMessage(body?.message ?? "Couldn't reach Backlog. Try again.");
    setBusy(false);
  }

  return <div className="mt-4 overflow-hidden rounded-xl bg-ivory/60 p-4">
    <div className="flex items-center justify-between gap-3">
      <span className="text-subhead font-medium text-ink">Year in review email</span>
      <button type="button" role="switch" aria-checked={prefs.year_recap} aria-label="Year in review email" disabled={busy}
        onClick={toggle} className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${prefs.year_recap ? "bg-sage" : "bg-muted/30"}`}>
        <span className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${prefs.year_recap ? "translate-x-5" : "translate-x-0"}`} />
      </button>
    </div>
    <p className="mt-2 text-footnote text-muted">One email in the first week of January with your year in Backlog. Sent only if you logged at least a few things.</p>
    <button type="button" onClick={sendTest} disabled={busy} className="-mx-1 mt-2 min-h-11 px-1 text-footnote font-medium text-accent disabled:opacity-50">
      Email me a preview
    </button>
    {message && <p role="status" className="text-footnote text-body">{message}</p>}
  </div>;
}
