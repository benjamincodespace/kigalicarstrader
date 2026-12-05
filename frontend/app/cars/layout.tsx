import type { Metadata } from "next";
import {
  SITE_CITY,
  SITE_COUNTRY,
  SITE_LOCALE,
  SITE_LOGO,
  SITE_NAME,
  SEO_KEYWORDS,
  SITE_IMAGE,
  SITE_URL,
  absoluteUrl,
  fetchAllVehicles,
  fetchSiteContact,
  jsonLdString,
  vehicleListJsonLd,
  vehiclePath,
  vehicleTitle,
} from "@/lib/seo";

export const metadata: Metadata = {
  title: "New & Used Cars for Sale in Kigali, Rwanda",
  description:
    "Browse every car for sale in Kigali, Rwanda — Toyota, BMW, Mercedes-Benz, Honda, Nissan, Hyundai, Suzuki and more. Filter by price in RWF, year, fuel, transmission and location. New listings every day.",
  keywords: [...SEO_KEYWORDS, "cars for sale Kigali list", "car prices Rwanda RWF"],
  alternates: { canonical: "/cars" },
  openGraph: {
    type: "website",
    url: absoluteUrl("/cars"),
    siteName: SITE_NAME,
    locale: SITE_LOCALE,
    title: "New & Used Cars for Sale in Kigali, Rwanda",
    description:
      "Browse new and used cars in Kigali with real prices in RWF, photos, mileage and direct WhatsApp contact with sellers.",
    images: [{ url: absoluteUrl(SITE_IMAGE), width: 1600, height: 912, alt: "Cars for sale in Kigali" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "New & Used Cars for Sale in Kigali, Rwanda",
    description: "Every car listing in Kigali, Rwanda with prices in RWF.",
    images: [absoluteUrl(SITE_IMAGE)],
  },
};

export default async function CarsLayout({ children }: { children: React.ReactNode }) {
  const vehicles = await fetchAllVehicles(60);
  const contact = await fetchSiteContact();
  const list = vehicleListJsonLd(vehicles);
  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
      { "@type": "ListItem", position: 2, name: "Cars for sale", item: absoluteUrl("/cars") },
    ],
  };
  const collection = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${absoluteUrl("/cars")}#collection`,
    name: "Cars for sale in Kigali, Rwanda",
    description:
      "All new and used car listings on Kigali Car's Trade, with prices in Rwandan Francs, photos and seller contacts.",
    url: absoluteUrl("/cars"),
    isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
    provider: {
      "@type": "AutoDealer",
      name: SITE_NAME,
      image: absoluteUrl(SITE_LOGO),
      telephone: contact.phone,
      url: SITE_URL,
      address: {
        "@type": "PostalAddress",
        addressLocality: SITE_CITY,
        addressCountry: SITE_COUNTRY,
      },
    },
    ...(vehicles.length
      ? {
          mainEntity: {
            "@type": "ItemList",
            numberOfItems: vehicles.length,
            itemListElement: vehicles.slice(0, 60).map((v, i) => ({
              "@type": "ListItem",
              position: i + 1,
              url: absoluteUrl(vehiclePath(v)),
              name: vehicleTitle(v),
            })),
          },
        }
      : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString(collection) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString(breadcrumbs) }}
      />
      {list && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(list) }} />
      )}
      {children}
    </>
  );
}
