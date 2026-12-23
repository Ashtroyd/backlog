import { CheckIcon } from "./icons";

/** The round tick for choosing several things, as in Photos and Mail. */
export function Tick({ on, onArt = false }: { on: boolean; onArt?: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex h-[1.375rem] w-[1.375rem] shrink-0 items-center justify-center rounded-full ${
        on
          ? `bg-accent-fill text-white ${onArt ? "ring-[1.5px] ring-white" : ""}`
          : onArt
            ? "bg-black/40 ring-[1.5px] ring-white"
            : "border-[1.5px] border-label-2"
      } forced-colors:border`}
    >
      {on && <CheckIcon className="h-3 w-3" strokeWidth={3} />}
    </span>
  );
}
