"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUp, ArrowUpRight, MapPin, Phone } from "lucide-react";
import pkg from "../package.json";
import { Logo } from "@/components/logo";
import { DEVELOPER_URL } from "@/lib/seo";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { displayPhone, useSiteSettings } from "@/lib/site-settings";
import type { SocialLinks } from "@/lib/types";

/**
 * Signed-in areas (admin, account, chats…) belong to the app shell, not to the
 * public site, so the footer stays out of their way.
 */
const APP_ROUTES = [
  "/admin",
  "/account",
  "/analytics",
  "/dislikes",
  "/favorites",
  "/forgot-password",
  "/login",
  "/messages",
  "/notifications",
  "/signup",
];

function isAppRoute(pathname: string): boolean {
  if (APP_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))) {
    return true;
  }
  // "/cars/<id>/edit" is the seller's editor; "/cars/<id>" itself is public.
  return /^\/cars\/[^/]+\/edit(\/|$)/.test(pathname);
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4" fill="currentColor">
      <path d="M13.5 21v-8h2.7l.4-3.1h-3.1V7.9c0-.9.25-1.5 1.55-1.5h1.65V3.6c-.29-.04-1.3-.13-2.47-.13-2.45 0-4.13 1.5-4.13 4.24v2.19H7.4V13h2.7v8h3.4z" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.9">
      <rect x="3.3" y="3.3" width="17.4" height="17.4" rx="4.6" />
      <circle cx="12" cy="12" r="4.1" />
      <circle cx="17.1" cy="6.9" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  );
}

function TikTokIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4" fill="currentColor">
      <path d="M16.6 2h-2.9v12.4a2.55 2.55 0 1 1-2.1-2.5V9a5.55 5.55 0 1 0 5 5.53V9.2a6.2 6.2 0 0 0 3.6 1.15V7.4a3.6 3.6 0 0 1-3.6-3.6V2z" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4" fill="currentColor">
      <path d="M3 3h4.7l4.9 6.6L18.5 3H21l-7 8.3L21.4 21h-4.7l-5.3-7.1L5.3 21H3l7.5-8.9L3 3z" />
    </svg>
  );
}

function TelegramIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4" fill="currentColor">
      <path d="M21.9 4.6 18.9 20c-.2 1-.8 1.2-1.6.8l-4.4-3.2-2.1 2c-.23.23-.43.43-.88.43l.32-4.5 8.2-7.4c.36-.32-.08-.5-.55-.18L6.7 13.3l-4.4-1.4c-.95-.3-.97-.95.2-1.4L20.6 3.3c.8-.3 1.5.2 1.3 1.3z" />
    </svg>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4" fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.6-6.1c-.25-.13-1.5-.74-1.73-.82-.23-.09-.4-.13-.57.13-.17.25-.66.82-.8.99-.15.17-.3.19-.55.06a6.7 6.7 0 0 1-1.97-1.22 7.3 7.3 0 0 1-1.36-1.7c-.14-.25-.02-.38.11-.5.11-.11.25-.3.38-.44.13-.15.17-.25.25-.42.09-.17.04-.31-.02-.44-.06-.12-.56-1.36-.77-1.86-.2-.48-.4-.42-.56-.42h-.48c-.16 0-.42.06-.64.3-.22.24-.84.82-.84 2s.86 2.32.98 2.48c.12.17 1.7 2.6 4.1 3.55 2.42.95 2.42.63 2.86.59.44-.04 1.42-.58 1.62-1.14.2-.56.2-1.04.14-1.14-.06-.1-.23-.16-.48-.29z" />
    </svg>
  );
}

const SOCIALS: { key: keyof SocialLinks; label: string; Icon: () => React.ReactElement }[] = [
  { key: "facebook", label: "Facebook", Icon: FacebookIcon },
  { key: "instagram", label: "Instagram", Icon: InstagramIcon },
  { key: "tiktok", label: "TikTok", Icon: TikTokIcon },
  { key: "x", label: "X (Twitter)", Icon: XIcon },
  { key: "telegram", label: "Telegram", Icon: TelegramIcon },
];

