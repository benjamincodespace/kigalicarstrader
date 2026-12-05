import type { Metadata } from "next";
import { AdminStoryMusic } from "@/components/admin-story-music";
import { privatePageMetadata } from "@/lib/seo";

export const metadata: Metadata = privatePageMetadata({
  title: "Story music",
  description: "Music links for the photo story. Not public.",
  path: "/admin/music",
});

export default function AdminMusicPage() {
  return <AdminStoryMusic />;
}
