import type { Metadata } from "next";
import { AdminInstall } from "@/components/admin-install";

// This address is the administrator app's start_url: installing it here makes
// the home-screen icon open the admin panel, not this install screen.
export const metadata: Metadata = {
  title: "Kigali Cars Administrator",
  description: "Install the Kigali Car's Trade administrator app.",
  manifest: "/manifest-admin.webmanifest",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Kigali Cars Administrator", statusBarStyle: "black-translucent" },
};

export default function AdminInstallPage() {
  return <AdminInstall />;
}
