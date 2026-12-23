import Link from "next/link";
import type { Profile } from "@/lib/types";
import { Avatar } from "../Avatar";
import { CoverImage } from "../CoverImage";
import { SheetDragArea } from "../Modal";
import { CheckIcon, ChevronRightIcon, SpinnerIcon } from "../icons";

/* Small parts shared by the friends, messages and shared-backlog screens. */

/** Set --cols: that many posters across, or fewer when large text needs them wider. */
export const POSTER_GRID =
  "grid gap-x-(--gap) gap-y-5 [--cols:3] [--gap:0.75rem] sm:gap-y-6 sm:[--cols:4] sm:[--gap:1.25rem] md:[--cols:5] grid-cols-[repeat(auto-fill,minmax(max(4.5rem,(100%_-_(var(--cols)_-_1)*var(--gap))/var(--cols)_-_0.5px),1fr))]";
/** The library's poster grid, for tiles. */
export const TILE_GRID = `${POSTER_GRID} lg:[--cols:6]`;
export const TILE_SIZES = "(min-width: 1024px) 150px, (min-width: 640px) 22vw, 31vw";

/** A poster with its title and a line or two: ItemCard's look for titles that aren't yours. */
export function PosterTile({
  title,
  coverUrl,
  sizes,
  badge,
  children,
}: {
  title: string;
  coverUrl: string | null;
  sizes: string;
  /** Sits on the artwork. */
  badge?: React.ReactNode;
  /** The lines under the title. */
  children?: React.ReactNode;
}) {
  return (
    <>
      <span className="relative block aspect-[2/3] overflow-hidden rounded-poster bg-fill shadow-poster">
        <CoverImage src={coverUrl} title={title} sizes={sizes} />
        {badge}
      </span>
      <span className="mt-2 block truncate text-footnote font-semibold text-ink">{title}</span>
      <span className="mt-0.5 block space-y-0.5 text-caption2 leading-[0.875rem] text-muted">{children}</span>
    </>
  );
}

/** Grey tiles while posters load. */
export function TileShapes({ count, className = TILE_GRID }: { count: number; className?: string }) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">Loading…</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden className="motion-safe:animate-pulse">
          <div className="aspect-[2/3] rounded-poster bg-fill" />
          <div className="mt-2 h-3 w-3/4 rounded bg-fill" />
          <div className="mt-1.5 h-2.5 w-1/2 rounded bg-fill" />
        </div>
      ))}
    </div>
  );
}

/** Grey rows while a list of people loads. */
export function RowShapes({ count, size = 44 }: { count: number; size?: number }) {
  return (
    <div role="status" className="list-group">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden className="list-row py-3.5 motion-safe:animate-pulse">
          <span className="shrink-0 rounded-full bg-fill" style={{ width: size, height: size }} />
          <span className="flex-1 space-y-2">
            <span className="block h-3.5 w-2/5 rounded bg-fill" />
            <span className="block h-3 w-3/5 rounded bg-fill" />
          </span>
        </div>
      ))}
    </div>
  );
}

/** A title in a list group with a button at the end. */
export function TitleRow({
  title,
  coverUrl,
  detail,
  trailing,
  dim = false,
}: {
  title: string;
  coverUrl: string | null;
  detail: string;
  trailing: React.ReactNode;
  dim?: boolean;
}) {
  const fade = dim ? "opacity-40" : "";
  return (
    <div className="list-row list-row-poster">
      <div className={`relative h-15 w-10 shrink-0 overflow-hidden rounded-thumb bg-fill shadow-poster ${fade}`}>
        <CoverImage src={coverUrl} title={title} sizes="40px" />
      </div>
      <div className={`min-w-0 flex-1 ${fade}`}>
        <p className="line-clamp-2 break-words font-semibold">{title}</p>
        <p className="type-secondary truncate">{detail}</p>
      </div>
      {trailing}
    </div>
  );
}

