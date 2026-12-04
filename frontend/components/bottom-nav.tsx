"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  CarFront,
  ChevronRight,
  CirclePlus,
  Handshake,
  Home,
  LayoutDashboard,
  MessageCircle,
  Phone,
  Send,
  Settings,
  User,
  X,
  type LucideIcon,
} from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { CurrencySelect } from "@/components/currency-select";
import { useAuth } from "@/lib/auth";
import { useI18n, type MessageKey } from "@/lib/i18n";

type NavItem = {
  href: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  /** Used instead of `icon` in the desktop top bar. */
  desktopIcon?: LucideIcon;
  center?: boolean;
};

const items: NavItem[] = [
  { href: "/", labelKey: "nav.home", icon: Home },
  { href: "/cars", labelKey: "nav.cars", icon: CarFront },
  { href: "/sell", labelKey: "nav.sell", icon: CirclePlus, desktopIcon: Handshake, center: true },
  { href: "/messages", labelKey: "nav.messages", icon: Send },
  { href: "/settings", labelKey: "nav.settings", icon: Settings },
];

// Tapping the settings icon as an administrator opens this list instead of going
// straight to one page: every admin destination is one tap away.
const adminDestinations = [
  { href: "/admin", label: "Admin dashboard", hint: "Listings, reports and people", icon: LayoutDashboard },
  { href: "/admin/messages", label: "Messages & contact", hint: "Phone, WhatsApp and social links", icon: MessageCircle },
  { href: "/admin/calls", label: "Calls & chats", hint: "Every call and WhatsApp tap", icon: Phone },
  { href: "/sell", label: "Add a car", hint: "Publish a new listing", icon: CirclePlus },
  { href: "/analytics", label: "Analytics", hint: "Views and enquiries", icon: BarChart3 },
  { href: "/admin/vercel-monitor", label: "Vercel monitor", hint: "Deployments, logs and analytics", icon: Activity },
  { href: "/settings", label: "Settings", hint: "Language, currency, notifications", icon: Settings },
  { href: "/account", label: "Account", hint: "Your profile", icon: User },
];

// Desktop-only shortcuts to the admin pages that matter most. They sit in the
// top bar with icons and labels on hover; mobile keeps the single gear menu.
const adminBarLinks = [
  { href: "/admin", label: "Admin dashboard", icon: LayoutDashboard },
  { href: "/admin/calls", label: "Calls & chats", icon: Phone },
  { href: "/admin/vercel-monitor", label: "Vercel monitor", icon: Activity },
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
  const [goMenu, setGoMenu] = useState(false);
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
    setGoMenu(false);
  }, [pathname]);

  const hiddenRoute =
    pathname === "/login" || pathname === "/signup" || /^\/cars\/[a-f0-9]{24}$/.test(pathname);
  if (hiddenRoute) return null;

  const dark = pathname === "/";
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
          const opensMenu = item.href === "/settings" && isAdmin;
          // Administrators get a direct line to every call instead of messages.
          const adminCalls = item.href === "/messages" && isAdmin;
          const href = adminCalls ? "/admin/calls" : item.href;
          const isActive = adminCalls ? pathname.startsWith("/admin/calls") : active(item.href);
          const Icon = adminCalls ? Phone : item.icon;
          const DesktopIcon = item.desktopIcon;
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
                    className={`grid size-[40px] place-items-center rounded-full bg-ink text-white shadow-[0_8px_20px_rgba(0,0,0,0.3)] ring-[4px] ring-white transition-transform active:scale-95 md:size-7 md:shadow-none md:ring-0 ${
                      dark ? "shadow-[0_8px_20px_rgba(0,0,0,0.5)] ring-white/85 md:shadow-none md:ring-0" : ""
                    }`}
                  >
                    <Icon className="size-5 md:hidden" strokeWidth={2} />
                    {DesktopIcon && (
                      <DesktopIcon className="hidden md:block md:size-[15px]" strokeWidth={2} />
                    )}
                  </span>
                ) : opensMenu ? (
                  <Avatar name={user?.name ?? ""} src={user?.avatarUrl} active={isActive} dark={dark} />
                ) : (
                  <Icon className="size-[21px] md:size-[20px]" strokeWidth={isActive ? 2.4 : 1.9} />
                )}
              </span>
              <span>{opensMenu ? t("nav.admin") : adminCalls ? t("nav.call") : t(item.labelKey)}</span>
              <span
                className={`absolute bottom-1.5 left-1/2 h-[3px] w-8 -translate-x-1/2 rounded-full md:bottom-0 ${
                  isActive ? (dark ? "bg-white" : "bg-ink") : "bg-transparent"
                }`}
              />
            </>
          );
          return opensMenu ? (
            <button
              key={item.href}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={goMenu}
              aria-label="Open the menu"
              onClick={() => setGoMenu(true)}
              className={className}
            >
              {body}
            </button>
          ) : (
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
                    className={`grid size-8 place-items-center rounded-full transition ${
                      dark
                        ? "text-white/70 hover:bg-white/15"
                        : isActive
                          ? "bg-ink/10 text-ink"
                          : "text-ink/55 hover:bg-black/[0.05]"
                    }`}
                  >
                    <Icon className="size-[17px]" strokeWidth={2} />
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

      {goMenu && (
        <div className="pointer-events-auto fixed inset-0 z-[70] flex items-end justify-center px-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:items-center md:pb-0">
          <button
            type="button"
            aria-label="Close the menu"
            onClick={() => setGoMenu(false)}
            className="absolute inset-0 bg-ink/45 backdrop-blur-[2px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Go to"
            className="relative max-h-[78dvh] w-full max-w-[420px] overflow-y-auto rounded-3xl bg-white p-2 text-ink shadow-[0_24px_70px_rgba(0,0,0,0.35)]"
          >
            <div className="flex items-center justify-between px-2 pb-1 pt-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-ink/45">Go to</p>
              <button
                type="button"
                onClick={() => setGoMenu(false)}
                aria-label="Close"
                className="grid size-7 place-items-center rounded-full bg-black/[0.05] text-ink/60"
              >
                <X className="size-4" />
              </button>
            </div>
            {adminDestinations.map((destination) => {
              const Icon = destination.icon;
              return (
                <Link
                  key={destination.href}
                  href={destination.href}
                  onClick={() => setGoMenu(false)}
                  className="mt-1 flex items-center gap-3 rounded-2xl px-2 py-2.5 active:bg-black/[0.05]"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#F1F2F4]">
                    <Icon className="size-4" strokeWidth={2} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12px] font-extrabold leading-tight">{destination.label}</span>
                    <span className="block text-[9.5px] text-ink/50">{destination.hint}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-ink/35" />
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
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
      className={`grid size-[21px] place-items-center overflow-hidden rounded-full text-[10px] font-bold md:size-[20px] ${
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
