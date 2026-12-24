import Link from "next/link";
import { ChevronRightIcon } from "../icons";

/**
 * A white group of rows on the grey page (or sheet), with an optional small
 * heading and footnote. Never put one inside another.
 */
export function ListGroup({
  heading,
  trailing,
  footnote,
  label,
  as: Tag = "div",
  className = "",
  children,
}: {
  /** Small heading, for groups in a sheet. On a page use SectionHeading above. */
  heading?: React.ReactNode;
  /** Quiet text or a `btn-plain` at the end of the heading's line. */
  trailing?: React.ReactNode;
  footnote?: React.ReactNode;
  /** Names the group for screen readers when there is no heading. */
  label?: string;
  as?: "div" | "ul";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={className} aria-label={label}>
      {(heading || trailing) && (
        <div className="type-footnote flex items-baseline justify-between gap-3 px-4 pb-2">
          <h3 className="flex items-center gap-1.5 font-semibold">{heading}</h3>
          {trailing && <span>{trailing}</span>}
        </div>
      )}
      <Tag className="list-group">{children}</Tag>
      {footnote && <div className="type-footnote px-4 pt-2">{footnote}</div>}
    </section>
  );
}

/**
 * One row: icon or poster, title and detail, then a value or control.
 * With `href` or `onClick` the whole row is a link or button; `opens` adds the
 * chevron. Without either, put the control (`value-field`, `switch`,
 * PullDown) in `trailing`; pass `htmlFor` to make the row its label.
 */
export function ListRow({
  icon,
  poster,
  title,
  detail,
  trailing,
  wrap = false,
  opens = false,
  href,
  onClick,
  htmlFor,
  disabled,
  ariaLabel,
  className = "",
}: {
  icon?: React.ReactNode;
  /** A 40 × 60 cover. */
  poster?: React.ReactNode;
  title: React.ReactNode;
  detail?: React.ReactNode;
  trailing?: React.ReactNode;
  /** Lets `trailing` drop under the title when they don't fit, as at very large text. */
  wrap?: boolean;
  opens?: boolean;
  href?: string;
  onClick?: () => void;
  htmlFor?: string;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  const cls = `list-row ${icon ? "list-row-icon" : ""} ${poster ? "list-row-poster" : ""} ${className}`;
  const words = (
    <>
      <span className={wrap ? "min-w-0 flex-[1_1_5rem]" : "min-w-0 flex-1"}>
        <span className={detail ? "block truncate font-semibold" : "block"}>{title}</span>
        {detail && <span className="type-secondary block">{detail}</span>}
      </span>
      {trailing && <span className="flex min-w-0 shrink-0 items-center gap-2">{trailing}</span>}
    </>
  );
  const inner = (
    <>
      {icon && (
        <span aria-hidden className="flex w-[1.375rem] shrink-0 justify-center text-accent-icon [&>svg]:h-[1.375rem] [&>svg]:w-[1.375rem] lg:w-5 lg:[&>svg]:h-5 lg:[&>svg]:w-5">
          {icon}
        </span>
      )}
      {poster && (
        <span className="relative h-15 w-10 shrink-0 overflow-hidden rounded-thumb bg-fill shadow-poster">
          {poster}
        </span>
      )}
      {wrap ? <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">{words}</span> : words}
      {opens && <ChevronRightIcon aria-hidden className="-mr-1 h-4 w-4 shrink-0 text-muted/75" />}
    </>
  );
  if (href)
    return (
      <Link href={href} onClick={onClick} aria-label={ariaLabel} className={cls}>
        {inner}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} disabled={disabled} aria-label={ariaLabel} className={`${cls} disabled:opacity-40`}>
        {inner}
      </button>
    );
  if (htmlFor)
    return (
      <label htmlFor={htmlFor} className={cls}>
        {inner}
      </label>
    );
  return <div className={cls}>{inner}</div>;
}

/** A page section's heading, with an optional `btn-plain` at the end of its line. */
export function SectionHeading({
  children,
  trailing,
  id,
  className = "",
}: {
  children: React.ReactNode;
  trailing?: React.ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <div className={`mb-3 flex items-baseline justify-between gap-3 ${className}`}>
      <h2 id={id} className="type-heading min-w-0 text-ink">
        {children}
      </h2>
      {trailing && <div className="flex shrink-0 items-baseline gap-4">{trailing}</div>}
    </div>
  );
}
