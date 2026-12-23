"use client";

import { useEffect, useRef } from "react";
import { SheetDragArea } from "../Modal";
import { XIcon } from "../icons";

/**
 * The top of a sheet: close at the left, title in the middle, page buttons at
 * the right. Stays put while the sheet scrolls and drags the sheet on phones.
 * Put it first inside <Modal>. `floating` is for a sheet that opens on a
 * poster: only the buttons show until the sheet's own title has scrolled off,
 * then the bar fades in with that title, small.
 */
export function SheetBar({
  title,
  onClose,
  closeLabel = "Close",
  closeDisabled,
  trailing,
  floating = false,
}: {
  title?: React.ReactNode;
  onClose: () => void;
  /** Keep the name the sheet's button has always had ("Done", "Close Steam"). */
  closeLabel?: string;
  closeDisabled?: boolean;
  trailing?: React.ReactNode;
  floating?: boolean;
}) {
  const titleRef = useRef<HTMLSpanElement>(null);

  // Written straight to the elements, as in Nav, so scrolling never re-renders.
  useEffect(() => {
    const small = titleRef.current;
    const bar = small?.closest<HTMLElement>(".sheet-bar");
    const dialog = small?.closest<HTMLElement>('[role="dialog"]');
    if (!floating || !small || !bar || !dialog) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const heading = dialog.querySelector<HTMLElement>("h1, h2");
      const gone =
        heading !== null && heading.getBoundingClientRect().bottom < small.getBoundingClientRect().bottom;
      if (gone) small.firstElementChild!.textContent = heading.textContent;
      bar.toggleAttribute("data-compact", gone);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(update);
    };
    dialog.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      dialog.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [floating]);

  return (
    <SheetDragArea className="sheet-bar" data-floating={floating ? "" : undefined}>
      <div className="flex">
        <button type="button" onClick={onClose} disabled={closeDisabled} aria-label={closeLabel} className="btn-round">
          <XIcon aria-hidden />
        </button>
      </div>
      {title ? (
        <h2 className="truncate text-center text-[1.0625rem] font-semibold leading-snug text-ink">{title}</h2>
      ) : (
        <span ref={titleRef} aria-hidden className="sheet-bar-title min-w-0">
          <span className="truncate text-[1.0625rem] font-semibold leading-snug text-ink" />
        </span>
      )}
      <div className="flex items-center justify-end gap-2">{trailing}</div>
    </SheetDragArea>
  );
}
