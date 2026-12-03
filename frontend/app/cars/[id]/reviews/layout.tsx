import type { Metadata } from "next";
import {
  SITE_IMAGE,
  SITE_LOCALE,
  SITE_NAME,
  absoluteUrl,
  currencyRwf,
  getVehicle,
  publicImageUrl,
  vehicleTitle,
} from "@/lib/seo";

type Props = {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
};

/**
 * The reviews page is public content of its own, so it carries its own
 * canonical URL, title and the car's photo instead of inheriting the car
 * listing's metadata.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const data = await getVehicle(id);
  const url = absoluteUrl(`/cars/${id}/reviews`);

  if (!data || data.missing) {
    return {
      title: "Car reviews",
      description: "Reviews and ratings for car listings on Kigali Car's Trade, Rwanda.",
      alternates: { canonical: url },
      robots: { index: false, follow: true },
    };
  }

  const { vehicle } = data;
  const name = vehicleTitle(vehicle);
  const title = `${name} — Reviews & Ratings`;
  const description = `Read reviews and ratings for the ${name} listed at ${currencyRwf(
    vehicle.priceRwf,
  )} in ${vehicle.location ?? "Kigali"}, Rwanda. See what buyers and sellers say on Kigali Car's Trade.`.slice(
    0,
    300,
  );
  const images = (vehicle.images ?? [])
    .map((img) => publicImageUrl(img?.url))
    .filter(Boolean)
    .slice(0, 4);

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      url,
      siteName: SITE_NAME,
      locale: SITE_LOCALE,
      title,
      description,
      images: images.length
        ? images.map((image) => ({ url: image, alt: name }))
        : [{ url: absoluteUrl(SITE_IMAGE), width: 1600, height: 912, alt: name }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: images.length ? images : [absoluteUrl(SITE_IMAGE)],
    },
  };
}

export default function VehicleReviewsLayout({ children }: Props) {
  return children;
}
