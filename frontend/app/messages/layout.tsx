import type { Metadata } from "next";
import { SITE_IMAGE, SITE_LOCALE, SITE_NAME, absoluteUrl } from "@/lib/seo";

const TITLE = "Messages & Social Channels";
const DESCRIPTION =
  "Reach Kigali Car's Trade on WhatsApp, Instagram, TikTok, Facebook, X or Telegram for car listings, prices in RWF and buying advice in Rwanda.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: [
    "Kigali Car's Trade WhatsApp",
    "car dealer Instagram Kigali",
    "car marketplace TikTok Rwanda",
    "contact Kigali Car's Trade",
  ],
  alternates: { canonical: "/messages" },
  openGraph: {
    type: "website",
    url: absoluteUrl("/messages"),
    siteName: SITE_NAME,
    locale: SITE_LOCALE,
    title: TITLE,
    description: DESCRIPTION,
    images: [
      {
        url: absoluteUrl(SITE_IMAGE),
        width: 1600,
        height: 912,
        alt: "Contact Kigali Car's Trade on social media",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: [absoluteUrl(SITE_IMAGE)],
  },
};

export default function MessagesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