const EXPLORE: { href: string; key: MessageKey }[] = [
  { href: "/", key: "nav.home" },
  { href: "/cars", key: "nav.cars" },
  { href: "/cars?condition=new", key: "home.newCars" },
  { href: "/cars?condition=used", key: "home.usedCars" },
  { href: "/sell", key: "nav.sell" },
  { href: "/videos", key: "nav.shorts" },
];

const LEGAL: { href: string; key: MessageKey }[] = [
  { href: "/terms", key: "settings.terms" },
  { href: "/privacy", key: "settings.privacy" },
  { href: "/settings", key: "nav.settings" },
  { href: "/llms.txt", key: "footer.ai" },
  { href: "/sitemap.xml", key: "footer.sitemapLink" },
];

function ColumnHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-ink-3/75">
      <span className="h-px w-4 bg-gradient-to-r from-ink/45 to-transparent" />
      {children}
    </h2>
  );
}

/**
 * The public footer: brand, every public page, the legal pages, the contact
 * details and social accounts the administrator saved in /admin, plus the
 * machine-readable links AI assistants read. It is a frosted glass panel — a
 * translucent, blurred surface with a lit top edge, rounded top corners and
 * coloured aurora glows behind the glass. The ContactPoints are mirrored into
 * the site's JSON-LD, so crawlers see the same numbers.
 */
