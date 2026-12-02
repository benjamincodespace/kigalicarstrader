"use client";

import { BadgeCheck, ChevronRight, Facebook, Instagram, MessageCircle, Send } from "lucide-react";
import type { LucideIcon } from "lucide-react";

// Official channels. Update the handles here and every button follows.
const WHATSAPP_NUMBER = "250788123456";

type Channel = {
  name: string;
  hint: string;
  href: string;
  icon?: LucideIcon;
  glyph?: string;
  avatar: string;
};

const CHANNELS: Channel[] = [
  {
    name: "WhatsApp",
    hint: "Chat with us right away",
    href: `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("Hi Kigali Car's Trade!")}`,
    icon: MessageCircle,
    avatar: "bg-[#25D366]",
  },
  {
    name: "Instagram",
    hint: "DM us on Instagram",
    href: "https://instagram.com/kigalicarstrader",
    icon: Instagram,
    avatar: "bg-[radial-gradient(circle_at_28%_100%,#FFDB55_0%,#FF8A3D_28%,#F5495C_52%,#B530A8_72%,#6A43D0_100%)]",
  },
  {
    name: "Facebook",
    hint: "Message our page",
    href: "https://facebook.com/kigalicarstrader",
    icon: Facebook,
    avatar: "bg-[#1877F2]",
  },
  {
    name: "X",
    hint: "Send us a direct message",
    href: "https://x.com/kigalicarstrader",
    glyph: "X",
    avatar: "bg-black",
  },
  {
    name: "Telegram",
    hint: "Chat with our team",
    href: "https://t.me/kigalicarstrader",
    icon: Send,
    avatar: "bg-[#229ED9]",
  },
];

export default function MessagesPage() {
  return (
    <main className="app-column min-h-screen px-4 pb-28 pt-5 md:px-6">
      <div className="mx-auto w-full max-w-[720px]">
        <h1 className="text-[26px] font-extrabold tracking-[-0.03em]">Messages</h1>
        <p className="mt-1 text-[12px] text-ink/55">Chat with buyers and sellers — or reach us on social media.</p>

        <div className="mt-5 overflow-hidden rounded-2xl border border-ink/10 bg-white">
          {CHANNELS.map((channel) => {
            const Icon = channel.icon;
            return (
              <a
                key={channel.name}
                href={channel.href}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-3.5 px-4 py-3 transition active:bg-ink/[0.03] hover:bg-ink/[0.03] [&+&]:border-t [&+&]:border-ink/5"
              >
                <span className={`grid size-12 shrink-0 place-items-center rounded-full text-white ${channel.avatar}`}>
                  {Icon ? (
                    <Icon className="size-6" strokeWidth={2} />
                  ) : (
                    <span className="text-[19px] font-extrabold leading-none">{channel.glyph}</span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1">
                    <span className="text-[15px] font-extrabold leading-tight">{channel.name}</span>
                    <BadgeCheck className="size-4 shrink-0 fill-[#1d9bf0] text-white" strokeWidth={1.6} />
                  </span>
                  <span className="mt-0.5 block truncate text-[12px] text-ink/55">{channel.hint}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-ink/30" />
              </a>
            );
          })}
        </div>

        <p className="mt-3 px-1 text-center text-[10.5px] leading-snug text-ink/45">
          In-app chat between buyers and sellers is being rebuilt and will return here.
        </p>
      </div>
    </main>
  );
}
