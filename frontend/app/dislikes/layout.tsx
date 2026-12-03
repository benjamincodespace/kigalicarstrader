import type { Metadata } from "next";
import { privatePageMetadata } from "@/lib/seo";

export const metadata: Metadata = privatePageMetadata({
  title: "Hidden Cars",
  description: "Cars you asked Kigali Car's Trade not to show again.",
  path: "/dislikes",
});

export default function DislikesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
