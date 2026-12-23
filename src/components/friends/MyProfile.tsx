"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import { fetchFavorites, fetchUserItems, updateProfile } from "@/lib/social";
import { IMAGE_SPEC, uploadProfileImage, type ImageKind } from "@/lib/profile-media";
import type { BacklogItem } from "@/lib/types";
import { ImageCropper } from "@/components/ImageCropper";
import { ChevronRightIcon, SpinnerIcon } from "@/components/icons";
import { TRAILING_DROPS } from "../page-title";
import { SectionHeading } from "@/components/ui/List";
import { toast } from "@/lib/toast-bus";
import { ProfileHero } from "./ProfileHero";
import { FavouritesRow } from "./FavouritesRow";
import { StatsPanel } from "./StatsPanel";
import { TopPicksMonthSection } from "./TopPicksMonthSection";
import { PosterWall } from "./PosterWall";

export default function MyProfile() {
  const { session, profile, setProfile } = useAuth();
  const myId = session?.user?.id ?? null;

  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [uploading, setUploading] = useState<ImageKind | null>(null);
  const [cropping, setCropping] = useState<{ kind: ImageKind; file: File } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [editingAbout, setEditingAbout] = useState(false);
  const [favorites, setFavorites] = useState<BacklogItem[]>([]);
  const [allItems, setAllItems] = useState<BacklogItem[]>([]);

  // Re-seed the fields whenever the saved profile changes.
  const [prevProfile, setPrevProfile] = useState<typeof profile>(null);
  if (profile !== prevProfile) {
    setPrevProfile(profile);
    if (profile) {
      setDisplayName(profile.display_name);
      setBio(profile.bio ?? "");
    }
  }

  useEffect(() => {
    if (myId) {
      fetchFavorites(myId).then(setFavorites).catch(() => {});
      fetchUserItems(myId).then(setAllItems).catch(() => {});
    }
  }, [myId]);

  if (!profile || !myId) return null;

  const dirty =
    displayName.trim() !== profile.display_name ||
    bio.trim() !== (profile.bio ?? "");

  /** Upload the framed crop, then point the profile at it. */
  async function handleCropped(blob: Blob) {
    const kind = cropping!.kind;
    setCropping(null);
    setNote(null);
    setUploading(kind);
    try {
      const url = await uploadProfileImage(myId!, kind, blob);
      const patch =
        kind === "avatar" ? { avatar_url: url } : { banner_url: url };
      const { profile: updated, error } = await updateProfile(myId!, patch);
      if (updated) {
        setProfile(updated);
        toast("success", kind === "avatar" ? "Profile photo updated." : "Banner updated.");
      } else {
        toast("error", error ?? "Couldn't save that image. Try again.");
      }
    } catch {
      // Toast, not the About form's note: that's usually closed during an
      // upload, which left failures silent.
      toast("error", `Couldn't upload your ${IMAGE_SPEC[kind].label}. Try again.`);
    } finally {
      setUploading(null);
    }
  }

  async function handleSave() {
    setNote(null);
    setSaving(true);
    const { profile: updated, error } = await updateProfile(myId!, {
      display_name: displayName,
      bio,
    });
    setSaving(false);
    if (updated) {
      setProfile(updated);
      setEditingAbout(false);
    } else {
      setNote(error);
    }
  }

  function openEditAbout() {
    setDisplayName(profile!.display_name);
    setBio(profile!.bio ?? "");
    setNote(null);
    setEditingAbout(true);
  }

  function cancelEditAbout() {
    setDisplayName(profile!.display_name);
    setBio(profile!.bio ?? "");
    setNote(null);
    setEditingAbout(false);
  }

  return (
    <div>
      <ProfileHero
        profile={profile}
        editable
        uploading={uploading}
        onPickAvatar={(file) => setCropping({ kind: "avatar", file })}
        onPickBanner={(file) => setCropping({ kind: "banner", file })}
      />

      {cropping && (
        <ImageCropper
          file={cropping.file}
          aspect={IMAGE_SPEC[cropping.kind].aspect}
          outputWidth={IMAGE_SPEC[cropping.kind].outputWidth}
          label={IMAGE_SPEC[cropping.kind].label}
          round={IMAGE_SPEC[cropping.kind].round}
          onCancel={() => setCropping(null)}
          onConfirm={handleCropped}
        />
      )}

      <div className="mt-7 grid grid-cols-1 gap-7 lg:mt-9 lg:grid-cols-2 lg:items-start lg:gap-8">
        <section>
          <SectionHeading
            trailing={
              !editingAbout && (
                <button type="button" onClick={openEditAbout} className="btn-plain min-w-8">
                  Edit
                </button>
              )
            }
          >
            About you
          </SectionHeading>

          {editingAbout ? (
            <>
              <div className="list-group">
                <div className="list-row">
                  <label htmlFor="displayName" className="shrink-0">
                    Display name
                  </label>
                  <input
                    id="displayName"
                    value={displayName}
                    maxLength={40}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="-my-2 min-h-11 min-w-0 flex-1 rounded-lg bg-transparent text-right text-ink"
                  />
                </div>
                <div className="list-row block py-3">
                  <div className="flex items-baseline justify-between">
                    <label htmlFor="bio">Bio</label>
                    <span className="text-caption2 tabular-nums text-muted">{bio.length}/280</span>
                  </div>
                  <textarea
                    id="bio"
                    value={bio}
                    maxLength={280}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="A line or two about your taste…"
                    className="mt-1 block h-22 w-full resize-none bg-transparent text-body placeholder:text-muted"
                  />
                </div>
              </div>
              {note && (
                <p role="alert" className="type-footnote mt-2 px-4 text-danger">
                  {note}
                </p>
              )}
              <div className="mt-4 grid grid-cols-2 gap-2 lg:flex lg:justify-end">
                <button type="button" onClick={cancelEditAbout} disabled={saving} className="btn">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving || !dirty}
                  className="btn btn-prominent"
                >
                  {saving && <SpinnerIcon aria-hidden className="h-4 w-4 animate-spin" />}
                  Save
                </button>
              </div>
            </>
          ) : (
            <div className="list-group px-4 py-3">
              <p className="type-body break-words font-semibold text-ink">{profile.display_name}</p>
              {profile.bio ? (
                <p className="mt-1 whitespace-pre-wrap break-words text-subhead text-body">{profile.bio}</p>
              ) : (
                <p className="type-secondary mt-1">No bio yet.</p>
              )}
            </div>
          )}
        </section>

        {allItems.length > 0 && (
          <section>
            <SectionHeading
              className={TRAILING_DROPS}
              trailing={
                <Link href="/year" className="btn-plain">
                  Your year in Backlog
                  <ChevronRightIcon aria-hidden className="h-3.5 w-3.5" />
                </Link>
              }
            >
              Your stats
            </SectionHeading>
            <StatsPanel items={allItems} />
          </section>
        )}
      </div>

      <div className="mt-7 lg:mt-9">
        <TopPicksMonthSection userId={myId} />
      </div>

      <section className="mt-7 lg:mt-9">
        <SectionHeading>Favourites</SectionHeading>
        <p className="type-secondary -mt-2.5 mb-3">
          One pick per list. Set them with the heart on any item.
        </p>
        <FavouritesRow
          favorites={favorites}
          emptyText="No favourites yet — open an item and tap the heart to feature it here."
        />
      </section>

      <div className="mt-7 lg:mt-9">
        <PosterWall
          items={allItems}
          heading="Your wall"
          emptyText="Everything you finish lands here as a wall of covers."
        />
      </div>
    </div>
  );
}
