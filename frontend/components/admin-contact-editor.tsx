"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Loader2,
  MessageCircle,
  Phone,
  Plus,
  Trash2,
} from "lucide-react";
import { FaFacebookF, FaInstagram, FaTiktok, FaTelegram, FaWhatsapp, FaXTwitter } from "react-icons/fa6";
import type { IconType } from "react-icons";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { displayPhone, useSiteSettings } from "@/lib/site-settings";
import type { ContactNumber, SocialLinks } from "@/lib/types";

type SocialKey = keyof SocialLinks;

const CHANNELS: {
  key: SocialKey;
  name: string;
  hint: string;
  placeholder: string;
  icon: IconType;
  avatar: string;
  iconSize: string;
}[] = [
  {
    key: "instagram",
    name: "Instagram",
    hint: "DM us on Instagram",
    placeholder: "https://www.instagram.com/…",
    icon: FaInstagram,
    avatar:
      "bg-[radial-gradient(circle_at_28%_100%,#FFDB55_0%,#FF8A3D_28%,#F5495C_52%,#B530A8_72%,#6A43D0_100%)]",
    iconSize: "size-[23px]",
  },
  {
    key: "facebook",
    name: "Facebook",
    hint: "Message our page",
    placeholder: "https://www.facebook.com/…",
    icon: FaFacebookF,
    avatar: "bg-[#1877F2]",
    iconSize: "size-[22px]",
  },
  {
    key: "tiktok",
    name: "TikTok",
    hint: "Watch and message us on TikTok",
    placeholder: "https://www.tiktok.com/@…",
    icon: FaTiktok,
    avatar: "bg-[#010101]",
    iconSize: "size-[21px]",
  },
  {
    key: "x",
    name: "X",
    hint: "Send us a direct message",
    placeholder: "https://x.com/…",
    icon: FaXTwitter,
    avatar: "bg-black",
    iconSize: "size-[19px]",
  },
  {
    key: "telegram",
    name: "Telegram",
    hint: "Chat with our team",
    placeholder: "https://t.me/…",
    icon: FaTelegram,
    avatar: "bg-[#229ED9]",
    iconSize: "size-[23px]",
  },
];

/**
 * The admin side of /messages: the numbers visitors call or chat with and the
 * social channels on that page. Saving writes to MongoDB, and the public page
 * reads the same document, so nothing here is hard-coded in the frontend.
 */
