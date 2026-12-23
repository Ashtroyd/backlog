"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { useAuth } from "@/lib/backlog-store";
import {
  acceptRequest,
  activityVerb,
  clearNotifications,
  fetchActivity,
  fetchConnections,
  fetchNotifications,
  markNotificationsRead,
  removeFriendship,
  type ActivityEntry,
  type Connection,
  type Notification,
} from "@/lib/social";
import { statusLabelFor } from "@/lib/sections";
import { supabase } from "@/lib/supabase";
import { useIsClient } from "@/lib/use-is-client";
import { timeAgo } from "@/lib/format";
import { toast } from "@/lib/toast-bus";
import { useDismissableMenu } from "@/lib/use-dismissable-menu";
import { Avatar } from "./Avatar";
import { StarRating } from "./StarRating";
import { ReviewCommentsModal } from "./ReviewCommentsModal";
import { Modal } from "./Modal";
import { ROW_BUTTON } from "./SearchSheet";
import { Segmented } from "./ui/Controls";
import { ListGroup } from "./ui/List";
import { SheetBar } from "./ui/SheetBar";
import { BellIcon, CheckIcon, XIcon } from "./icons";

const SEEN_KEY = "backlog:activitySeen";
// Friends' activity has no per-user record to delete (it's derived live from
// their items), so "Clear" just hides anything at/before this moment — new
// updates from friends still show up afterward.
const CLEARED_KEY = "backlog:activityClearedBefore";

function readStoredTime(key: string): number {
  try {
    return Number(localStorage.getItem(key) ?? 0);
  } catch {
    return 0; // no storage (SSR, private mode)
  }
}

type Tab = "requests" | "activity";

