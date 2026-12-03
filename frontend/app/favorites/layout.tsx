import type { Metadata } from "next";
import { privatePageMetadata } from "@/lib/seo";

export const metadata: Metadata = privatePageMetadata({
  title: "Saved Cars",
  description: "The cars you saved on this device and, when signed in, on your account.",
  path: "/favorites",
});

export default function FavoritesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
