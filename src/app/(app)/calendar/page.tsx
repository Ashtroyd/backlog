import type { Metadata } from "next";
import { ReleaseCalendar } from "@/components/ReleaseCalendar";

export const metadata: Metadata = { title: "Calendar · Backlog" };

export default function CalendarPage() {
  return <ReleaseCalendar />;
}