// Where Modal shows a sheet; wider screens get the panel under the bell.
const PHONE = "not all and (min-width: 40rem)";
function subscribePhone(cb: () => void) {
  const mq = window.matchMedia(PHONE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

export function NotificationCenter({
  align = "right",
}: {
  /** Which edge the panel hangs from — "left" when the bell sits in the sidebar. */
  align?: "left" | "right";
} = {}) {
  const { session } = useAuth();
  const myId = session?.user?.id ?? null;
  // The bell renders in both the top bar and the sidebar (one hidden by CSS);
  // Supabase dedupes channels by name, so each instance needs its own.
  const instanceId = useId();

  const isClient = useIsClient();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("requests");
  const [incoming, setIncoming] = useState<Connection[]>([]);
  const [friends, setFriends] = useState<Connection[]>([]);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  // Both only matter once activity has loaded (client-side), so reading
  // storage up front can't change the server-rendered markup.
  const [lastSeen, setLastSeen] = useState(() => readStoredTime(SEEN_KEY));
  const [clearedBefore, setClearedBefore] = useState(() => readStoredTime(CLEARED_KEY));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openItemId, setOpenItemId] = useState<string | null>(null);

  const phone = useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
  const close = useCallback(() => setOpen(false), []);

  // The sheet brings its own Escape and focus handling.
  useDismissableMenu(open && !phone, close);

  const load = useCallback(() => {
    if (!myId) return;
    Promise.all([fetchConnections(myId), fetchNotifications(myId)])
      .then(([conns, notifs]) => {
        setIncoming(conns.incoming);
        setFriends(conns.friends);
        setNotifications(notifs);
        return fetchActivity(conns.friends);
      })
      .then(setActivity);
  }, [myId]);

  useEffect(() => {
    load();
    if (!myId) return undefined;
    // New notifications arrive live once the 0007 realtime migration is run.
    const channel = supabase
      .channel(`notifs-${myId}-${instanceId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `recipient_id=eq.${myId}`,
        },
        () => load(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load, myId, instanceId]);

  // Fresh data each time the panel opens.
  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const visibleActivity = activity.filter(
    (a) => new Date(a.item.updated_at).getTime() > clearedBefore,
  );
  const newActivity = visibleActivity.filter(
    (a) => new Date(a.item.updated_at).getTime() > lastSeen,
  ).length;
  const unreadNotifs = notifications.filter((n) => !n.read_at).length;
  const badge = incoming.length + unreadNotifs;

  async function handleClear() {
    if (!myId) return;
    const now = Date.now();
    try {
      localStorage.setItem(CLEARED_KEY, String(now));
      localStorage.setItem(SEEN_KEY, String(now));
    } catch {
      // ignore
    }
    setClearedBefore(now);
    setLastSeen(now);
    setNotifications([]);
    const error = await clearNotifications(myId);
    if (error) toast("error", "Couldn't clear activity — check your connection.");
  }

  function openTab(next: Tab) {
    setTab(next);
    if (next === "activity") {
      const now = Date.now();
      try {
        localStorage.setItem(SEEN_KEY, String(now));
      } catch {
        // ignore
      }
      setLastSeen(now);
      const unread = notifications.filter((n) => !n.read_at).map((n) => n.id);
      if (unread.length) {
        markNotificationsRead(unread);
        setNotifications((prev) =>
          prev.map((n) => (n.read_at ? n : { ...n, read_at: new Date().toISOString() })),
        );
      }
    }
  }

  function openPanel() {
    setOpen((v) => {
      const next = !v;
      // Route through openTab (not setTab) even for the auto-selected default
      // tab — otherwise landing on "activity" with no pending requests never
      // marks notifications read, and the badge keeps reappearing on reload.
      if (next) openTab(incoming.length ? "requests" : "activity");
      return next;
    });
  }

  async function handleAccept(c: Connection) {
    setBusyId(c.friendshipId);
    await acceptRequest(c.friendshipId);
    setBusyId(null);
    load();
  }

  async function handleDecline(c: Connection) {
    setBusyId(c.friendshipId);
    await removeFriendship(c.friendshipId);
    setBusyId(null);
    load();
  }

  const nothingNew = notifications.length === 0 && visibleActivity.length === 0;
  const withCount = (word: string, n: number) => (n > 0 ? `${word} ${n}` : word);
  const tabs = (
    <Segmented
      label="Notifications"
      role="pressed"
      options={[
        { value: "requests", label: withCount("Requests", incoming.length) },
        { value: "activity", label: withCount("Activity", unreadNotifs + newActivity) },
      ]}
      value={tab}
      onChange={openTab}
      className="flex-1"
    />
  );
  const clear = tab === "activity" && !nothingNew && (
    <button type="button" onClick={handleClear} className="btn-plain">
      Clear
    </button>
  );

  const requestRows = incoming.map((c) => (
    <li key={c.friendshipId} className={`list-row [--inset:4.25rem] ${phone ? "" : "px-2.5 py-1.5"}`}>
      <Link
        href={`/friends/${c.profile.username}`}
        onClick={close}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3"
      >
        <Avatar profile={c.profile} size={phone ? 40 : 32} />
        <span className="min-w-0">
          <span className="line-clamp-2 font-semibold [overflow-wrap:anywhere]">{c.profile.display_name}</span>
          <span className="type-footnote block">wants to be friends</span>
        </span>
      </Link>
      <button
        type="button"
        title="Accept"
        disabled={busyId === c.friendshipId}
        onClick={() => handleAccept(c)}
        className={`${ROW_BUTTON} px-3`}
      >
        <CheckIcon aria-hidden className="h-3.5 w-3.5 max-[359px]:hidden" /> Accept
      </button>
      <button
        type="button"
        title="Decline"
        aria-label="Decline"
        disabled={busyId === c.friendshipId}
        onClick={() => handleDecline(c)}
        className="btn-round -ml-1 h-8.5 w-8.5 after:absolute after:-inset-[5px] lg:h-7 lg:w-7"
      >
        <XIcon aria-hidden className="h-4! w-4!" />
      </button>
    </li>
  ));

  const activityRow = `list-row items-start ${phone ? "py-3 [--inset:3.75rem]" : "gap-2.5 px-2.5 py-2 [--inset:3.25rem]"}`;
  const commentRows = notifications.map((n) => (
    <button
      key={n.id}
      type="button"
      onClick={() => {
        setOpenItemId(n.item?.id ?? null);
        setOpen(false);
      }}
      className={activityRow}
    >
      <Avatar profile={n.actor} size={32} />
      <span className="min-w-0 flex-1">
        <span className="block text-subhead text-body lg:text-sm">
          <span className="font-semibold text-ink">{n.actor.display_name}</span> commented on your
          review of <span className="font-semibold text-ink">{n.item?.title ?? "an item"}</span>
        </span>
        <span className="type-footnote block">{timeAgo(n.created_at)}</span>
      </span>
      {!n.read_at && (
        <span role="img" aria-label="Unread" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-badge" />
      )}
    </button>
  ));
  const friendRows = visibleActivity.map((a) => {
    const { verb, showStars } = activityVerb(a.item);
    return (
      <Link key={a.item.id} href={`/friends/${a.profile.username}`} onClick={close} className={activityRow}>
        <Avatar profile={a.profile} size={32} />
        <span className="min-w-0 flex-1">
          <span className="block text-subhead text-body lg:text-sm">
            <span className="font-semibold text-ink">{a.profile.display_name}</span> {verb}{" "}
            <span className="font-semibold text-ink">{a.item.title}</span>
          </span>
          <span className="mt-0.5 flex items-center gap-2">
            {showStars && a.item.rating != null && <StarRating value={a.item.rating} size={11} />}
            <span className="type-footnote">
              {statusLabelFor(a.item.status, a.item.media_type)} · {timeAgo(a.item.updated_at)}
            </span>
          </span>
        </span>
      </Link>
    );
  });
  const friendsHeading = notifications.length > 0 && visibleActivity.length > 0 && <>Friends&apos; activity</>;
  // Groups on a sheet; straight on the glass in the panel.
  const Rows = phone ? ListGroup : PanelRows;
  const list =
    tab === "requests" ? (
      incoming.length === 0 ? (
        <Empty text="No friend requests right now." />
      ) : (
        <Rows as="ul">{requestRows}</Rows>
      )
    ) : nothingNew ? (
      <Empty
        text={friends.length ? "Nothing new yet." : "Add friends to see their activity here."}
      />
    ) : (
      <>
        {commentRows.length > 0 && <Rows>{commentRows}</Rows>}
        {friendRows.length > 0 && <Rows heading={friendsHeading || undefined}>{friendRows}</Rows>}
      </>
    );

  return (
    <div className="relative">
      <button
        type="button"
        title="Notifications"
        aria-label={badge > 0 ? `Notifications, ${badge} new` : "Notifications"}
        onClick={openPanel}
        aria-expanded={open}
        className={`btn-round ${align === "left" && !open ? "bg-transparent" : ""}`}
      >
        <BellIcon aria-hidden />
        {badge > 0 && (
          <span className="badge absolute right-0 top-0 lg:-right-px lg:-top-px">
            {badge > 9 ? "9+" : badge}
          </span>
        )}
      </button>

      {/* Out of the bar, whose stacking would put a sheet under the tab bar. */}
      {isClient &&
        createPortal(
          <Modal open={open && phone} onClose={close} sheet>
            <SheetBar title="Notifications" onClose={close} trailing={clear} />
            <div className="space-y-6 px-4 pb-8 pt-2">
              <div className="flex">{tabs}</div>
              {list}
            </div>
          </Modal>,
          document.body,
        )}

      {/* Backdrop lives outside AnimatePresence — a Fragment child can't be
          tracked for exit and gets stranded over the page. */}
      {open && !phone && <div className="fixed inset-0 z-40" onClick={close} />}
      <AnimatePresence>
        {open && !phone && (
          <motion.div
            key="notif-panel"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className={`absolute ${align === "left" ? "left-0 top-9" : "-right-[2.875rem] top-13"} z-50 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-menu bg-[var(--glass-menu)] shadow-[var(--glass-edge),var(--lift-float)] [backdrop-filter:var(--glass-blur)] forced-colors:border`}
          >
            <div className="flex items-center gap-3 px-2.5 py-2.5">
              {tabs}
              {clear}
            </div>
            <div className="max-h-[60vh] overflow-y-auto overscroll-contain pb-2">{list}</div>
          </motion.div>
        )}
      </AnimatePresence>

      <ReviewCommentsModal
        itemId={openItemId}
        onClose={() => {
          setOpenItemId(null);
          load();
        }}
      />
    </div>
  );
}

function PanelRows({
  heading,
  as,
  children,
}: {
  heading?: React.ReactNode;
  as?: "div" | "ul";
  children: React.ReactNode;
}) {
  return (
    <ListGroup
      as={as}
      heading={heading}
      className="[&>.list-group]:rounded-none [&>.list-group]:bg-transparent [&>div:first-child:not(.list-group)]:px-2.5 [&>div:first-child:not(.list-group)]:pt-3"
    >
      {children}
    </ListGroup>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="type-secondary px-4 py-8 text-center">{text}</p>;
}
