import type { Metadata } from "next";
import { AdminContactEditor } from "@/components/admin-contact-editor";

export const metadata: Metadata = {
  title: "Messages & contact — Admin",
  robots: { index: false, follow: false },
};

export default function AdminMessagesPage() {
  return <AdminContactEditor />;
}
