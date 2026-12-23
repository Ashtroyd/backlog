"use client";

import { useUnread } from "@/lib/nav-context";
import { SegmentedNav } from "./SegmentedNav";
import { PageHeader } from "./ui/PageHeader";

/** Large "Friends" title plus the People · Messages · Shared switcher. */
export function FriendsTabs({
  active,
}: {
  active: "people" | "messages" | "shared";
}) {
  const unread = useUnread();
  return (
    <PageHeader title="Friends">
      <div className="mt-3">
        <SegmentedNav
          id="friends"
          label="Friends sections"
          segments={[
            { href: "/friends", label: "People", active: active === "people" },
            {
              href: "/messages",
              label: "Messages",
              active: active === "messages",
              badge: unread,
            },
            { href: "/shared", label: "Shared", active: active === "shared" },
          ]}
        />
      </div>
    </PageHeader>
  );
}
