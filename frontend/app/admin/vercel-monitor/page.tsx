import type { Metadata } from "next";
import { AdminVercelMonitor } from "@/components/admin-vercel-monitor";

export const metadata: Metadata = {
  title: "Vercel Monitor — Admin",
  robots: { index: false, follow: false },
};

export default function AdminVercelMonitorPage() {
  return <AdminVercelMonitor />;
}
