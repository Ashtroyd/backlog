"use client";

import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useDragControls,
  useReducedMotion,
  type DragControls,
} from "motion/react";

/** Lets sheet content (e.g. a hero header) start the swipe-to-dismiss drag. */
const SheetDragContext = createContext<DragControls | null>(null);

/**
 * Wraps sheet content that should also drag the sheet down (a hero header,
 * say). Must render *inside* <Modal> to see its drag controls; outside a
 * phone sheet it's a plain div.
 */
export function SheetDragArea({
  children,
  ...rest
}: {
  className?: string;
  children: React.ReactNode;
  "data-floating"?: string;
}) {
  const controls = useContext(SheetDragContext);
  return (
    <div
      {...rest}
      onPointerDown={controls ? (e) => controls.start(e) : undefined}
      style={controls ? { touchAction: "none" } : undefined}
    >
      {children}
    </div>
  );
}

/** Phones get bottom sheets; the breakpoint matches Tailwind's `sm`. */
function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("not all and (min-width: 40rem)");
    const update = () => setPhone(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return phone;
}

const WIDTHS = {
  small: "max-w-sm",
  regular: "max-w-xl",
  wide: "max-w-2xl",
  large: "max-w-[55rem]",
};

/** Marks a sheet's scroll area once it has moved, for <SheetBar>'s glass. */
function markScrolled(e: React.UIEvent<HTMLElement>) {
  if (e.target === e.currentTarget)
    e.currentTarget.toggleAttribute("data-scrolled", e.currentTarget.scrollTop > 6);
}

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Open dialogs, the topmost last. Only that one answers the keyboard, so
    Escape in the log sheet can't also close the title sheet behind it. */
type OpenDialog = { onKey: (e: KeyboardEvent) => void; panel: React.RefObject<HTMLElement | null> };
const openDialogs: OpenDialog[] = [];
const onDialogKey = (e: KeyboardEvent) => openDialogs.at(-1)?.onKey(e);

/** After a dialog closes: focus its opener, or the sheet beneath when the
    opener has gone (a menu item, say) or sits behind that sheet. */
function restoreFocus(opener: HTMLElement | null) {
  const beneath = openDialogs.at(-1)?.panel.current;
  if (!beneath || (opener && beneath.contains(opener))) opener?.focus?.();
  else if (!beneath.contains(document.activeElement)) beneath.focus({ preventScroll: true });
}

/**
 * Shared animated dialog: dimmed page, neutral panel, Esc / click-away to
 * close. With `sheet`, phones get an iOS page sheet instead — it rises from
 * the bottom with a grabber and closes on a downward swipe. Start the content
 * with <SheetBar>, which holds the close button.
 *
 * The panel scrolls inside itself. `size`: "small" for a question, "regular",
 * "wide", or "large" (880 px, for a title's own sheet).
 */
