/**
 * For the page's outermost element: on phones the title drops below the bar's
 * buttons when very large text leaves no room beside them, instead of
 * breaking mid-word. The empty box after it stands in for those buttons.
 */
export const TITLE_DROPS = [
  "max-lg:[&>.page-header>div]:flex-wrap-reverse",
  "max-lg:[&>.page-header>div]:after:h-10 max-lg:[&>.page-header>div]:after:w-(--bar-trailing,6rem) max-lg:[&>.page-header>div]:after:shrink-0 max-lg:[&>.page-header>div]:after:content-['']",
  "max-lg:[&>.page-header_h1]:pr-0!",
].join(" ");

/** For a SectionHeading: its button drops below when the longest word needs the line. */
export const TRAILING_DROPS = "flex-wrap [&>h2]:flex-[1_1_min-content]";
