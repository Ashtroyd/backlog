"use client";

import { SheetDragArea } from "./Modal";
import { SearchField } from "./ui/Controls";
import { CoverImage } from "./CoverImage";
import { CheckIcon, PlusIcon, SpinnerIcon, XIcon } from "./icons";

/**
 * The top of a sheet you search in: close at the left, then the field, filling
 * the bar. Same behaviour as SheetBar. `name` is read out as the sheet's title.
 */
export function SearchSheetBar({
  name,
  onClose,
  closeLabel = "Close",
  searching = false,
  trailing,
  showClose = true,
  fieldClassName = "",
  ...field
}: {
  name: string;
  onClose: () => void;
  closeLabel?: string;
  searching?: boolean;
  trailing?: React.ReactNode;
  showClose?: boolean;
  fieldClassName?: string;
} & Omit<React.ComponentProps<typeof SearchField>, "className">) {
  return (
    <SheetDragArea className="sheet-bar flex! pb-3!">
      <h2 className="sr-only">{name}</h2>
      {showClose && (
        <button type="button" onClick={onClose} aria-label={closeLabel} className="btn-round">
          <XIcon aria-hidden />
        </button>
      )}
      {/* Dragging in the field selects text; it doesn't move the sheet. */}
      <div className="relative min-w-0 flex-1" onPointerDown={(e) => e.stopPropagation()}>
        <SearchField {...field} className={`[&>input]:text-ellipsis [&>input]:pr-6 ${fieldClassName}`} />
        {searching && (
          <SpinnerIcon
            aria-hidden
            className="pointer-events-none absolute right-9 top-1/2 -mt-2 h-4 w-4 animate-spin text-muted"
          />
        )}
      </div>
      {trailing}
    </SheetDragArea>
  );
}

/** Something found in a search, with its Add button. A `<li>` for a list-group. */
export function ResultRow({
  coverUrl,
  title,
  detail,
  added,
  adding,
  onAdd,
}: {
  coverUrl: string | null;
  title: string;
  detail: string;
  added: boolean;
  adding: boolean;
  onAdd: () => void;
}) {
  return (
    <li className="list-row list-row-poster">
      <span className="relative h-15 w-10 shrink-0 overflow-hidden rounded-thumb shadow-poster">
        <CoverImage src={coverUrl} title={title} sizes="40px" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-semibold">{title}</p>
        <p className="type-secondary truncate">{detail}</p>
      </div>
      {added ? (
        <button
          type="button"
          disabled
          className="flex shrink-0 items-center gap-1 text-footnote font-semibold text-done"
        >
          <CheckIcon aria-hidden className="h-3.5 w-3.5" /> Added
        </button>
      ) : (
        <button type="button" onClick={onAdd} disabled={adding} className={`${ROW_BUTTON} min-w-18`}>
          {adding ? (
            <SpinnerIcon className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <>
              <PlusIcon aria-hidden className="h-3.5 w-3.5" /> Add
            </>
          )}
        </button>
      )}
    </li>
  );
}

/** Grey capsule at the end of a row: 34 px high in a 44 px tap area. */
export const ROW_BUTTON =
  "btn min-h-8.5 gap-1 px-3.5 text-footnote after:absolute after:inset-x-0 after:-inset-y-[5px] lg:min-h-7";

/** Three grey rows, the size of what is on its way. */
export function ResultRowsLoading() {
  return (
    <div aria-hidden className="list-group">
      {[0, 1, 2].map((i) => (
        <div key={i} className="list-row list-row-poster motion-safe:animate-pulse">
          <span className="h-15 w-10 shrink-0 rounded-thumb bg-fill" />
          <span className="flex-1">
            <span className="block h-4 w-2/3 rounded bg-fill" />
            <span className="mt-2 block h-3.5 w-1/3 rounded bg-fill" />
          </span>
        </div>
      ))}
    </div>
  );
}