export function AdminContactEditor() {
  const { user, loading } = useAuth();
  const { settings, save } = useSiteSettings();
  const [contacts, setContacts] = useState<ContactNumber[]>(settings.contacts);
  const [whatsapp, setWhatsapp] = useState(settings.whatsapp ?? "");
  const [socials, setSocials] = useState<SocialLinks>(settings.socials);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setContacts(settings.contacts);
    setWhatsapp(settings.whatsapp ?? "");
    setSocials(settings.socials);
  }, [settings]);

  function setContact(index: number, key: keyof ContactNumber, value: string) {
    setContacts((prev) => prev.map((c, i) => (i === index ? { ...c, [key]: value } : c)));
  }

  async function submit() {
    setBusy(true);
    setNote("");
    setFailed(false);
    try {
      await save({ contacts, whatsapp: whatsapp.trim(), socials });
      setNote("Saved. The site shows these numbers and links now.");
    } catch (err) {
      setFailed(true);
      setNote(err instanceof ApiError ? err.message : "Could not save. Is the API running?");
    } finally {
      setBusy(false);
    }
  }

  if (!loading && (!user || user.role !== "admin")) {
    return (
      <main className="app-column flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
        <MessageCircle className="size-9" />
        <h1 className="text-xl font-extrabold">Administrators only</h1>
        <p className="max-w-[280px] text-[12px] text-ink/60">Sign in with an administrator account to edit the contact details.</p>
        <Link href="/login?redirect=/admin/messages" className="mt-2 inline-flex h-10 items-center rounded-full bg-ink px-5 text-[12px] font-bold text-white">
          Admin login
        </Link>
      </main>
    );
  }

  return (
    <main className="app-column bg-[#F4F4F5] pb-28">
      <header className="flex items-center gap-3 bg-ink px-4 py-4 text-white">
        <Link href="/admin" aria-label="Back to the dashboard" className="grid size-8 place-items-center">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="flex-1 text-center text-[16px] font-extrabold">Messages &amp; contact</h1>
        <span className="grid size-8 place-items-center">
          <MessageCircle className="size-5" />
        </span>
      </header>

      <div className="px-3.5 pt-4 md:mx-auto md:max-w-[1120px] md:px-6">
        <p className="mb-3 text-center text-[10px] text-ink/50">
          These values feed the Call, WhatsApp and social buttons across the whole marketplace.
        </p>

        <div className="md:grid md:grid-cols-3 md:items-start md:gap-3">

        <section className="rounded-2xl bg-white p-4">
          <div className="flex items-center gap-2">
            <Phone className="size-4" />
            <div>
              <h2 className="text-[13px] font-extrabold leading-none">Call numbers</h2>
              <p className="mt-1 text-[9.5px] text-ink/50">The first number is the main Call button.</p>
            </div>
          </div>

          <div className="mt-3 space-y-2">
            {contacts.map((contact, index) => (
              <div key={index} className="flex items-center gap-1.5">
                <input
                  value={contact.label}
                  onChange={(e) => setContact(index, "label", e.target.value)}
                  maxLength={40}
                  placeholder="Label"
                  aria-label={`Label for number ${index + 1}`}
                  className="h-10 w-24 shrink-0 rounded-full border border-ink/15 px-3 text-[11px] outline-none placeholder:text-ink/45"
                />
                <input
                  value={contact.phone}
                  onChange={(e) => setContact(index, "phone", e.target.value)}
                  type="tel"
                  required
                  placeholder="0780 439 778"
                  aria-label={`Phone number ${index + 1}`}
                  className="h-10 min-w-0 flex-1 rounded-full border border-ink/15 px-3.5 text-[11.5px] outline-none placeholder:text-ink/45"
                />
                <button
                  type="button"
                  onClick={() => setContacts((prev) => prev.filter((_, i) => i !== index))}
                  disabled={contacts.length === 1}
                  aria-label={`Delete ${contact.label || "number"}`}
                  className="grid size-9 shrink-0 place-items-center rounded-full border border-red-200 text-red-600 disabled:opacity-40"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setContacts((prev) => [...prev, { label: "Support", phone: "" }])}
            disabled={contacts.length >= 6}
            className="mt-2 inline-flex h-8 items-center gap-1 rounded-full border border-ink/20 px-3 text-[10px] font-bold disabled:opacity-40"
          >
            <Plus className="size-3" /> Add number
          </button>
        </section>

        <section className="mt-3 rounded-2xl bg-white p-4 md:mt-0">
          <div className="flex items-center gap-2">
            <FaWhatsapp className="size-4 text-[#25D366]" />
            <div>
              <h2 className="text-[13px] font-extrabold leading-none">WhatsApp number</h2>
              <p className="mt-1 text-[9.5px] text-ink/50">Leave it empty to chat on the first call number.</p>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2 rounded-full border border-ink/15 px-3.5">
            <Phone className="size-4 shrink-0 text-ink/40" />
            <input
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              type="tel"
              placeholder={contacts[0]?.phone ? displayPhone(contacts[0].phone) : "0780 439 778"}
              aria-label="WhatsApp number"
              className="h-10 min-w-0 flex-1 bg-transparent text-[11.5px] outline-none placeholder:text-ink/45"
            />
          </div>
        </section>

        <section className="mt-3 rounded-2xl bg-white p-4 md:mt-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FaInstagram className="size-4" />
              <div>
                <h2 className="text-[13px] font-extrabold leading-none">Social channels</h2>
                <p className="mt-1 text-[9.5px] text-ink/50">Empty a link to hide that channel on /messages.</p>
              </div>
            </div>
            <Link href="/messages" className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-ink/15 px-2.5 text-[9.5px] font-bold">
              View page <ArrowUpRight className="size-3" />
            </Link>
          </div>

          <div className="mt-3 space-y-2.5">
            {CHANNELS.map((channel) => {
              const Icon = channel.icon;
              const value = socials[channel.key];
              return (
                <div key={channel.key} className="flex items-center gap-2.5">
                  <span className={`grid size-9 shrink-0 place-items-center rounded-full text-white ${channel.avatar}`}>
                    <Icon className={channel.iconSize} aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold">{channel.name}</p>
                    <p className="text-[8.5px] text-ink/45">{channel.hint}</p>
                    <input
                      value={value}
                      onChange={(e) => setSocials({ ...socials, [channel.key]: e.target.value })}
                      placeholder={channel.placeholder}
                      aria-label={`${channel.name} link`}
                      className="mt-1 h-9 w-full rounded-full border border-ink/15 px-3 text-[10.5px] outline-none placeholder:text-ink/40"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        </div>

        <button
          type="button"
          onClick={() => void submit()}
          disabled={busy}
          className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[12.5px] font-bold text-white disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" strokeWidth={3} />} Save contact details
        </button>
        {note && (
          <p className={`mt-2 text-center text-[10.5px] font-medium ${failed ? "text-red-600" : "text-emerald-600"}`}>{note}</p>
        )}
      </div>
    </main>
  );
}