export function Modal({
  open,
  onClose,
  children,
  wide = false,
  size = wide ? "wide" : "regular",
  sheet = false,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** Same as `size="wide"`. */
  wide?: boolean;
  size?: keyof typeof WIDTHS;
  sheet?: boolean;
}) {
  const isPhone = useIsPhone();
  const still = useReducedMotion();
  const asSheet = sheet && isPhone;
  const dragControls = useDragControls();
  const panelRef = useRef<HTMLDivElement>(null);
  const generatedId = useId();
  const [labelledBy, setLabelledBy] = useState<string | undefined>(undefined);

  // Capture whatever's focused on the exact closed→open transition, during
  // render — not in an effect. A consumer's autoFocus (e.g. AddModal's
  // search input) applies during commit, before any passive effect of ours
  // would run, so by the time an effect checked document.activeElement it
  // was already the wrong element. (Starts "closed" so a dialog mounted
  // open captures too.)
  const [wasOpen, setWasOpen] = useState(false);
  const [returnFocus, setReturnFocus] = useState<HTMLElement | null>(null);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && typeof document !== "undefined") {
      setReturnFocus(document.activeElement as HTMLElement | null);
    }
  }

  // The latest onClose, without giving up this dialog's place in the stack.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close.current();
        return;
      }
      // Focus trap: keep Tab cycling within the dialog instead of escaping
      // into the page behind it.
      if (e.key === "Tab") {
        const panel = panelRef.current;
        if (!panel) return;
        const focusables = panel.querySelectorAll<HTMLElement>(FOCUSABLE);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    const entry: OpenDialog = { onKey, panel: panelRef };
    if (openDialogs.push(entry) === 1) {
      document.addEventListener("keydown", onDialogKey);
      document.body.style.overflow = "hidden";
    }
    return () => {
      openDialogs.splice(openDialogs.indexOf(entry), 1);
      if (openDialogs.length) return;
      document.removeEventListener("keydown", onDialogKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  // Move focus into the dialog on open (unless a consumer's autoFocus
  // already landed it there). `asSheet` matters: on phones the desktop panel
  // mounts first and is swapped for the sheet, which drops focus and label.
  const shownPanel = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    shownPanel.current = panel;
    if (panel && !panel.contains(document.activeElement)) {
      // Sheets land focus on the sheet itself (announced as the dialog, no
      // focus ring on a button the user didn't choose); Tab moves inward.
      const firstFocusable = sheet
        ? null
        : panel.querySelector<HTMLElement>(FOCUSABLE);
      (firstFocusable ?? panel).focus({ preventScroll: true });
    }
  }, [open, sheet, asSheet]);

  // Restore focus to whatever triggered the dialog once it closes,
  // including when the parent simply stops rendering it while open: then the
  // panel has left the page and taken focus with it.
  useEffect(() => {
    if (!open) {
      if (returnFocus) restoreFocus(returnFocus);
      return;
    }
    return () => {
      const lost = !document.activeElement || document.activeElement === document.body;
      if (lost && !shownPanel.current?.isConnected) restoreFocus(returnFocus);
    };
  }, [open, returnFocus]);

  // Label the dialog with whatever heading the content renders, so a screen
  // reader announces more than just "dialog".
  useEffect(() => {
    if (!open) return;
    const heading = panelRef.current?.querySelector<HTMLElement>("h1, h2");
    if (!heading) return;
    if (!heading.id) heading.id = generatedId;
    setLabelledBy(heading.id);
  }, [open, asSheet, generatedId]);

  if (asSheet) {
    return (
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50">
            <motion.div
              className="absolute inset-0 bg-scrim"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              onClick={onClose}
            />
            <motion.div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={labelledBy}
              tabIndex={-1}
              drag="y"
              dragControls={dragControls}
              dragListener={false}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.9 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 120 || info.velocity.y > 600) onClose();
              }}
              className="on-sheet absolute inset-x-0 bottom-0 flex h-[calc(100dvh-max(2.75rem,env(safe-area-inset-top)))] flex-col overflow-hidden rounded-t-sheet bg-sheet focus:outline-none forced-colors:border"
              // Slides up and back down; under reduced motion it fades.
              initial={still ? { opacity: 0 } : { y: "100%" }}
              animate={still ? { opacity: 1 } : { y: 0 }}
              exit={still ? { opacity: 0 } : { y: "100%" }}
              transition={{ type: "spring", duration: 0.45, bounce: 0 }}
            >
              {/* Grabber: a bigger invisible strip makes it easy to catch. */}
              <div
                onPointerDown={(e) => dragControls.start(e)}
                style={{ touchAction: "none" }}
                className="absolute inset-x-0 top-0 z-20 mx-auto flex h-6 w-40 justify-center pt-1.5"
              >
                <span className="h-[5px] w-9 rounded-full bg-bar" />
              </div>
              <div
                onScroll={markScrolled}
                className="flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]"
              >
                <SheetDragContext.Provider value={dragControls}>
                  {children}
                </SheetDragContext.Provider>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    );
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <motion.div
            className="absolute inset-0 bg-scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />
          {/*
            The scroll area is sized to the *dynamic* viewport (h-[100dvh]).
            `inset-0` alone resolves to the large viewport on mobile Safari, so
            tall dialogs looked like they fit while their footer hid behind the
            browser chrome — and the browser saw nothing to scroll. `inset-0`
            stays as the fallback for engines without dvh support.

            It also owns pointer events: with `pointer-events: none` a drag that
            didn't start exactly on the card scrolled nothing. Clicks that land
            on the padding (not the card) still dismiss the dialog.
          */}
          <div
            onClick={onClose}
            className="absolute inset-0 h-[100dvh] overflow-y-auto overscroll-contain"
          >
            <div className={`flex min-h-full justify-center px-6 py-10 ${size === "small" ? "items-center" : "items-start"}`}>
              <motion.div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={labelledBy}
                tabIndex={-1}
                onClick={(e) => e.stopPropagation()}
                onScroll={markScrolled}
                className={`on-sheet w-full ${WIDTHS[size]} max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain rounded-panel bg-sheet shadow-panel focus:outline-none forced-colors:border`}
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
              >
                {children}
              </motion.div>
            </div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
}
