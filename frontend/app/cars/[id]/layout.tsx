import type { Metadata } from "next";
import {
  SITE_IMAGE,
  SITE_NAME,
  absoluteUrl,
  breadcrumbJsonLd,
  currencyRwf,
  getVehicle,
  vehicleDescription,
  vehicleJsonLd,
  vehicleTitle,
} from "@/lib/seo";

type Props = {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const data = await getVehicle(id);

  if (!data) {
    return {
      title: "Car listing",
      description:
        "View this car listing on Kigali Car's Trade — photos, price in RWF, mileage and direct contact with the seller in Kigali, Rwanda.",
      alternates: { canonical: absoluteUrl(`/cars/${id}`) },
    };
  }

  const { vehicle } = data;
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

  const images = (vehicle.images ?? [])
    .map((img) => (img?.url ? absoluteUrl(img.url) : ""))
    .filter(Boolean)
    .slice(0, 4);

  return {
    title,
    description,
    keywords: [
      vehicleTitle(vehicle),
      `${vehicle.make} ${vehicle.model}`,
      `${vehicle.make} ${vehicle.model} price in Rwanda`,
      `${vehicle.make} ${vehicle.model} Kigali`,
      `${vehicle.year} ${vehicle.make} ${vehicle.model} for sale`,
      `used ${vehicle.make} ${vehicle.model} Rwanda`,
      `${vehicle.make} Rwanda`,
      "buy car Kigali",
    ],
    alternates: { canonical: absoluteUrl(`/cars/${vehicle.id}`) },
    openGraph: {
      type: "website",
      url: absoluteUrl(`/cars/${vehicle.id}`),
      siteName: SITE_NAME,
      title,
      description,
      images: images.length
        ? images.map((url) => ({ url, alt: vehicleTitle(vehicle) }))
        : [{ url: absoluteUrl(SITE_IMAGE), width: 1600, height: 912, alt: vehicleTitle(vehicle) }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: images.length ? images : [absoluteUrl(SITE_IMAGE)],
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
  const jsonLd = data
    ? vehicleJsonLd(data.vehicle, data.seller, data.rating)
    : null;
  const breadcrumbs = breadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Cars for sale", path: "/cars" },
    ...(data
      ? [{ name: vehicleTitle(data.vehicle), path: `/cars/${data.vehicle.id}` }]
      : [{ name: "Car listing", path: `/cars/${id}` }]),
  ]);

  return (
    <>
      {jsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbs) }}
      />
      {children}
    </>
  );
}
