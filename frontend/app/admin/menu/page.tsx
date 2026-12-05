import type { Metadata } from "next";
import Link from "next/link";
import { AdminProfileCard } from "@/components/admin-profile-card";
import { AdminLogoutButton } from "@/components/admin-logout-button";
import {
  Activity,
  BarChart3,
  ChevronRight,
  CirclePlus,
  HardDrive,
  LayoutDashboard,
  MessageCircle,
  Music4,
  Phone,
  Settings,
  User,
  Video,
} from "lucide-react";
import { privatePageMetadata } from "@/lib/seo";

export const metadata: Metadata = privatePageMetadata({
  title: "Admin",
  description: "Kigali Car's Trade administration. Not public.",
  path: "/admin/menu",
});

// Every admin destination in one list. The bottom bar's Admin tab opens this
// page instead of a sheet, so the shortcuts live at their own URL.
const destinations = [
  { href: "/admin", label: "Admin dashboard", hint: "Listings, reports and people", icon: LayoutDashboard },
  { href: "/admin/messages", label: "Messages & contact", hint: "Phone, WhatsApp and social links", icon: MessageCircle },
  { href: "/admin/calls", label: "Calls & chats", hint: "Every call and WhatsApp tap", icon: Phone },
  { href: "/sell", label: "Add a car", hint: "Publish a new listing", icon: CirclePlus },
  { href: "/admin/videos", label: "Videos", hint: "YouTube, TikTok and Instagram links", icon: Video },
  { href: "/admin/music", label: "Story music", hint: "Tracks the photo story rotates through", icon: Music4 },
  { href: "/analytics", label: "Analytics", hint: "Views and enquiries", icon: BarChart3 },
  { href: "/admin/vercel-monitor", label: "Vercel monitor", hint: "Deployments, logs and analytics", icon: Activity },
  { href: "/admin/storage", label: "Storage check", hint: "Why image uploads fail", icon: HardDrive },
  { href: "/settings", label: "Settings", hint: "Language, currency, notifications", icon: Settings },
  { href: "/account", label: "Account", hint: "Your profile", icon: User },
];

export default function AdminMenuPage() {
  return (
    <main className="app-column min-h-dvh bg-[#F4F4F5] pb-28">
      <header className="bg-ink px-4 pb-7 pt-8 text-white md:pb-9 md:pt-10">
        <AdminProfileCard />
      </header>

      <div className="px-3.5 pt-3 md:mx-auto md:max-w-[1120px] md:px-6 md:pt-5">
        <p className="px-1 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink/40">Go to</p>
        <div className="divide-y divide-ink/5 overflow-hidden rounded-2xl bg-white md:grid md:grid-cols-2 md:gap-2 md:divide-y-0 md:overflow-visible md:rounded-none md:bg-transparent lg:grid-cols-3">
          {destinations.map((destination) => {
            const Icon = destination.icon;
            return (
              <Link
                key={destination.href}
                href={destination.href}
                className="flex items-center gap-3 px-4 py-3.5 transition active:bg-black/[0.04] md:rounded-2xl md:bg-white md:py-4 md:hover:bg-white md:shadow-[0_1px_2px_rgba(0,0,0,0.05)] md:hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#F1F2F4]">
                  <Icon className="size-[18px]" strokeWidth={2} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-extrabold leading-tight">{destination.label}</span>
                  <span className="block text-[10px] text-ink/50">{destination.hint}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-ink/35" />
              </Link>
            );
          })}
        </div>

        <div className="pt-4 md:mx-auto md:max-w-[320px]">
          <AdminLogoutButton />
        </div>
      </div>
    </main>
  );
}
