import type { Metadata } from "next";
import { VideoFeed } from "@/components/video-feed";

export const metadata: Metadata = {
  title: "Shorts",
  description: "Car videos from Kigali Car's Trade — YouTube, TikTok and Instagram clips of the cars on sale.",
  alternates: { canonical: "/videos" },
};

export default function VideosPage() {
  return <VideoFeed />;
}
