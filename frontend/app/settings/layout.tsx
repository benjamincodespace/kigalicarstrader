import type { Metadata } from "next";
import { SITE_NAME, absoluteUrl } from "@/lib/seo";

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
    title: "Settings — Language, Currency and New Car Alerts",
    description:
      "Pick your language, default currency and new-car notifications on Kigali Car's Trade.",
  },
};

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
