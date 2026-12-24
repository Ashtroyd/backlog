"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { addItemToLibrary, fetchAllMyItems, useAuth } from "@/lib/backlog-store";
import { useOnline } from "@/lib/use-online";
import { toast } from "@/lib/toast-bus";
import { onCommandPaletteOpen } from "@/lib/command-palette-bus";
import { searchTitles, useDebouncedSearch } from "@/lib/use-debounced-search";
import { SECTIONS, SECTION_BY_MEDIA, SECTION_SLUGS, statusLabelFor, type SectionSlug } from "@/lib/sections";
import type { BacklogItem, SearchResult } from "@/lib/types";
import { Modal } from "./Modal";
import { CoverImage } from "./CoverImage";
import { ResultRow, ResultRowsLoading, SearchSheetBar } from "./SearchSheet";
import { ListGroup, ListRow } from "./ui/List";
import { useIsDesktop } from "./ui/PageHeader";
import {
  BookIcon,
  CalendarIcon,
  ChatIcon,
  FilmIcon,
  GamepadIcon,
  SharedIcon,
  SparklesIcon,
  TvIcon,
  UsersIcon,
} from "./icons";

const SECTION_ICON: Record<SectionSlug, (p: { className?: string }) => React.ReactNode> = {
  games: (p) => <GamepadIcon {...p} />,
  movies: (p) => <FilmIcon {...p} />,
  series: (p) => <TvIcon {...p} />,
  anime: (p) => <SparklesIcon {...p} />,
};

const NAV_ITEMS = [
  { href: "/calendar", label: "Release calendar", icon: CalendarIcon },
  { href: "/diary", label: "Diary", icon: BookIcon },
  { href: "/friends", label: "Friends", icon: UsersIcon },
  { href: "/messages", label: "Messages", icon: ChatIcon },
  { href: "/shared", label: "Shared backlog", icon: SharedIcon },
];

type Hit = { slug: SectionSlug; result: SearchResult };

/**
 * Cmd/Ctrl+K: jump to a page or search-and-add a title across every media
 * type at once, without navigating to a section first.
 */
