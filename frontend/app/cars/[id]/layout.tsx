import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  SITE_IMAGE,
  SITE_LOCALE,
  SITE_NAME,
  absoluteUrl,
  breadcrumbJsonLd,
  currencyRwf,
  fetchSiteContact,
  getVehicle,
  jsonLdString,
  publicImageUrl,
  vehicleDescription,
  vehicleJsonLd,
  vehicleTitle,
} from "@/lib/seo";
import { requestBaseUrl } from "@/lib/request-url";
import { carName } from "@/lib/format";

type Props = {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  // Share previews must point at the host the shared link was served from, so
  // WhatsApp and Facebook can fetch the photo instead of a dead domain.
  const base = await requestBaseUrl();
  const data = await getVehicle(id);
  const found = data && !data.missing ? data : null;

  if (!found) {
    const missing = Boolean(data?.missing);
    const title = missing ? "Car listing not found" : "Car listing";
    const description =
      "View this car listing on Kigali Car's Trade — photos, price in RWF, mileage and direct contact with the seller in Kigali, Rwanda.";
    const url = absoluteUrl(`/cars/${id}`, base);
    return {
      title,
      description,
      alternates: { canonical: url },
      // The car layout's Open Graph card belongs to a real listing, so a dead
      // id gets its own not-found card instead of inheriting the /cars card.
      openGraph: {
        type: "website",
        url,
        siteName: SITE_NAME,
        locale: SITE_LOCALE,
        title,
        description,
        images: [{ url: absoluteUrl(SITE_IMAGE, base), width: 1600, height: 912, alt: SITE_NAME }],
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
        images: [absoluteUrl(SITE_IMAGE, base)],
      },
      ...(missing ? { robots: { index: false, follow: false } } : {}),
    };
  }

  const { vehicle } = found;
  const title = `${vehicleTitle(vehicle)} for sale in ${vehicle.location ?? "Kigali"}, Rwanda`;
  const price = currencyRwf(vehicle.priceRwf);
  const description = `${vehicleTitle(vehicle)} · ${price} · ${
    vehicle.condition === "new" ? "brand new" : "used"
  }${vehicle.fuel ? ` · ${vehicle.fuel}` : ""}${
    vehicle.transmission ? ` · ${vehicle.transmission}` : ""
  }${
    typeof vehicle.mileageKm === "number"
      ? ` · ${vehicle.mileageKm === 0 ? "0 km" : `${vehicle.mileageKm.toLocaleString("en-US")} km`}`
      : ""
  }. ${vehicleDescription(vehicle)}`.slice(0, 300);

  // Use the car's own photos; only an unphotographed listing falls back to
  // the site image. Invalid/private references are dropped by publicImageUrl.
  const images = (vehicle.images ?? [])
    .map((img) => publicImageUrl(img?.url, base))
    .filter(Boolean)
    .slice(0, 4);

  // A listing published from photos alone has no brand or model, so its
  // keywords use the same placeholder name the page shows.
  const label = carName(vehicle.make, vehicle.model);

  return {
    title,
    description,
    keywords: [
      vehicleTitle(vehicle),
      label,
      `${label} price in Rwanda`,
      `${label} Kigali`,
      `${vehicle.year > 0 ? `${vehicle.year} ` : ""}${label} for sale`,
      `used ${label} Rwanda`,
      `${vehicle.make || label} Rwanda`,
      "buy car Kigali",
    ],
    alternates: { canonical: absoluteUrl(`/cars/${vehicle.id}`, base) },
    openGraph: {
      type: "website",
      url: absoluteUrl(`/cars/${vehicle.id}`, base),
      siteName: SITE_NAME,
      locale: SITE_LOCALE,
      title,
      description,
      images: images.length
        ? images.map((url) => ({ url, alt: vehicleTitle(vehicle) }))
        : [{ url: absoluteUrl(SITE_IMAGE, base), width: 1600, height: 912, alt: vehicleTitle(vehicle) }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: images.length ? images : [absoluteUrl(SITE_IMAGE, base)],
    },
    other: {
      "product:price:amount": String(vehicle.priceRwf),
      "product:price:currency": "RWF",
    },
  };
}

export default async function VehicleLayout({ children, params }: Props) {
  const { id } = await params;
  const data = await getVehicle(id);
  // A definitive 404 from the API becomes a real 404 response, not a 200 page.
  if (data?.missing) notFound();
  const found = data && !data.missing ? data : null;
  // The dealer phone in the fallback seller node is the admin's saved number.
  const contact = await fetchSiteContact();
  const jsonLd = found ? vehicleJsonLd(found.vehicle, found.seller, found.rating, contact) : null;
  const breadcrumbs = breadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Cars for sale", path: "/cars" },
    ...(found
      ? [{ name: vehicleTitle(found.vehicle), path: `/cars/${found.vehicle.id}` }]
      : [{ name: "Car listing", path: `/cars/${id}` }]),
  ]);

  return (
    <>
      {jsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString(breadcrumbs) }}
      />
      {children}
    </>
  );
}
