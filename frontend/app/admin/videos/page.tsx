import type { Metadata } from "next";
import { AdminVideos } from "@/components/admin-videos";
import { privatePageMetadata } from "@/lib/seo";

export const metadata: Metadata = privatePageMetadata({
  title: "Videos",
  description: "Video links kept by Kigali Car's Trade. Not public.",
  path: "/admin/videos",
});

export default function AdminVideosPage() {
  return <AdminVideos />;
}
