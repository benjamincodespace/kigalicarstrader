"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CarFront,
  Megaphone,
  CirclePlus,
  Handshake,
  Home,
  LayoutDashboard,
  MessageCircle,
  Phone,
  Send,
  Settings,
} from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { CurrencySelect } from "@/components/currency-select";
import { useAuth } from "@/lib/auth";
import { useContactActivity } from "@/lib/contact-activity";
import { useI18n, type MessageKey } from "@/lib/i18n";

/** Any stroke icon drawn with `currentColor`, lucide or local. */
type NavIcon = ComponentType<{ className?: string; strokeWidth?: number }>;

type NavItem = {
  href: string;
  labelKey: MessageKey;
  icon: NavIcon;
  /** Used instead of `icon` in the desktop top bar. */
  desktopIcon?: NavIcon;
  center?: boolean;
};

const items: NavItem[] = [
  { href: "/", labelKey: "nav.home", icon: Home },
  { href: "/cars", labelKey: "nav.cars", icon: CarFront },
  { href: "/sell", labelKey: "nav.sell", icon: CirclePlus, desktopIcon: Handshake, center: true },
  { href: "/messages", labelKey: "nav.messages", icon: Send },
  { href: "/settings", labelKey: "nav.settings", icon: Settings },
];

// Desktop-only shortcuts to the admin pages that matter most. They sit in the
// top bar with icons and labels on hover; mobile keeps the single Admin tab.
const adminBarLinks = [
  { href: "/admin", label: "Admin dashboard", icon: LayoutDashboard },
  { href: "/admin/calls", label: "Calls & chats", icon: Phone },
  { href: "/admin/announcements", label: "Announcements", icon: Megaphone },
  { href: "/admin/messages", label: "Messages & contact", icon: MessageCircle },
];

// How long the page has to stand still before the bar slides back in.
const REST_DELAY = 300;
// Ignore the tiny scroll jitter a trackpad produces mid-gesture.
const MIN_DELTA = 6;
// Desktop gets a fixed left rail instead of the scroll-away bottom bar.
const DESKTOP_QUERY = "(min-width: 768px)";

