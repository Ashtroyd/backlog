"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/backlog-store";
import { openCommandPalette } from "@/lib/command-palette-bus";
import { SECTION_SLUGS, SECTIONS } from "@/lib/sections";
import { useOpenAccount, useUnread } from "@/lib/nav-context";
import { Avatar } from "./Avatar";
import { NotificationCenter } from "./NotificationCenter";
import {
  BookIcon,
  ChatIcon,
  FilmIcon,
  GamepadIcon,
  SearchIcon,
  SharedIcon,
  SparklesIcon,
  TrendingUpIcon,
  TvIcon,
  UpNextIcon,
  UsersIcon,
  CalendarIcon,
} from "./icons";

const SECTION_ICONS = {
  games: GamepadIcon,
  movies: FilmIcon,
  series: TvIcon,
  anime: SparklesIcon,
} as const;

function Item({
  href,
  label,
  Icon,
  active,
  badge,
}: {
  href: string;
  label: string;
  Icon: typeof UsersIcon;
  active: boolean;
  badge?: number;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-8 items-center gap-2.5 rounded-seg px-2.5 text-sm text-ink transition-colors ${
        active ? "bg-fill font-semibold forced-colors:outline" : "hover:bg-fill/50 active:bg-fill"
      }`}
    >
      <Icon className={"h-[18px] w-[18px] shrink-0 text-accent-icon"} />
      <span className="flex-1">{label}</span>
      {!!badge && (
        <span className="font-normal tabular-nums text-muted">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </Link>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-1 mt-4 px-2.5 text-xs font-semibold tracking-normal text-muted">
      {children}
    </p>
  );
}

/**
 * Desktop navigation (lg and up), in the shape of the Music and TV sidebars
 * on the Mac: search, Up Next, the Library grouped by type, Friends grouped
 * by People / Messages / Shared, and your account pinned to the bottom.
 */
export function Sidebar() {
  const pathname = usePathname();
  const { profile } = useAuth();
  const unread = useUnread();
  const openAccount = useOpenAccount();
  const on = (href: string) =>
    href === "/"
      ? pathname === "/"
      : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col bg-sidebar shadow-[inset_-0.5px_0_0_var(--separator)] lg:flex">
      <div className="flex h-13 shrink-0 items-center justify-between pl-[1.375rem] pr-3">
        <Link
          href="/"
          className="text-[1.0625rem] font-bold leading-snug tracking-[-0.015em] text-ink"
        >
          Backlog
        </Link>
        <NotificationCenter align="left" />
      </div>

      <div className="px-3">
        <button
          type="button"
          onClick={() => openCommandPalette()}
          className="flex min-h-8 w-full items-center gap-2 rounded-field bg-fill px-2.5 text-sm text-muted transition-colors hover:bg-fill-strong"
        >
          <SearchIcon className="h-4 w-4" />
          <span className="flex-1 text-left">Search</span>
          <kbd className="font-sans text-xs tracking-normal">⌘K</kbd>
        </button>
      </div>

      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-4 pt-3">
        <Item href="/" label="Up Next" Icon={UpNextIcon} active={on("/")} />
        <Item href="/calendar" label="Calendar" Icon={CalendarIcon} active={on("/calendar")} />
        <Item href="/diary" label="Diary" Icon={BookIcon} active={on("/diary")} />
        <Item href="/year" label="Your Year" Icon={TrendingUpIcon} active={on("/year")} />

        <Heading>Library</Heading>
        <div>
          {SECTION_SLUGS.map((slug) => (
            <Item
              key={slug}
              href={`/${slug}`}
              label={SECTIONS[slug].label}
              Icon={SECTION_ICONS[slug]}
              active={on(`/${slug}`)}
            />
          ))}
        </div>

        <Heading>Friends</Heading>
        <div>
          <Item href="/friends" label="People" Icon={UsersIcon} active={on("/friends")} />
          <Item
            href="/messages"
            label="Messages"
            Icon={ChatIcon}
            active={on("/messages")}
            badge={unread}
          />
          <Item href="/shared" label="Shared" Icon={SharedIcon} active={on("/shared")} />
        </div>
      </nav>

      {profile && (
        <div className="shrink-0 px-3 py-1 shadow-[inset_0_0.5px_0_var(--separator)]">
          <button
            type="button"
            onClick={openAccount}
            className="flex min-h-12 w-full items-center gap-2.5 rounded-seg px-2.5 text-left transition-colors hover:bg-fill/50"
          >
            <Avatar profile={profile} size={28} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold leading-tight text-ink">
                {profile.display_name}
              </span>
              <span className="block truncate text-caption2 text-muted">
                Account & Settings
              </span>
            </span>
          </button>
        </div>
      )}
    </aside>
  );
}
