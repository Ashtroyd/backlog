"use client";

import { themeScript } from "@/lib/theme-script";
import { useEffect, useLayoutEffect } from "react";
import { reportClientCrash } from "@/lib/crash-reporting";
import "./globals.css";


/**
 * Last-resort boundary for errors the (app) segment's own error.tsx can't
 * reach — e.g. AppShell itself throwing during auth/session setup, since
 * error.js never wraps the layout.js of its own segment. Replaces the root
 * layout entirely when active, so it needs its own html and body.
 */
export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => reportClientCrash(error), [error]);
  // layout.tsx marks Apple devices for the system font; this page replaces it,
  // and a script tag drawn in the browser never runs.
  useLayoutEffect(() => {
    if (/Mac|iPhone|iPad|iPod/.test(navigator.platform)) document.documentElement.setAttribute("data-apple", "");
  }, []);
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className="h-full"
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        <div className="flex min-h-full flex-col items-center justify-center px-4 text-center">
          <h1 className="type-title text-ink">
            Something went wrong
          </h1>
          <p className="type-secondary mt-1.5 max-w-sm">
            Backlog hit a snag loading. Reloading usually fixes it.
          </p>
          <button
            type="button"
            onClick={() => unstable_retry()}
            className="btn btn-prominent mt-5"
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