export function BottomNav() {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const { t } = useI18n();
  const { user } = useAuth();
  // New Call / WhatsApp taps since the admin last opened the Calls page.
  const unseenTaps = useContactActivity(user?.role === "admin");
  const [hidden, setHidden] = useState(false);
  const [desktop, setDesktop] = useState(false);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const query = window.matchMedia(DESKTOP_QUERY);
    const sync = () => {
      setDesktop(query.matches);
      // The rail never hides, so leave any in-flight mobile state behind.
      if (query.matches) setHidden(false);
    };
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    // On desktop the rail stays put; there is nothing to hide or settle.
    if (desktop) {
      setHidden(false);
      return;
    }
    let lastY = window.scrollY;

    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - lastY;

      if (Math.abs(delta) >= MIN_DELTA) {
        lastY = y;
        // Slide away while travelling down the page, come back on the way up.
        if (delta > 0 && y > 96) setHidden(true);
        else if (delta < 0) setHidden(false);
      }

      // The moment the page stops moving, the bar returns.
      if (settle.current) clearTimeout(settle.current);
      settle.current = setTimeout(() => setHidden(false), REST_DELAY);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (settle.current) clearTimeout(settle.current);
    };
  }, [desktop]);

  useEffect(() => {
    setHidden(false);
  }, [pathname]);

  const hiddenRoute =
    pathname === "/login" || pathname === "/signup" || /^\/cars\/[a-f0-9]{24}$/.test(pathname);
  if (hiddenRoute) return null;

  // The bar sits over a photo hero on the home page and over the dark Shorts
  // feed, so its light-on-dark colours apply there too.
  const dark = pathname === "/" || pathname === "/videos";
  const active = (href: string) => {
    if (href === "/") return pathname === "/";
    if (href === "/cars") return pathname === "/cars" || pathname.startsWith("/cars/") && pathname !== "/sell";
    if (href === "/settings")
      return ["/settings", "/account", "/favorites", "/dislikes", "/notifications", "/analytics", "/admin"].some(
        (p) => pathname.startsWith(p),
      );
    return pathname.startsWith(href);
  };

  return (
    <div
      data-app-nav
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center md:bottom-auto md:top-0"
    >
      <motion.nav
        initial={false}
        animate={{
          y: !desktop && hidden && !reduceMotion ? "140%" : 0,
          opacity: !desktop && hidden && !reduceMotion ? 0 : 1,
          scale: !desktop && hidden && !reduceMotion ? 0.96 : 1,
        }}
        transition={
          reduceMotion
            ? { duration: 0 }
            : { type: "spring", stiffness: 420, damping: 34, mass: 0.9, opacity: { duration: 0.22 } }
        }
        className={`pointer-events-auto w-full max-w-[460px] border-t pb-[env(safe-area-inset-bottom)] backdrop-blur-2xl backdrop-saturate-[1.8] will-change-transform sm:max-w-[600px] md:max-w-none md:rounded-none md:border-x-0 md:border-t-0 md:border-b md:relative md:px-4 md:py-1.5 md:pb-1.5 md:shadow-[0_2px_18px_rgba(0,0,0,0.08)] ${
          dark ? "border-white/15 bg-ink/65" : "border-white/50 bg-white/60"
        }`}
      >
        <div className="md:mx-auto md:flex md:max-w-[900px] md:items-center md:gap-2">
          <div className="grid grid-cols-5 md:flex md:min-w-0 md:flex-1 md:items-center md:justify-center md:gap-1">
        {items.map((item) => {
          const isAdmin = user?.role === "admin";
          // The Admin tab opens the list of admin destinations at its own URL.
          const adminTab = item.href === "/settings" && isAdmin;
          // Administrators get a direct line to every call instead of messages.
          const adminCalls = item.href === "/messages" && isAdmin;
          // Buyers cannot publish cars, so the centre button plays the admin's
          // short videos instead of opening the sell form.
          const shortsTab = item.center && !isAdmin;
          const href = adminCalls
            ? "/admin/calls"
            : adminTab
              ? "/admin/menu"
              : shortsTab
                ? "/videos"
                : item.href;
          const isActive = adminCalls
            ? pathname.startsWith("/admin/calls")
            : shortsTab
              ? pathname.startsWith("/videos")
              : active(item.href);
          // Shorts borrows the Instagram-style reels glyph on both layouts.
          const Icon = adminCalls ? Phone : shortsTab ? ReelsIcon : item.icon;
          const DesktopIcon = shortsTab ? ReelsIcon : item.desktopIcon;
          const className = `relative flex flex-col items-center gap-1 py-2.5 text-[10.5px] font-semibold transition md:flex-row md:justify-center md:gap-2 md:rounded-full md:px-3 md:py-2 md:text-[10.5px] ${
                item.center ? "-mt-5 md:mt-0" : ""
              } ${
                dark ? (isActive ? "text-white" : "text-white/60") : isActive ? "text-ink" : "text-ink/60"
              }`;
          const body = (
            <>
              <span className="relative">
                {item.center ? (
                  <span
                    className={`grid size-[46px] place-items-center rounded-full text-white shadow-[0_8px_20px_rgba(0,0,0,0.3)] ring-[4px] ring-white transition-transform active:scale-95 md:size-8 md:shadow-none md:ring-0 ${
                      shortsTab ? "bg-green-600" : "bg-ink"
                    } ${
                      dark ? "shadow-[0_8px_20px_rgba(0,0,0,0.5)] ring-white/85 md:shadow-none md:ring-0" : ""
                    }`}
                  >
                    <Icon className="size-[23px] md:hidden" strokeWidth={2} />
                    {DesktopIcon && (
                      <DesktopIcon className="hidden md:block md:size-[22px]" strokeWidth={2} />
                    )}
                  </span>
                ) : adminTab ? (
                  <Avatar name={user?.name ?? ""} src={user?.avatarUrl} active={isActive} dark={dark} />
                ) : (
                  <Icon className="size-[25px] md:size-[24px]" strokeWidth={isActive ? 2.4 : 1.9} />
                )}
                {adminCalls && unseenTaps > 0 && (
                  <span
                    aria-label={`${unseenTaps} new call or WhatsApp taps`}
                    className={`absolute -right-2.5 -top-1 grid h-[15px] min-w-[15px] place-items-center rounded-full bg-red-500 px-[3px] text-[9px] font-extrabold leading-none text-white ring-2 ${
                      dark ? "ring-ink/85" : "ring-white"
                    }`}
                  >
                    {unseenTaps > 9 ? "9+" : unseenTaps}
                  </span>
                )}
              </span>
              <span>
                {adminTab
                  ? t("nav.admin")
                  : adminCalls
                    ? t("nav.call")
                    : shortsTab
                      ? t("nav.shorts")
                      : t(item.labelKey)}
              </span>
              <span
                className={`absolute bottom-1.5 left-1/2 h-[3px] w-8 -translate-x-1/2 rounded-full md:bottom-0 ${
                  isActive ? (dark ? "bg-white" : "bg-ink") : "bg-transparent"
                }`}
              />
            </>
          );
          return (
            <Link key={item.href} href={href} className={className}>
              {body}
            </Link>
          );
        })}
          </div>
          {desktop && user?.role === "admin" && (
            <div className="hidden shrink-0 items-center gap-0.5 border-l border-ink/10 pl-2 lg:flex">
              {adminBarLinks.map((link) => {
                const Icon = link.icon;
                const isActive = link.href === "/admin" ? pathname === "/admin" : pathname.startsWith(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-label={link.label}
                    title={link.label}
                    className={`relative grid size-8 place-items-center rounded-full transition ${
                      dark
                        ? "text-white/70 hover:bg-white/15"
                        : isActive
                          ? "bg-ink/10 text-ink"
                          : "text-ink/55 hover:bg-black/[0.05]"
                    }`}
                  >
                    <Icon className="size-[21px]" strokeWidth={2} />
                    {link.href === "/admin/calls" && unseenTaps > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 grid h-3 min-w-3 place-items-center rounded-full bg-red-500 px-[3px] text-[8px] font-extrabold leading-none text-white ring-2 ring-white">
                        {unseenTaps > 9 ? "9+" : unseenTaps}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          )}
          <div className="hidden shrink-0 md:block">
            <CurrencySelect dark={dark} />
          </div>
        </div>
      </motion.nav>

    </div>
  );
}

/**
 * Reels glyph: a rounded clapperboard frame with the play triangle, matching the
 * short-video tab on Instagram. Drawn locally so it sits on the same 24px grid
 * and stroke weight as the lucide icons around it.
 */
function ReelsIcon({ className, strokeWidth = 2 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <rect x="2.75" y="2.75" width="18.5" height="18.5" rx="5.5" />
      <path d="M2.75 8.75h18.5" />
      <path d="M8.2 2.95 6.1 8.75" />
      <path d="M14.2 2.95 12.1 8.75" />
      <path d="M20.1 2.95 18 8.75" />
      <path d="M10.2 12.5 15.2 15.5 10.2 18.5Z" />
    </svg>
  );
}

/** Administrators see their own photo in the tab, with their initial as a fallback. */
function Avatar({
  name,
  src,
  active,
  dark,
}: {
  name: string;
  src?: string;
  active: boolean;
  dark: boolean;
}) {
  const initial = name.trim().charAt(0).toUpperCase() || "A";
  return (
    <span
      className={`grid size-[21px] place-items-center overflow-hidden rounded-full text-[10px] font-bold md:size-[24px] ${
        dark ? "bg-white/20 text-white" : "bg-ink/10 text-ink"
      } ${active ? (dark ? "ring-2 ring-white/80" : "ring-2 ring-ink/40") : ""}`}
    >
      {src ? (
        <img src={src} alt="" className="h-full w-full object-cover" />
      ) : (
        initial
      )}
    </span>
  );
}
