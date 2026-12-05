import type { Metadata } from "next";
import {
  SITE_IMAGE,
  SITE_LOCALE,
  SITE_NAME,
  absoluteUrl,
  breadcrumbJsonLd,
  getSeller,
  jsonLdScript,
  jsonLdString,
  publicImageUrl,
} from "@/lib/seo";

type Props = {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const seller = await getSeller(id);
  const title = seller
    ? `${seller.name} — Verified Car Seller in ${seller.location ?? "Kigali"}, Rwanda`
    : "Car seller profile";
  const description = seller
    ? `${seller.name} sells cars on Kigali Car's Trade${
        seller.location ? ` in ${seller.location}` : " in Kigali"
      }, Rwanda. See their listings, ratings and contact details.`
    : "View this seller's car listings on Kigali Car's Trade.";

  const url = absoluteUrl(`/sellers/${id}`);
  const avatar = publicImageUrl(seller?.avatarUrl);
  const image = avatar
    ? { url: avatar, alt: seller?.name ?? "Car seller" }
    : { url: absoluteUrl(SITE_IMAGE), width: 1600, height: 912, alt: "Cars for sale on Kigali Car's Trade" };

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "profile",
      url,
      siteName: SITE_NAME,
      locale: SITE_LOCALE,
      title,
      description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image.url],
    },
    ...(seller && !seller.verified ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function SellerLayout({ children, params }: Props) {
  const { id } = await params;
  const seller = await getSeller(id);

  const profile = seller
    ? {
        "@context": "https://schema.org",
        "@type": "Person",
        name: seller.name,
        url: absoluteUrl(`/sellers/${seller.id}`),
        ...(seller.bio ? { description: seller.bio } : {}),
        ...(seller.avatarUrl ? { image: absoluteUrl(seller.avatarUrl) } : {}),
        ...(seller.phone ? { telephone: seller.phone } : {}),
        address: {
          "@type": "PostalAddress",
          addressLocality: seller.location ?? "Kigali",
          addressCountry: "RW",
        },
        ...(seller.joinedAt ? { memberOf: { "@type": "Organization", name: "Kigali Car's Trade" } } : {}),
        ...(seller.joinedAt ? { foundingDate: seller.joinedAt.slice(0, 10) } : {}),
      }
    : null;

  const breadcrumbs = breadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Cars for sale", path: "/cars" },
    { name: seller?.name ?? "Seller", path: `/sellers/${id}` },
  ]);

  return (
    <>
      {profile && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={jsonLdScript(profile) ?? undefined}
        />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString(breadcrumbs) }}
      />
      {children}
    </>
  );
}
