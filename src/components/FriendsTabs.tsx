"use client";

import { useUnread } from "@/lib/nav-context";
import { SegmentedNav } from "./SegmentedNav";
import { PageHeader, useIsDesktop } from "./ui/PageHeader";

/**
 * Large "Friends" title plus the People · Messages · Shared switcher: under
 * the title on phones, on its line on desktop.
 */
export function FriendsTabs({
  active,
  actions,
}: {
  active: "people" | "messages" | "shared";
  /** This page's own buttons, as in PageHeader. */
  actions?: React.ReactNode;
}) {
  const unread = useUnread();
  const desktop = useIsDesktop();
  const tabs = (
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
  );
  return (
    <PageHeader title="Friends" actions={actions} toolbar={<div className="w-85">{tabs}</div>}>
      {!desktop && <div className="mt-3">{tabs}</div>}
    </PageHeader>
  );
}