/** Grey rows while a list of titles loads. */
export function PosterRowShapes({ count }: { count: number }) {
  return (
    <div role="status" className="list-group">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden className="list-row list-row-poster motion-safe:animate-pulse">
          <span className="h-15 w-10 shrink-0 rounded-thumb bg-fill" />
          <span className="flex-1 space-y-2">
            <span className="block h-3.5 w-3/5 rounded bg-fill" />
            <span className="block h-3 w-2/5 rounded bg-fill" />
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * A person in a list group. Without `trailing` the whole row is the link and
 * shows a chevron; with it, the picture and name are, and the buttons stand
 * apart. Without `href` it is plain text.
 */
export function PersonRow({
  profile,
  size = 40,
  href,
  onNavigate,
  detail = `@${profile.username}`,
  children,
  trailing,
}: {
  profile: Pick<Profile, "username" | "display_name" | "avatar_url">;
  size?: number;
  href?: string;
  onNavigate?: () => void;
  detail?: React.ReactNode;
  /** A further line. */
  children?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  const inset = { "--inset": `${(size + 28) / 16}rem` } as React.CSSProperties;
  const person = (
    <>
      <Avatar profile={profile} size={size} />
      <span className="min-w-0 flex-1">
        {/* Beside buttons a name gets two lines, so it isn't cut to "The…". */}
        <span className={`font-semibold text-ink ${trailing ? "line-clamp-2 break-words" : "block truncate"}`}>
          {profile.display_name}
        </span>
        {detail && <span className="type-secondary block truncate">{detail}</span>}
        {children}
      </span>
    </>
  );
  if (href && !trailing)
    return (
      <Link href={href} onClick={onNavigate} className="list-row py-2.5" style={inset}>
        {person}
        <ChevronRightIcon aria-hidden className="-mr-1 h-4 w-4 shrink-0 text-muted/75" />
      </Link>
    );
  return (
    <div className="list-row flex-wrap py-2.5" style={inset}>
      {href ? (
        <Link href={href} onClick={onNavigate} className="-my-1 flex min-w-0 flex-[1_1_6.5rem] items-center gap-3 rounded-field py-1 active:opacity-65">
          {person}
        </Link>
      ) : (
        <span className="flex min-w-0 flex-[1_1_6.5rem] items-center gap-3">{person}</span>
      )}
      {trailing && <span className="ml-auto flex max-w-full shrink-0 items-center">{trailing}</span>}
    </div>
  );
}

/** The grey button at the end of a row; once `done`, plain words with a tick. */
export function RowButton({
  done = false,
  busy = false,
  children,
  ...button
}: { done?: boolean; busy?: boolean } & Omit<React.ComponentProps<"button">, "className" | "type">) {
  return (
    <button
      {...button}
      type="button"
      className={`btn min-h-[2.125rem] px-3.5 text-footnote after:absolute after:-inset-[5px] lg:min-h-7 lg:px-3 [&_svg]:h-3.5 [&_svg]:w-3.5 ${
        done ? "bg-transparent px-1 text-done hover:bg-transparent disabled:opacity-100" : ""
      }`}
    >
      <span className={`flex items-center gap-1.5 ${busy ? "opacity-0" : ""}`}>
        {done && <CheckIcon aria-hidden />}
        {children}
      </span>
      {busy && <SpinnerIcon aria-hidden className="absolute animate-spin" />}
    </button>
  );
}

/** Top of a title's sheet: poster over centred words on phones, beside them on wider screens. */
export function TitleSheetHead({
  title,
  coverUrl,
  lines,
  children,
}: {
  title: string;
  coverUrl: string | null;
  lines: (string | false | null | undefined)[];
  /** The sheet's main button. */
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center pt-5 text-center sm:flex-row sm:items-end sm:gap-6 sm:pt-16 sm:text-left">
      <SheetDragArea className="shrink-0">
        <div className="relative h-[13.125rem] w-[8.75rem] overflow-hidden rounded-poster-lg bg-fill shadow-hero sm:h-[13.5rem] sm:w-36">
          <CoverImage src={coverUrl} title={title} sizes="144px" />
        </div>
      </SheetDragArea>
      <div className="w-full min-w-0 max-sm:mt-4 sm:flex-1">
        <h2 className="type-title break-words text-ink">{title}</h2>
        <div className="mt-1 space-y-0.5">
          {lines.filter(Boolean).map((line, i) => (
            <p key={i} className="type-secondary text-pretty">
              {line}
            </p>
          ))}
        </div>
        {children}
      </div>
    </div>
  );
}

/** A sheet's bar that holds a search field, or a title that starts beside the button. */
export function SheetFieldBar({ button, children }: { button: React.ReactNode; children?: React.ReactNode }) {
  return (
    <SheetDragArea className="sheet-bar !grid-cols-[auto_minmax(0,1fr)] !gap-3">
      {button}
      {/* Typing and selecting text in the field mustn't drag the sheet. */}
      <div onPointerDown={(e) => e.stopPropagation()} className="touch-auto">
        {children}
      </div>
    </SheetDragArea>
  );
}
