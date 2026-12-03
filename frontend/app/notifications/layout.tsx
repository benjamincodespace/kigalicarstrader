import type { Metadata } from "next";
import { privatePageMetadata } from "@/lib/seo";

export const metadata: Metadata = privatePageMetadata({
  title: "Notifications",
  description: "Activity on your listings, saved searches and messages.",
  path: "/notifications",
});

export default function NotificationsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
