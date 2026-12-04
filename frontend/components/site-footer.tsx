"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Phone } from "lucide-react";
import { Logo } from "@/components/logo";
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

/**
 * The public footer: brand, every public page, the legal pages, the contact
 * details and social accounts the administrator saved in /admin, plus the
 * machine-readable links AI assistants read. The ContactPoints are also
 * mirrored into the site's JSON-LD, so crawlers see the same numbers.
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
    <footer className="mt-10 border-t border-line bg-white/50 pb-24 md:pb-8">
      <div className="mx-auto w-full max-w-[1100px] px-4 pt-10 md:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.1fr]">
          <div>
            <div className="text-ink">
              <Logo size="sm" />
            </div>
            <p className="mt-4 max-w-[34ch] text-[13px] leading-relaxed text-muted-foreground">
              {t("footer.tagline")}
            </p>
            <p className="mt-2 text-[12px] font-semibold text-ink-3">Kigali, Rwanda</p>
            {socials.length > 0 && (
              <ul className="mt-4 flex flex-wrap items-center gap-2">
                {socials.map(({ key, href, label, Icon }) => (
                  <li key={key}>
                    <a
                      href={href}
                      target="_blank"
                      rel="me noopener noreferrer"
                      aria-label={`${label} — Kigali Car's Trade`}
                      title={label}
                      className="grid size-9 place-items-center rounded-full border border-line bg-white text-ink-2 transition-colors hover:border-ink/30 hover:text-ink"
                    >
                      <Icon />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <nav aria-label={t("footer.explore")}>
            <h2 className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink-3">{t("footer.explore")}</h2>
            <ul className="mt-3 space-y-2">
              {EXPLORE.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-[13px] font-semibold text-muted-foreground transition-colors hover:text-ink"
                  >
                    {t(link.key)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label={t("footer.legal")}>
            <h2 className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink-3">{t("footer.legal")}</h2>
            <ul className="mt-3 space-y-2">
              {LEGAL.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-[13px] font-semibold text-muted-foreground transition-colors hover:text-ink"
                  >
                    {t(link.key)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div>
            <h2 className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink-3">{t("footer.contact")}</h2>
            <ul className="mt-3 space-y-2">
              {contacts.map((contact) => (
                <li key={`${contact.label}-${contact.phone}`}>
                  <a
                    href={`tel:${contact.phone}`}
                    className="inline-flex items-center gap-2 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-ink"
                  >
                    <Phone className="size-3.5 shrink-0" strokeWidth={2.1} />
                    <span className="text-ink-3">{contact.label}</span>
                    <span>{displayPhone(contact.phone)}</span>
                  </a>
                </li>
              ))}
            </ul>
            <a
              href={whatsapp()}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-2 text-[12.5px] font-bold text-white transition-colors hover:bg-emerald-700"
            >
              <Phone className="size-3.5" strokeWidth={2.2} />
              {t("footer.whatsapp")}
            </a>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-line py-5 text-[12px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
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
          </div>
        </div>
      </div>
    </footer>
  );
}
