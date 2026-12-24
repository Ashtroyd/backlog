"use client";

import { useEffect, useState } from "react";
import { fetchAllMyItems, useAuth, type UpdatePatch } from "@/lib/backlog-store";
import type { BacklogItem } from "@/lib/types";
import { EpisodeTracker } from "./EpisodeTracker";
import { Modal } from "./Modal";
import { PullDown } from "./ui/Controls";
import { Notice } from "./ui/Feedback";
import { SheetBar } from "./ui/SheetBar";

export function WatchTonightModal({ onClose, onSave }: {
  onClose: () => void;
  onSave: (item: BacklogItem, patch: UpdatePatch) => Promise<{ error: string | null; fields: Record<string, unknown> }>;
}) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [items, setItems] = useState<BacklogItem[] | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const selected = items?.find((item) => item.id === selectedId);
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    fetchAllMyItems(userId).then((rows) => {
      if (alive) setItems(rows.filter((item) => item.media_type === "series" || item.media_type === "anime")
        .sort((a, b) => Number(b.status === "in_progress") - Number(a.status === "in_progress") || a.title.localeCompare(b.title)));
    }, () => { if (alive) setLoadError(true); });
    return () => { alive = false; };
  }, [userId, revision]);

  async function track(patch: UpdatePatch) {
    if (!selected || saving) return { error: "Choose a show first." };
    setSaving(true);
    try {
      const result = await onSave(selected, patch);
      if (!result.error) setItems((rows) => rows?.map((item) => item.id === selected.id ? { ...item, ...result.fields } as BacklogItem : item) ?? null);
      return result;
    } finally { setSaving(false); }
  }
  return <Modal open onClose={() => { if (!saving) onClose(); }} sheet>
    <SheetBar title="Watched tonight" onClose={onClose} closeLabel="Close watched tonight" closeDisabled={saving} />
    <div className="px-4 pb-8 pt-1 lg:px-6">
      <p className="type-footnote px-4 pb-3">Pick a show and log where you got to.</p>
      {loadError ? <Notice kind="error" action={<button type="button" className="btn" onClick={() => { setLoadError(false); setRevision((value) => value + 1); }}>Try again</button>}>Couldn’t load your shows.</Notice>
        : items == null ? <div className="list-group"><p role="status" className="list-row text-muted">Loading your shows…</p></div>
        : items.length === 0 ? <p className="type-secondary px-4">Add a series or anime to your library to start logging.</p>
        : <div className="list-group"><label className="form-row flex-nowrap">
          <span className="form-label">Show</span>
          <PullDown aria-label="Show" value={selectedId} onChange={(event) => setSelectedId(event.target.value)} disabled={saving}>
            <option value="">Choose a show</option>
            {items.map((item) => <option key={item.id} value={item.id}>{item.title}{item.status === "in_progress" ? " · Watching" : ""}</option>)}
          </PullDown>
        </label></div>}
      {selected && <EpisodeTracker key={selected.id} item={selected} disabled={saving} onTrack={track} />}
    </div>
  </Modal>;
}
