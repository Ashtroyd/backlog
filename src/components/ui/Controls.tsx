"use client";

import { useId, useRef } from "react";
import { motion } from "motion/react";
import { ChevronUpDownIcon, SearchIcon, XIcon } from "../icons";

/**
 * Segmented control for 2–5 choices, text only. `role="radio"` (default) is
 * for a setting; `role="pressed"` keeps plain toggle buttons where tests or
 * people already know them as buttons. For links between pages: SegmentedNav.
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  role = "radio",
  className = "",
}: {
  label: string;
  options: readonly { value: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  role?: "radio" | "pressed";
  className?: string;
}) {
  const id = useId();
  return (
    <div role={role === "radio" ? "radiogroup" : "group"} aria-label={label} className={`seg ${className}`}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            {...(role === "radio" ? { role: "radio", "aria-checked": on } : { "aria-pressed": on })}
            onClick={() => onChange(o.value)}
            className="seg-item"
          >
            {on && <SegmentThumb id={id} />}
            <span className="relative truncate">
              {o.label}
              {o.count !== undefined && <span className="font-normal tabular-nums text-muted"> {o.count}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function SegmentThumb({ id }: { id: string }) {
  return (
    <motion.span
      layoutId={`segment-thumb-${id}`}
      className="seg-thumb"
      style={{ borderRadius: 8 }}
      transition={{ type: "spring", duration: 0.35, bounce: 0 }}
    />
  );
}

/** Words with counts; only the chosen one has a shape behind it. */
export function WordFilter<T extends string>({
  label,
  options,
  value,
  onChange,
  className = "",
}: {
  label: string;
  options: readonly { value: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`word-filter ${className}`}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          <span>
            {o.label}
            {o.count !== undefined && (
              <span className={`font-normal tabular-nums ${o.value === value ? "" : "text-muted"}`}>{o.count}</span>
            )}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Search field with a magnifier and a clear button. Takes any input props. */
export function SearchField({
  value,
  onValueChange,
  className = "",
  ...input
}: {
  value: string;
  onValueChange: (v: string) => void;
  className?: string;
} & Omit<React.ComponentProps<"input">, "value" | "onChange" | "className">) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className={`field ${className}`}>
      <SearchIcon aria-hidden />
      <input
        ref={ref}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        {...input}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onValueChange("");
            ref.current?.focus();
          }}
          className="relative flex h-[1.125rem] w-[1.125rem] shrink-0 items-center justify-center rounded-full bg-label-2 text-page after:absolute after:-inset-3"
        >
          <XIcon aria-hidden className="h-3 w-3" strokeWidth={3} />
        </button>
      )}
    </div>
  );
}

/** A native select drawn as orange words with chevrons, for the end of a row. */
export function PullDown({ className = "", ...select }: React.ComponentProps<"select">) {
  return (
    <span className={`pulldown ${className}`}>
      <select {...select} />
      <ChevronUpDownIcon aria-hidden />
    </span>
  );
}
