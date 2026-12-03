import type { Metadata } from "next";
import { SITE_IMAGE, SITE_LOCALE, SITE_NAME, absoluteUrl } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Settings — Language, Currency and New Car Alerts",
  description: `Choose the website language (English, Kinyarwanda, French or Kiswahili), your default currency and whether ${SITE_NAME} notifies you when new cars are listed in Rwanda.`,
  keywords: [
    "Kigali Car's Trade settings",
    "car website language Kinyarwanda",
    "change currency RWF USD EUR",
    "new car alerts Rwanda",
  ],
  alternates: { canonical: "/settings" },
  openGraph: {
    type: "website",
    url: absoluteUrl("/settings"),
    siteName: SITE_NAME,
    locale: SITE_LOCALE,
    title: "Settings — Language, Currency and New Car Alerts",
    description:
      "Pick your language, default currency and new-car notifications on Kigali Car's Trade.",
    images: [
      { url: absoluteUrl(SITE_IMAGE), width: 1600, height: 912, alt: "Kigali Car's Trade settings" },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Settings — Kigali Car's Trade",
    description: "Choose your language, currency and new-car alerts.",
    images: [absoluteUrl(SITE_IMAGE)],
  },
};

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
