import type { Metadata } from "next";
import Link from "next/link";
import { readUnsubscribeToken, type EmailKind } from "@/lib/server/email-tokens";
import { emailSigningSecret } from "@/lib/server/mail";

export const metadata: Metadata = { title: "Email preferences", robots: { index: false } };

const LABEL: Record<EmailKind, string> = { year_recap: "year-in-review emails", weekly_digest: "the weekly digest" };

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const done = typeof params.done === "string" && params.done in LABEL ? (params.done as EmailKind) : null;
  const token = typeof params.t === "string" ? params.t : "";
  const parsed = done ? null : readUnsubscribeToken(token, emailSigningSecret());

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-12">
      <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Email preferences</h1>
      {done ? (
        <p role="status" className="mt-3 text-base text-body">
          Done. You won&apos;t get {LABEL[done]} any more. You can turn them back on in Backlog under Account → Email.
        </p>
      ) : parsed ? (
        <form method="post" action="/api/email/unsubscribe" className="mt-3 space-y-4">
          <p className="text-base text-body">Stop sending {LABEL[parsed.kind]} to this address?</p>
          <input type="hidden" name="t" value={token} />
          <input type="hidden" name="from" value="page" />
          <button type="submit" className="min-h-11 w-full rounded-full bg-accent-fill px-4 text-subhead font-semibold text-white hover:bg-accent-fill-hover">
            Stop {LABEL[parsed.kind]}
          </button>
        </form>
      ) : (
        <p className="mt-3 text-base text-body">
          This link isn&apos;t valid any more. You can change which emails you get in Backlog under Account → Email.
        </p>
      )}
      <Link href="/" className="mt-6 inline-flex min-h-11 items-center text-subhead font-medium text-accent">Open Backlog</Link>
    </main>
  );
}
