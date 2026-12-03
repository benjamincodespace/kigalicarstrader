"use client";

import Link from "next/link";
import { ArrowUpRight, BadgeCheck, Bell, Menu } from "lucide-react";
import { Logo } from "@/components/logo";
import { FaFacebookF, FaInstagram, FaTiktok, FaTelegram, FaWhatsapp, FaXTwitter } from "react-icons/fa6";
import type { IconType } from "react-icons";
import { useSiteSettings } from "@/lib/site-settings";

type Channel = {
  name: string;
  hint: string;
  href: string;
  icon: IconType;
  avatar: string;
  iconSize?: string;
};

// The administrator edits these links and the WhatsApp number in /admin; an
// empty link simply hides that channel.
type ChannelInput = {
  socials: { instagram: string; tiktok: string; facebook: string; x: string; telegram: string };
  whatsapp: string;
};

function buildChannels({ socials, whatsapp }: ChannelInput): Channel[] {
  const channels: (Channel | null)[] = [
    {
      name: "WhatsApp",
      hint: "Chat with us right away",
      href: whatsapp,
      icon: FaWhatsapp,
      avatar: "bg-[#25D366]",
      iconSize: "size-[26px]",
    },
    socials.instagram ? {
      name: "Instagram",
      hint: "DM us on Instagram",
      href: socials.instagram,
      icon: FaInstagram,
      avatar:
        "bg-[radial-gradient(circle_at_28%_100%,#FFDB55_0%,#FF8A3D_28%,#F5495C_52%,#B530A8_72%,#6A43D0_100%)]",
      iconSize: "size-[23px]",
    } : null,
    socials.tiktok ? {
      name: "TikTok",
      hint: "Watch and message us on TikTok",
      href: socials.tiktok,
      icon: FaTiktok,
      avatar: "bg-[#010101]",
      iconSize: "size-[21px]",
    } : null,
    socials.facebook ? {
      name: "Facebook",
      hint: "Message our page",
      href: socials.facebook,
      icon: FaFacebookF,
      avatar: "bg-[#1877F2]",
      iconSize: "size-[22px]",
    } : null,
    socials.x ? {
      name: "X",
      hint: "Send us a direct message",
      href: socials.x,
      icon: FaXTwitter,
      avatar: "bg-black",
      iconSize: "size-[19px]",
    } : null,
    socials.telegram ? {
      name: "Telegram",
      hint: "Chat with our team",
      href: socials.telegram,
      icon: FaTelegram,
      avatar: "bg-[#229ED9]",
      iconSize: "size-[23px]",
    } : null,
  ];
  return channels.filter((channel): channel is Channel => channel !== null);
}

export default function MessagesPage() {
  const { socials, whatsapp } = useSiteSettings();
  const channels = buildChannels({
    socials,
    whatsapp: whatsapp("Hi Kigali Car's Trade!"),
  });

  return (
    <main className="app-column min-h-screen bg-[#F4F4F5] pb-32 md:pb-36">
      <header className="relative bg-ink pb-11 pt-4 text-white">
        <div className="mx-auto flex w-full max-w-[880px] items-center justify-between px-4 md:px-6">
          <Link href="/account" aria-label="Open menu" className="grid size-9 place-items-center">
            <Menu className="size-[26px]" strokeWidth={2.4} />
          </Link>
          <Logo />
          <Link href="/notifications" aria-label="Notifications" className="grid size-9 place-items-center">
            <Bell className="size-[24px]" strokeWidth={1.9} />
          </Link>
        </div>
        <svg
          viewBox="0 0 100 8"
          preserveAspectRatio="none"
          aria-hidden
          className="absolute inset-x-0 -bottom-px h-7 w-full fill-[#F4F4F5]"
        >
          <path d="M0 4.6C16 0.6 32 7.4 50 5.6 66 4 84 1.4 100 4.2V8H0Z" />
        </svg>
      </header>

      <div className="w-full px-4 pt-4 md:px-6 lg:px-10">
        <h1 className="text-[26px] font-extrabold tracking-[-0.03em]">Messages</h1>

        {/* Columns follow the viewport so wide screens use the full width. */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
          {channels.map((channel) => {
            const Icon = channel.icon;
            return (
              <a
                key={channel.name}
                href={channel.href}
                target="_blank"
                rel="noreferrer"
                className="flex min-w-0 flex-col items-center gap-2 rounded-2xl border border-ink/10 bg-white px-2.5 py-4 text-center transition active:bg-ink/[0.03] hover:bg-ink/[0.03]"
              >
                <span className={`grid size-11 shrink-0 place-items-center rounded-full text-white ${channel.avatar}`}>
                  <Icon className={channel.iconSize ?? "size-[22px]"} aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="flex items-center justify-center gap-1">
                    <span className="text-[13px] font-extrabold leading-tight">{channel.name}</span>
                    <BadgeCheck className="size-3.5 shrink-0 fill-[#1d9bf0] text-white" strokeWidth={1.6} />
                  </span>
                  <span className="mt-0.5 block truncate text-[10.5px] text-ink/55">{channel.hint}</span>
                </span>
              </a>
            );
          })}
        </div>

        <a
          href="https://blobewebsite.blobeinc.workers.dev"
          target="_blank"
          rel="noreferrer"
          className="mt-5 flex items-center gap-3 rounded-2xl border border-ink/10 bg-white p-3.5 text-left transition hover:bg-ink/[0.03] active:bg-ink/[0.05] md:p-4"
        >
          <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-black">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/blobe-logo.jpg" alt="Blobe Inc" width={56} height={56} className="size-full object-cover" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1 text-[13.5px] font-extrabold leading-tight">
              Blobe Inc
              <BadgeCheck className="size-3.5 shrink-0 fill-[#1d9bf0] text-white" strokeWidth={1.6} />
            </span>
            <span className="mt-0.5 block text-[10.5px] text-ink/55">Website developer and funder support</span>
          </span>
          <ArrowUpRight className="size-4 shrink-0 text-ink/40" strokeWidth={2.2} />
        </a>
      </div>
    </main>
  );
}
