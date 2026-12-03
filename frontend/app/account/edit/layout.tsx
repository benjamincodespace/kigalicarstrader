import type { Metadata } from "next";
import { privatePageMetadata } from "@/lib/seo";

export const metadata: Metadata = privatePageMetadata({
  title: "Edit Profile",
  description: "Update your Kigali Car's Trade profile photo, name and phone number.",
  path: "/account/edit",
});

export default function AccountEditLayout({ children }: { children: React.ReactNode }) {
  return children;
}
