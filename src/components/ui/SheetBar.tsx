"use client";

import { SheetDragArea } from "../Modal";
import { XIcon } from "../icons";

/**
 * The top of a sheet: close at the left, title in the middle, page buttons at
 * the right. Stays put while the sheet scrolls and drags the sheet on phones.
 * Put it first inside <Modal>. `floating` leaves out the bar itself, for a
 * sheet that opens on a poster.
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
        <span />
      )}
      <div className="flex items-center justify-end gap-2">{trailing}</div>
    </SheetDragArea>
  );
}
