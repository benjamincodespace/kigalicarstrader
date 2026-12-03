import type { Metadata } from "next";
import { privatePageMetadata } from "@/lib/seo";

export const metadata: Metadata = privatePageMetadata({
  title: "Account",
  description: "Your Kigali Car's Trade profile, listings and settings.",
  path: "/account",
});

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return children;
}
