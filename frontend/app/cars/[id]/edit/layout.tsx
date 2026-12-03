import type { Metadata } from "next";
import { privatePageMetadata } from "@/lib/seo";

type Props = {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return privatePageMetadata({
    title: "Edit Listing",
    description: "Update the photos, price and details of your car listing.",
    path: `/cars/${id}/edit`,
  });
}

export default function VehicleEditLayout({ children }: Props) {
  return children;
}
