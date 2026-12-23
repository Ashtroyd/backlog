"use client";

import Link from "next/link";
import { useRef } from "react";
import type { Profile } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { CameraIcon, ChevronLeftIcon, SpinnerIcon } from "@/components/icons";
import { PageHeader } from "@/components/ui/PageHeader";

const AVATAR = 96;

/*
 * The name is the page's title, so PageHeader draws it (and shrinks it into
 * the phone bar). This lays that header out around it: banner, picture, name,
 * handle, bio and buttons, centred on phones and in a row on desktop.
 */
const LAYOUT = [
  "[&>.page-header]:flex [&>.page-header]:flex-col [&>.page-header]:items-center [&>.page-header]:text-center",
  "lg:[&>.page-header]:grid lg:[&>.page-header]:grid-cols-[auto_minmax(0,1fr)_auto] lg:[&>.page-header]:gap-x-5",
  "lg:[&>.page-header]:justify-items-start lg:[&>.page-header]:text-left",
  // The title's line is as wide as its words unless told otherwise.
  "[&>.page-header>div:first-child]:max-w-full",
  "[&_h1]:type-title [&_h1]:line-clamp-3 [&_h1]:break-words",
  "lg:[&>.page-header>div:first-child]:col-start-2 lg:[&>.page-header>div:first-child]:row-start-3 lg:[&>.page-header>div:first-child]:self-end",
].join(" ");

/**
 * Banner + avatar + name/handle/bio header, shared by the friend profile and
 * the editable own-profile page. Pass `editable` with pick handlers to show the
 * camera controls; pass `actions` for the button under the bio.
 */
export function ProfileHero({
  profile,
  back,
  actions,
  editable = false,
  uploading = null,
  onPickAvatar,
  onPickBanner,
}: {
  profile: Profile;
  back?: { label: string; href: string };
  actions?: React.ReactNode;
  editable?: boolean;
  uploading?: "avatar" | "banner" | null;
  onPickAvatar?: (file: File) => void;
  onPickBanner?: (file: File) => void;
}) {
  const avatarInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);
  const banner = profile.banner_url;

  const bannerButton = editable && (
    <button
      type="button"
      onClick={() => bannerInput.current?.click()}
      className={`btn ${banner ? "glass absolute right-3 top-3" : ""}`}
    >
      {uploading === "banner" ? (
        <SpinnerIcon aria-hidden className="h-4 w-4 animate-spin" />
      ) : (
        <CameraIcon aria-hidden className="h-4 w-4" />
      )}
      Banner
    </button>
  );
  const buttons = actions || (!banner && bannerButton);

  return (
    <div className={`${LAYOUT} ${banner ? "lg:[&>.page-header>div:first-child]:pt-3" : ""}`}>
      <PageHeader title={profile.display_name} back={back} below>
        {back && <DesktopBack {...back} />}
        {banner && (
          <div className="relative -order-2 w-full lg:col-span-3 lg:row-start-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={banner} alt="" className="aspect-[3/1] w-full rounded-group bg-fill object-cover lg:aspect-auto lg:h-52" />
            {bannerButton}
          </div>
        )}
        <div
          className={`relative -order-1 mb-3 rounded-full lg:col-start-1 lg:row-span-3 lg:row-start-3 lg:mb-0 ${
            banner ? "-mt-12 ring-4 ring-page lg:ml-4" : "mt-2 lg:mt-0"
          }`}
        >
          <span className="flex">
            <Avatar profile={profile} size={AVATAR} />
          </span>
          {editable && (
            <button
              type="button"
              onClick={() => avatarInput.current?.click()}
              title="Change photo"
              aria-label="Change photo"
              className="absolute -bottom-0.5 -right-0.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-group bg-[linear-gradient(var(--fill-strong),var(--fill-strong))] text-ink ring-2 ring-page after:absolute after:-inset-1.5 active:opacity-65"
            >
              {uploading === "avatar" ? (
                <SpinnerIcon aria-hidden className="h-4 w-4 animate-spin" />
              ) : (
                <CameraIcon aria-hidden className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
        <p className="type-secondary max-w-full truncate lg:col-start-2 lg:row-start-4">@{profile.username}</p>
        {profile.bio && (
          <p className="mt-2 max-w-80 whitespace-pre-wrap break-words text-subhead text-body lg:col-start-2 lg:row-start-5 lg:mt-1 lg:max-w-2xl">
            {profile.bio}
          </p>
        )}
        {buttons && (
          <div className="mt-4 lg:col-start-3 lg:row-span-2 lg:row-start-3 lg:mt-0 lg:self-end">{buttons}</div>
        )}
      </PageHeader>

      <input
        ref={avatarInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onPickAvatar?.(f);
        }}
      />
      <input
        ref={bannerInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onPickBanner?.(f);
        }}
      />
    </div>
  );
}

/** Back on its own line above the hero; phones have it in the bar. */
function DesktopBack({ label, href }: { label: string; href: string }) {
  return (
    <Link href={href} aria-label={label} title={label} className="btn-round mb-4 max-lg:hidden lg:col-span-3 lg:row-start-1">
      <ChevronLeftIcon aria-hidden />
    </Link>
  );
}

/** The hero's shape while a profile loads. */
export function ProfileHeroShape({ username, back }: { username: string; back: { label: string; href: string } }) {
  return (
    <div className={LAYOUT}>
      <PageHeader title={`@${username}`} back={back} below>
        <DesktopBack {...back} />
        <div aria-hidden className="-order-1 mb-3 mt-2 h-24 w-24 rounded-full bg-fill motion-safe:animate-pulse lg:col-start-1 lg:row-span-3 lg:row-start-3 lg:mb-0 lg:mt-0" />
      </PageHeader>
      <p role="status" className="sr-only">Loading…</p>
    </div>
  );
}
