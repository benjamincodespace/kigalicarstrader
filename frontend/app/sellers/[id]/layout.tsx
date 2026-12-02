import type { Metadata } from "next";
import { absoluteUrl, breadcrumbJsonLd, getSeller, jsonLdScript } from "@/lib/seo";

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

  return {
    title,
    description,
    alternates: { canonical: absoluteUrl(`/sellers/${id}`) },
    openGraph: {
      type: "profile",
      url: absoluteUrl(`/sellers/${id}`),
      title,
      description,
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
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbs) }}
      />
      {children}
    </>
  );
}
