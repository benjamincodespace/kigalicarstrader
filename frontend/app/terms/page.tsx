import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ScrollText } from "lucide-react";
import { DEFAULT_SITE_CONTACT, SITE_NAME } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Terms of service",
  description:
    "The terms that apply when you browse, buy or sell a car through Kigali Car's Trade in Kigali, Rwanda.",
  alternates: { canonical: "/terms" },
};

const sections: { title: string; body: string[] }[] = [
  {
    title: "1. About these terms",
    body: [
      `These terms cover your use of the ${SITE_NAME} website and mobile app. By browsing the site, creating an account or contacting us through it, you accept them. If you do not agree, please stop using the site.`,
    ],
  },
  {
    title: "2. What Kigali Car's Trade is",
    body: [
      "We are a car marketplace based in Kigali, Rwanda. Our team photographs, checks and publishes the cars in the listings, and answers your questions about them.",
      "The site itself is a catalogue: no payment is taken here and no contract of sale is concluded here. A sale is agreed directly with our team.",
    ],
  },
  {
    title: "3. Listings, prices and availability",
    body: [
      "Prices are set in Rwandan francs (RWF). Amounts shown in USD, EUR, CNY or JPY are converted for guidance only and may differ slightly from the rate applied on the day of payment.",
      "We try to keep every listing accurate — mileage, year, fuel, transmission and photographs — but a car may be sold, reserved or its price changed before the site is updated. Please confirm the details and the price with our team before paying anything.",
    ],
  },
  {
    title: "4. Accounts and acceptable use",
    body: [
      "Browsing is open to everyone. An account is needed to save cars, keep preferences and send enquiries, and is created with your phone number.",
      "You agree to give accurate details, keep your password to yourself and accept responsibility for activity on your account. Accounts are personal and must not be shared or sold.",
      "You must not copy the listings in bulk, scrape the site, attempt to break its security, post unlawful or misleading content, or use the site to harass anyone.",
    ],
  },
  {
    title: "5. Buying and selling",
    body: [
      "Only our administrators publish listings. If you want to sell a car, send us the photos and details and we handle the listing for you.",
      "We recommend inspecting a car and its papers before you commit to a purchase. Once a sale is agreed, it is between you and the seller; the site is not a party to that agreement.",
    ],
  },
  {
    title: "6. Videos and third-party content",
    body: [
      "The Shorts tab plays clips hosted by a third-party video service, and some pages link to WhatsApp, Facebook, TikTok, Telegram or X. Those services have their own terms and privacy policies, and the content stays the property of whoever made it.",
    ],
  },
  {
    title: "7. Availability and changes to the service",
    body: [
      "We may add, change or remove features, and the site may be unavailable while we update it. We do not promise uninterrupted access, and prices or listings can change without notice.",
    ],
  },
  {
    title: "8. Our liability",
    body: [
      "To the extent Rwandan law allows, we are not liable for indirect losses arising from your use of the site or from a car you bought through a seller we introduced you to. Nothing in these terms removes rights you have under Rwandan consumer law.",
    ],
  },
  {
    title: "9. Changes to these terms",
    body: [
      "When these terms change, the new version is published on this page with a new date. Continuing to use the site after that means you accept the update.",
    ],
  },
  {
    title: "10. Contact",
    body: [
      `Questions about these terms, a listing or an order: call or WhatsApp ${DEFAULT_SITE_CONTACT.phoneDisplay}.`,
    ],
  },
];

export default function TermsPage() {
  return (
    <main className="app-column bg-[#F4F4F5] pb-24">
      <header className="flex items-center gap-3 bg-ink px-4 py-4 text-white">
        <Link href="/settings" aria-label="Back to settings" className="grid size-8 place-items-center">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="flex-1 text-center text-[16px] font-extrabold tracking-[-0.02em]">Terms of service</h1>
        <ScrollText className="size-5" />
      </header>

      <article className="px-3.5 pt-4 md:px-6 md:pt-6 lg:px-8">
        <div className="rounded-2xl bg-white p-5 md:p-6 lg:max-w-[860px]">
          <p className="text-[9.5px] font-semibold uppercase tracking-wide text-ink/40">Last updated 4 December 2026</p>

          <div className="mt-4 space-y-5 text-[11.5px] leading-relaxed text-ink/70">
            {sections.map((section) => (
              <section key={section.title}>
                <h2 className="text-[13px] font-extrabold text-ink">{section.title}</h2>
                {section.body.map((paragraph) => (
                  <p key={paragraph} className="mt-1.5">
                    {paragraph}
                  </p>
                ))}
              </section>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-ink/5 pt-4">
            <Link
              href="/privacy"
              className="inline-flex h-9 items-center rounded-full bg-ink px-4 text-[11px] font-bold text-white"
            >
              Privacy policy
            </Link>
            <Link
              href="/settings"
              className="inline-flex h-9 items-center rounded-full border border-ink/15 px-4 text-[11px] font-bold text-ink/70"
            >
              Back to settings
            </Link>
          </div>
        </div>
      </article>
    </main>
  );
}
