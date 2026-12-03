import type { Metadata } from "next";
import { AdminCalls } from "@/components/admin-calls";

export const metadata: Metadata = {
  title: "Calls & chats — Admin",
  robots: { index: false, follow: false },
};

export default function AdminCallsPage() {
  return <AdminCalls />;
}
