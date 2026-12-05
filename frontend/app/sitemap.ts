import type { MetadataRoute } from "next";
import { absoluteUrl, fetchAllVehicles, vehiclePath } from "@/lib/seo";

// Cars come and go, so the sitemap is regenerated instead of frozen at build.
export const revalidate = 900;

const STATIC_PAGES: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { path: "/", priority: 1, changeFrequency: "daily" },
  { path: "/cars", priority: 0.95, changeFrequency: "hourly" },
  { path: "/sell", priority: 0.8, changeFrequency: "weekly" },
  { path: "/videos", priority: 0.7, changeFrequency: "weekly" },
  { path: "/terms", priority: 0.3, changeFrequency: "yearly" },
  { path: "/privacy", priority: 0.3, changeFrequency: "yearly" },
  { path: "/settings", priority: 0.4, changeFrequency: "monthly" },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const pages: MetadataRoute.Sitemap = STATIC_PAGES.map((page) => ({
    url: absoluteUrl(page.path),
    lastModified: now,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));

  const vehicles = await fetchAllVehicles(500);
  const carPages: MetadataRoute.Sitemap = vehicles.map((car) => ({
    url: absoluteUrl(vehiclePath(car)),
    lastModified: car.createdAt ? new Date(car.createdAt) : now,
    changeFrequency: "daily",
    priority: 0.9,
    images: (car.images ?? [])
      .map((img) => (img?.url ? absoluteUrl(img.url) : ""))
      .filter(Boolean)
      .slice(0, 6),
  }));

  const sellerIds = [...new Set(vehicles.map((car) => car.sellerId).filter(Boolean))];
  const sellerPages: MetadataRoute.Sitemap = sellerIds.map((id) => ({
    url: absoluteUrl(`/sellers/${id}`),
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.5,
  }));

  return [...pages, ...carPages, ...sellerPages];
}
