import type { Metadata } from "next";
import { AdminAnnouncements } from "@/components/admin-announcements";
import { privatePageMetadata } from "@/lib/seo";

export const metadata: Metadata = privatePageMetadata({
  title: "Announcements",
  description: "Posts the administrator publishes on the home page. Not public.",
  path: "/admin/announcements",
});

export default function AdminAnnouncementsPage() {
  return <AdminAnnouncements />;
}