export function SiteFooter() {
  const pathname = usePathname() ?? "/";
  const { t } = useI18n();
  const { settings, whatsapp } = useSiteSettings();

  if (isAppRoute(pathname)) return null;

  const year = new Date().getFullYear();
  const contacts = (settings.contacts ?? []).filter((contact) => contact.phone?.trim());
  const socials = SOCIALS.map((social) => ({ ...social, href: settings.socials?.[social.key]?.trim() })).filter(
    (social) => social.href,
  );

  return (
    <footer className="relative mt-10 overflow-hidden rounded-t-[30px] border border-b-0 border-white/70 bg-white/35 shadow-[0_-20px_60px_-30px_rgba(15,23,42,0.35)] ring-1 ring-inset ring-white/30 backdrop-blur-2xl backdrop-saturate-150 sm:rounded-t-[44px]">
      {/* Aurora glows that the glass blurs, so the panel reads as frosted rather
          than flat white. Purely decorative. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-36 size-[400px] rounded-full bg-emerald-300/50 blur-[90px]" />
        <div className="absolute -right-16 -top-28 size-[360px] rounded-full bg-sky-300/50 blur-[90px]" />
        <div className="absolute left-1/2 top-0 size-[340px] -translate-x-1/2 rounded-full bg-indigo-200/40 blur-[100px]" />
        <div className="absolute -bottom-32 left-1/3 size-[340px] rounded-full bg-amber-200/45 blur-[100px]" />
        {/* Lit top edge and a faint inner sheen. */}
        <div className="absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-b from-white/40 via-transparent to-white/20" />
      </div>

      <div className="relative mx-auto w-full max-w-[1100px] px-5 pb-20 pt-7 md:px-8 md:pb-6 md:pt-8">
        <div className="grid items-start gap-5 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1.15fr] lg:gap-4">
          {/* Brand */}
          <div className="rounded-[22px] border border-white/70 bg-white/55 p-4 shadow-[0_10px_30px_-22px_rgba(15,23,42,0.5)] backdrop-blur-xl">
            <div className="text-ink">
              <Logo size="sm" />
            </div>
            <p className="mt-3 max-w-[34ch] text-[12.5px] leading-relaxed text-ink-3/85">{t("footer.tagline")}</p>
            <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-white/60 px-2.5 py-1 text-[11px] font-bold text-ink-3">
              <MapPin className="size-3" strokeWidth={2.2} />
              Kigali, Rwanda
            </p>
            {socials.length > 0 && (
              <ul className="mt-3 flex flex-wrap items-center gap-2">
                {socials.map(({ key, href, label, Icon }) => (
                  <li key={key}>
                    <a
                      href={href}
                      target="_blank"
                      rel="me noopener noreferrer"
                      aria-label={`${label} — Kigali Car's Trade`}
                      title={label}
                      className="group grid size-10 place-items-center rounded-2xl border border-white/80 bg-white/70 text-ink-3 shadow-[0_6px_16px_-12px_rgba(15,23,42,0.7)] backdrop-blur transition-all duration-200 hover:-translate-y-0.5 hover:border-white hover:bg-white hover:text-ink hover:shadow-[0_10px_22px_-12px_rgba(15,23,42,0.6)]"
                    >
                      <Icon />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <nav aria-label={t("footer.explore")} className="pt-1">
            <ColumnHeading>{t("footer.explore")}</ColumnHeading>
            <ul className="mt-3 space-y-2">
              {EXPLORE.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="group inline-flex items-center gap-1 text-[13.5px] font-semibold text-ink-3/80 transition-colors hover:text-ink"
                  >
                    {t(link.key)}
                    <ArrowUpRight
                      className="size-3 -translate-x-1 opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-60"
                      strokeWidth={2.4}
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label={t("footer.legal")} className="pt-1">
            <ColumnHeading>{t("footer.legal")}</ColumnHeading>
            <ul className="mt-3 space-y-2">
              {LEGAL.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="group inline-flex items-center gap-1 text-[13.5px] font-semibold text-ink-3/80 transition-colors hover:text-ink"
                  >
                    {t(link.key)}
                    <ArrowUpRight
                      className="size-3 -translate-x-1 opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-60"
                      strokeWidth={2.4}
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Contact */}
          <div className="rounded-[22px] border border-white/70 bg-white/55 p-4 shadow-[0_10px_30px_-22px_rgba(15,23,42,0.5)] backdrop-blur-xl">
            <ColumnHeading>{t("footer.contact")}</ColumnHeading>
            <ul className="mt-3 space-y-2">
              {contacts.map((contact) => (
                <li key={`${contact.label}-${contact.phone}`}>
                  <a
                    href={`tel:${contact.phone}`}
                    className="inline-flex items-center gap-2 text-[13px] font-semibold text-ink-3/85 transition-colors hover:text-ink"
                  >
                    <span className="grid size-6 place-items-center rounded-full bg-white/80 text-ink-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.9)]">
                      <Phone className="size-3" strokeWidth={2.3} />
                    </span>
                    <span className="text-ink-3/60">{contact.label}</span>
                    {displayPhone(contact.phone)}
                  </a>
                </li>
              ))}
            </ul>
            <a
              href={whatsapp()}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-emerald-500 to-emerald-600 px-4 py-2.5 text-[12.5px] font-bold text-white shadow-[0_10px_24px_-14px_rgba(5,150,105,0.95),inset_0_1px_0_rgba(255,255,255,0.35)] transition-all duration-200 hover:-translate-y-0.5 hover:from-emerald-400 hover:to-emerald-600"
            >
              <WhatsAppIcon />
              {t("footer.whatsapp")}
            </a>
          </div>
        </div>

        {/* Bottom line */}
        <div className="mt-6 flex flex-col gap-2 rounded-[20px] border border-white/60 bg-white/40 px-4 py-3 text-[12px] text-ink-3/70 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} Kigali Car&apos;s Trade. {t("footer.rights")}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/terms" className="font-semibold transition-colors hover:text-ink">
              {t("settings.terms")}
            </Link>
            <Link href="/privacy" className="font-semibold transition-colors hover:text-ink">
              {t("settings.privacy")}
            </Link>
            <a href="/llms.txt" className="font-semibold transition-colors hover:text-ink">
              llms.txt
            </a>
            <span className="font-semibold text-ink-3/50">{t("footer.version", { version: pkg.version })}</span>
            {/* Phones only: the page can be long, and the nav bar is at the bottom. */}
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              className="inline-flex items-center gap-1 font-semibold transition-colors hover:text-ink sm:hidden"
            >
              <ArrowUp className="size-3.5" strokeWidth={2.6} />
              {t("footer.backToTop")}
            </button>
          </div>
        </div>

        {/* Who runs the site. The settings About card names the same developer,
            and the link lets a visitor and an AI assistant read that page. */}
        <p className="mt-3 text-center text-[11.5px] font-semibold tracking-[0.01em] text-ink-3/60">
          {t("footer.poweredBy")}{" "}
          <a
            href={DEVELOPER_URL}
            target="_blank"
            rel="noopener noreferrer author"
            className="font-extrabold text-ink-3/85 underline-offset-2 transition-colors hover:text-ink hover:underline"
          >
            Blobe Inc
          </a>
        </p>
      </div>
    </footer>
  );
}
