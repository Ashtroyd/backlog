/** Progress towards something. Neutral, because you can't tap it. */
export function ProgressBar({
  value,
  max = 100,
  label,
  mark,
  done = false,
  size = 4,
  className = "",
}: {
  value: number;
  max?: number;
  /** Say what it measures. Leave out only when the same numbers are beside it as text. */
  label?: string;
  /** Where you'd be at an even pace, on the same scale. */
  mark?: number;
  done?: boolean;
  size?: 4 | 6;
  className?: string;
}) {
  const pct = (n: number) => `${max > 0 ? Math.min(100, Math.max(0, (n / max) * 100)) : 0}%`;
  return (
    <div
      {...(label
        ? { role: "progressbar", "aria-label": label, "aria-valuemin": 0, "aria-valuemax": max, "aria-valuenow": Math.min(value, max) }
        : { "aria-hidden": true })}
      className={`relative rounded-full bg-fill-strong forced-colors:border ${className}`}
      style={{ height: size }}
    >
      <div
        className={`h-full rounded-full forced-colors:bg-[Highlight] ${done ? "bg-done" : "bg-bar-strong"}`}
        style={{ width: pct(value) }}
      />
      {mark !== undefined && (
        <span className="absolute -inset-y-1 border-l-[1.5px] border-dashed border-label-2" style={{ left: pct(mark) }} />
      )}
    </div>
  );
}

/** Nothing here yet: what will be here, and the one action that fills it. */
export function EmptyState({
  title,
  children,
  action,
  as: Heading = "h2",
  className = "",
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  as?: "h1" | "h2" | "h3" | "p";
  className?: string;
}) {
  return (
    <div className={`flex flex-col items-center px-4 py-16 text-center ${className}`}>
      <Heading className="type-heading text-balance text-ink">{title}</Heading>
      {children && <div className="type-secondary mt-1.5 max-w-sm text-pretty">{children}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** A plain group with a message; `kind="error"` adds a red mark and announces it. */
export function Notice({
  kind = "info",
  children,
  action,
  className = "",
}: {
  kind?: "info" | "error";
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role={kind === "error" ? "alert" : undefined}
      className={`type-body flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-group bg-group px-4 py-3 text-body ${className}`}
    >
      {kind === "error" && (
        <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-danger-fill text-footnote font-bold leading-none text-white">
          !
        </span>
      )}
      <div className="min-w-0 flex-1 basis-48">{children}</div>
      {action}
    </div>
  );
}