export function CommandPalette() {
  const { session } = useAuth();
  const userId = session?.user?.id ?? null;
  const router = useRouter();
  const online = useOnline();
  const desktop = useIsDesktop();
  const [library, setLibrary] = useState<{ userId: string; items: BacklogItem[] } | null>(null);
  const [libraryFailed, setLibraryFailed] = useState(false);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [addingId, setAddingId] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());

  useEffect(() => onCommandPaletteOpen(() => setOpen(true)), []);

  useEffect(() => {
    if (!open || !userId) return;
    let alive = true;
    fetchAllMyItems(userId).then((items) => {
      if (alive) { setLibrary({ userId, items }); setLibraryFailed(false); }
    }, () => { if (alive) setLibraryFailed(true); });
    return () => { alive = false; };
  }, [open, userId, online]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Fresh slate every time the palette opens — adjusted during render, so
  // the last query never paints.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setQuery("");
      setAdded(new Set());
    }
  }

  // Debounced search across all four sources at once.
  const q = query.trim();
  const ownHits = library?.userId === userId
    ? library.items.filter((item) => item.title.toLocaleLowerCase().includes(q.toLocaleLowerCase()))
      .sort((a, b) => a.title.localeCompare(b.title)).slice(0, 12)
    : [];
  const search = useDebouncedSearch(open && online && q.length >= 2 ? q : null, (key, signal) =>
    Promise.all(
      SECTION_SLUGS.map((slug) =>
        searchTitles(SECTIONS[slug].mediaType, key, signal).then(
          (results) => results.slice(0, 4).map((result): Hit => ({ slug, result })),
          (err) => {
            // One source failing shouldn't sink the others.
            if (signal.aborted) throw err;
            return [];
          },
        ),
      ),
    ).then((perSlug) => perSlug.flat()),
  );
  const hits = search.value;
  const searching = search.loading;

  async function handleAdd(hit: Hit) {
    if (!userId || !online) return;
    const key = `${hit.slug}:${hit.result.externalId}`;
    setAddingId(key);
    try {
    const { error } = await addItemToLibrary({
      mediaType: SECTIONS[hit.slug].mediaType,
      externalId: hit.result.externalId,
      title: hit.result.title,
      coverUrl: hit.result.coverUrl,
      releaseYear: hit.result.year,
      genres: hit.result.genres,
      meta: hit.result.meta,
    });
    if (!error || error === "duplicate") {
      setAdded((prev) => new Set(prev).add(key));
    } else {
      toast("error", "Couldn't add this title. Try again.");
    }
    } catch { toast("error", "Couldn't add this title. Check your connection."); }
    finally { setAddingId(null); }
  }

  function go(href: string) {
    setOpen(false);
    if (online) router.push(href);
    else window.location.assign(href);
  }

  const showNav = query.trim().length < 2;

  return (
    <Modal open={open} onClose={() => setOpen(false)} wide sheet>
      <SearchSheetBar
        name="Search"
        onClose={() => setOpen(false)}
        showClose={!desktop}
        searching={searching}
        fieldClassName="lg:min-h-11 lg:bg-transparent lg:text-[1.0625rem] lg:focus-within:shadow-none"
        trailing={
          <kbd className="hidden shrink-0 pr-2 font-sans text-xs tracking-normal text-muted lg:block">Esc</kbd>
        }
        autoFocus
        value={query}
        onValueChange={setQuery}
        placeholder="Search your library or find something new…"
        aria-label="Quick search"
      />

      <div className="space-y-6 px-4 pb-6 pt-1 lg:pt-4 lg:shadow-[inset_0_0.5px_0_var(--separator)]">
        {showNav ? (
          <>
            <ListGroup>
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
                <ListRow key={href} icon={<Icon />} title={label} opens={!desktop} onClick={() => go(href)} />
              ))}
            </ListGroup>
            <ListGroup>
              {SECTION_SLUGS.map((slug) => (
                <ListRow
                  key={slug}
                  icon={SECTION_ICON[slug]({})}
                  title={`Go to ${SECTIONS[slug].label}`}
                  opens={!desktop}
                  onClick={() => go(`/${slug}`)}
                />
              ))}
            </ListGroup>
          </>
        ) : (
          <>
            {ownHits.length > 0 ? (
              <ListGroup label="Your library" heading="Your library">
                {ownHits.map((item) => (
                  <ListRow
                    key={item.id}
                    onClick={() => go(`/${SECTION_BY_MEDIA[item.media_type].slug}?item=${item.id}`)}
                    poster={<CoverImage src={item.cover_url} title={item.title} sizes="40px" />}
                    title={item.title}
                    detail={`${SECTION_BY_MEDIA[item.media_type].label} · ${statusLabelFor(item.status, item.media_type)}`}
                    opens={!desktop}
                  />
                ))}
              </ListGroup>
            ) : (
              <section aria-label="Your library" className="type-footnote px-4">
                <h3 className="font-semibold">Your library</h3>
                <p className="mt-1">{libraryFailed ? "Library unavailable. Open a section online to save it on this device." : library?.userId !== userId ? "Loading saved library…" : "No matching saved titles."}</p>
              </section>
            )}

            {!online ? (
              <p className="type-footnote px-4">Search saved titles offline. Connect to discover new ones.</p>
            ) : hits && hits.length > 0 ? (
              <ListGroup as="ul" heading="Discover and add">
                {hits.map((hit) => {
                  const key = `${hit.slug}:${hit.result.externalId}`;
                  return (
                    <ResultRow
                      key={key}
                      coverUrl={hit.result.coverUrl}
                      title={hit.result.title}
                      detail={`${SECTIONS[hit.slug].label}${hit.result.year ? ` · ${hit.result.year}` : ""}`}
                      added={added.has(key) || (library?.userId === userId && library.items.some((item) => item.media_type === SECTIONS[hit.slug].mediaType && item.external_id === hit.result.externalId))}
                      adding={addingId === key}
                      onAdd={() => handleAdd(hit)}
                    />
                  );
                })}
              </ListGroup>
            ) : (
              <section aria-label="Discover and add">
                <h3 className="type-footnote px-4 pb-2 font-semibold">Discover and add</h3>
                {searching ? (
                  <ResultRowsLoading />
                ) : (
                  <p className="type-footnote px-4">
                    {hits == null
                      ? "Keep typing to search games, movies, series and anime at once."
                      : "No results found."}
                  </p>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
