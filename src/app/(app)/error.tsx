"use client";

import { useEffect } from "react";
import Link from "next/link";
import { reportClientCrash } from "@/lib/crash-reporting";

/** Catches rendering errors anywhere under the authenticated app (sections,
 * friends, messages, profile) instead of taking down the whole page. */
export default function AppError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    reportClientCrash(error);
  }, [error]);

  return (
    <div className="flex flex-col items-center py-24 text-center">
      <h2 className="type-heading text-ink">
        Something went wrong
      </h2>
      <p className="type-secondary mt-1.5 max-w-sm">
        This page hit a snag. Try again, or head back home.
      </p>
      <div className="mt-5 flex items-center gap-2">
        <button
          type="button"
          onClick={() => unstable_retry()}
          className="btn btn-prominent"
        >
          Try again
        </button>
        <Link
          href="/"
          className="btn"
        >
          Go home
        </Link>
      </div>
    </div>
  );
}
