import type { Metadata } from "next";
import {
  SEO_KEYWORDS,
  SITE_IMAGE,
  SITE_LOCALE,
  SITE_NAME,
  absoluteUrl,
  fetchSiteContact,
  jsonLdString,
} from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const contact = await fetchSiteContact();
  return {
  title: "Sell Your Car in Kigali, Rwanda — Fast, Safe and Free",
  description: `Sell your car in Kigali with ${SITE_NAME}. Our team photographs, prices and lists your car so it reaches thousands of buyers in Rwanda. Call or WhatsApp ${contact.phoneDisplay} to get started.`,
  keywords: [...SEO_KEYWORDS, "sell my car Kigali", "sell car Rwanda fast", "car valuation Rwanda"],
  alternates: { canonical: "/sell" },
  openGraph: {
    type: "website",
    url: absoluteUrl("/sell"),
    siteName: SITE_NAME,
    locale: SITE_LOCALE,
    title: "Sell Your Car in Kigali, Rwanda — Fast, Safe and Free",
    description:
      "List your car with Kigali Car's Trade and reach thousands of buyers across Rwanda. Call or WhatsApp our team today.",
    images: [{ url: absoluteUrl(SITE_IMAGE), width: 1600, height: 912, alt: "Sell your car in Kigali" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Sell Your Car in Kigali, Rwanda",
    description: "Reach thousands of car buyers in Rwanda. Call or WhatsApp our team.",
    images: [absoluteUrl(SITE_IMAGE)],
  },
  };
}

const serviceJsonLd = {
  "@context": "https://schema.org",
  "@type": "Service",
  name: "Car selling service in Kigali, Rwanda",
  serviceType: "Vehicle listing and car sale assistance",
  provider: { "@type": "AutoDealer", name: SITE_NAME, url: absoluteUrl("/") },
  areaServed: { "@type": "Country", name: "Rwanda" },
  url: absoluteUrl("/sell"),
  description:
    "Kigali Car's Trade helps owners sell their cars in Rwanda: photos, pricing advice, listing publication and buyer enquiries handled by the team.",
  offers: {
    "@type": "Offer",
    price: 0,
    priceCurrency: "RWF",
    availability: "https://schema.org/InStock",
    description: "Free car listing for sellers.",
  },
};

export default function SellLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString(serviceJsonLd) }}
      />
      {children}
    </>
  );
}
