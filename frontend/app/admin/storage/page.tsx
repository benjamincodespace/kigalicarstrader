import type { Metadata } from "next";
import { AdminStorageCheck } from "@/components/admin-storage-check";
import { privatePageMetadata } from "@/lib/seo";

export const metadata: Metadata = privatePageMetadata({
  title: "Storage check",
  description: "Backblaze B2 upload diagnosis for administrators. Not public.",
  path: "/admin/storage",
});

export default function AdminStoragePage() {
  return <AdminStorageCheck />;
}
